// Absence prévue : faut-il passer en hors-gel, et quand relancer ?
import { money } from './argent.js';
import { HOUR, MIN, dayClock, inRanges, localTime, nextStart, startForHours } from './temps.js';

const STEP = 15 * MIN;
const START = 30 * MIN; // précision de l'heure de relance
const LATEST = 72 * HOUR; // la relance est cherchée dans les trois derniers jours
const WORTH = 2; // kWh : en dessous, le hors-gel n'apporte rien
const CLOSE = 0.3; // °C : assez près de la consigne à l'heure du retour

/** Une pièce moyenne, quand rien n'est encore connu. */
const AVERAGE = { t: null, comfort: 19, away: 17, frost: 7, power: 1.5, rate: null, tau: null };

/**
 * Chaque pièce se refroidit vers l'extérieur (`tau`, en heures) et se réchauffe à la vitesse mesurée
 * (`rate`, °C/h). Ces deux valeurs et la puissance suffisent pour en déduire ce qu'elle consomme.
 */
function modelOf(rooms, outside, limit) {
  const list = rooms.length ? rooms : [AVERAGE];
  const asked = list.reduce((sum, r) => sum + (r.power || 1), 0);
  // Tous les chauffages ne tiennent pas toujours ensemble sous la puissance maximale.
  const share = Math.min(1, limit / asked);
  return list.map((r) => {
    const tau = r.tau ?? 60;
    const power = r.power || 1;
    const mass = power / ((r.rate ?? 1) + Math.max(0, r.comfort - outside) / tau); // kWh par °C
    return { ...r, tau, mass, most: power * share * (STEP / HOUR) * 0.9, first: r.t ?? r.comfort };
  });
}

/** Avance d'un pas vers les consignes et rend l'énergie dépensée (kWh). `temps` est modifié, `move.by` dit de combien. */
function advance(model, temps, goal, outside, move) {
  let energy = 0;
  move.by = 0;
  for (let i = 0; i < model.length; i += 1) {
    const r = model[i];
    const free = temps[i] - ((temps[i] - outside) * (STEP / HOUR)) / r.tau;
    const used = Math.min(r.most, Math.max(0, (r[goal] - free) * r.mass));
    const next = free + used / r.mass;
    move.by = Math.max(move.by, Math.abs(next - temps[i]));
    temps[i] = next;
    energy += used;
  }
  return energy;
}
const STILL = 1e-9; // °C : toutes les pièces sont stables, chaque pas suivant dépense autant

/** Prix additionnés pas par pas, pour connaître d'un coup celui d'une longue période. */
function sumPrices({ from, back, price }) {
  const sums = [0];
  for (let t = from; t < back; t += STEP) sums.push(sums.at(-1) + price(t));
  return sums;
}

/**
 * Essaie toutes les heures de relance, maintien compris. `goal` : consigne tenue pendant l'absence. Dès que les
 * températures ne bougent plus, la suite se calcule d'un coup : une longue absence ne doit pas bloquer la commande.
 */
function triesOf(
  model,
  goal,
  { from, back, outside, price, sums = sumPrices({ from, back, price }) },
) {
  const temps = model.map((r) => r.first);
  const states = [];
  const move = { by: Infinity };
  const count = sums.length - 1;
  let [kwh, cost, used] = [0, 0, 0];
  for (let n = 0; n < count; n += 1) {
    const t = from + n * STEP;
    if ((back - t) % START < STEP && back - t <= LATEST)
      states.push({ n, start: t, temps: [...temps], kwh, cost });
    if (move.by > STILL) used = advance(model, temps, goal, outside, move);
    kwh += used;
    cost += used * (sums[n + 1] - sums[n]);
  }
  if (!states.length || states[0].start > from)
    states.unshift({ n: 0, start: from, temps: model.map((r) => r.first), kwh: 0, cost: 0 });
  return states.map((state) => {
    const now = [...state.temps];
    let [all, paid] = [state.kwh, state.cost];
    move.by = Infinity;
    for (let n = state.n; n < count; n += 1) {
      const more = advance(model, now, 'comfort', outside, move);
      const steady = move.by <= STILL;
      const end = steady ? count : n + 1;
      all += more * (end - n);
      paid += more * (sums[end] - sums[n]);
      if (steady) break;
    }
    const ready = now.every((t, i) => t >= model[i].comfort - CLOSE);
    return { start: state.start, low: Math.min(...state.temps), kwh: all, cost: paid, ready };
  });
}

/** La même comparaison pour un retour habituel, depuis la consigne d'absence. */
export const tries = (rooms, { limit, ...span }) =>
  triesOf(modelOf(rooms, span.outside, limit), 'away', span);

/** La relance la moins chère qui arrive à l'heure. `last` : la plus tardive qui y arrive aussi. */
function cheapest(model, goal, span) {
  const ready = triesOf(model, goal, span).filter((one) => one.ready);
  if (!ready.length) return null;
  const best = ready.reduce((a, b) => (b.cost <= a.cost ? b : a));
  return { ...best, last: ready.at(-1) };
}

/**
 * Pourquoi la relance part à cette heure : `price`, plus tôt que nécessaire parce que le courant est
 * alors moins cher ; `time`, c'est le temps qu'il faut ; `late`, même partie maintenant elle est juste.
 */
const reasonOf = (chosen) =>
  !chosen
    ? { kind: 'late' }
    : chosen.last.start - chosen.start >= HOUR && chosen.last.cost > chosen.cost
      ? { kind: 'price', latest: chosen.last.start }
      : { kind: 'time' };

/** La raison de l'heure de relance, en une phrase courte. */
export const restartWhy = (trip) =>
  ({
    price: 'Relance partie tôt exprès, aux heures où le courant est moins cher',
    time: 'Relance partie juste à temps pour réchauffer la maison',
    late: 'Relance partie tard : il restait peu de temps avant le retour',
  })[trip.reason?.kind] ?? '';

const degrees = (t) => `${(Math.round(t * 10) / 10).toString().replace('.', ',')} °C`;

/**
 * `home` : { rooms: [{ t, comfort, away, frost, power (kW), rate, tau }], outside, limit (kW) }.
 * `ranges` : heures où l'eau chauffe. `price(t)` : prix du kWh, un prix unique sans lui.
 * `eco` : le retour se prépare en Éco, déjà compté dans `comfort`.
 * `lock` : ce qui a été décidé au départ, pour ne plus changer d'avis en route.
 */
export function planTrip(
  absence,
  ranges,
  { home = {}, lock = null, now = 0, price = () => 1, sign = null, eco = false } = {},
  whHours = 3,
) {
  const from = localTime(absence.d1, absence.h1);
  const back = localTime(absence.d2, absence.h2);
  if (from == null || back == null || back <= from) return null;
  const hours = (back - from) / HOUR;
  const { rooms = [], limit = Infinity } = home;
  const outside = home.outside ?? 5;
  const key = [absence.d1, absence.h1, absence.d2, absence.h2, absence.how, eco ? 'eco' : '']
    .join(' ')
    .trim();
  const kept = lock?.key === key ? lock : null;

  const model = modelOf(rooms, outside, limit);
  const span = { from: Math.min(back - STEP, Math.max(from, now)), back, outside, price };
  span.sums = sumPrices(span);
  const cold = cheapest(model, 'frost', span);
  const mild = cheapest(model, 'away', span);
  const saved = kept?.saved ?? Math.max(0, Math.round((mild?.kwh ?? 0) - (cold?.kwh ?? 0)));
  // `sign` : monnaie, seulement si les vrais prix sont connus.
  const cheaper = sign && cold && mild && mild.cost > cold.cost;
  const spared = kept ? (kept.spared ?? null) : cheaper ? mild.cost - cold.cost : null;
  const gain = sign && spared !== null && saved ? `, ${money(spared, sign, { long: true })}` : '';
  const worth = Boolean(cold) && saved >= WORTH && cold.cost < (mild?.cost ?? Infinity);
  const frost = kept?.frost ?? (absence.how === 'frost' || (absence.how !== 'abs' && worth));
  const chosen = frost ? cold : mild;
  const start = kept?.start ?? chosen?.start ?? span.from;
  const reason = kept?.start ? (kept.reason ?? null) : reasonOf(chosen);
  const water = startForHours(ranges, back, whHours, from);
  // L'heure à afficher. Ce début peut être passé, retour repoussé en route par exemple : c'est alors la
  // plage en cours, sinon la prochaine avant le retour, sinon après lui (null).
  const later = water !== null && water <= now && !inRanges(ranges, now) && nextStart(ranges, now);
  const waterAt = later === false ? water : later && later < back ? later : null;

  const coldest = cold ? `, au plus bas vers ${degrees(cold.low)}` : '';
  const why =
    absence.how === 'frost'
      ? `Hors-gel choisi à la main. Économie estimée : ${saved} kWh${gain}.`
      : absence.how === 'abs'
        ? 'Choisi à la main : les pièces restent à la consigne d’absence.'
        : frost
          ? `Hors-gel utile : environ ${saved} kWh économisés${gain}${kept ? '' : coldest}, et la maison sera ${eco ? 'en Éco' : 'chaude'} à temps.`
          : cold || kept
            ? `Hors-gel inutile : il n’économiserait ${saved ? `que ${saved} kWh${gain}` : 'rien'}.`
            : 'Hors-gel impossible : la maison ne serait pas chaude à temps.';
  const measured = rooms.filter((r) => r.rate != null).length;
  const basis = `Calculé avec tes consignes, ${home.outside == null ? '5 °C dehors (pas de météo dans Gladys)' : `${degrees(outside)} dehors`} et ${
    measured
      ? `la vitesse de chauffe connue dans ${measured} pièce${measured > 1 ? 's' : ''} sur ${rooms.length}`
      : 'une vitesse de chauffe moyenne (1 °C par heure)'
  }. L’estimation s’affine avec les mesures.`;
  return {
    from,
    back,
    hours,
    frost,
    start,
    water,
    waterAt,
    saved,
    spared,
    why,
    basis,
    key,
    reason,
    eco,
  };
}

/** À retenir d'un passage à l'autre : le choix fait au départ, puis l'heure de la relance. */
export const lockTrip = (trip, { phase }) =>
  ['away', 'restart', 'over'].includes(phase)
    ? {
        key: trip.key,
        frost: trip.frost,
        saved: trip.saved,
        spared: trip.spared,
        ...(phase !== 'away' ? { start: trip.start, reason: trip.reason } : {}),
      }
    : null;

const EARLY = 3 * HOUR; // rentré un peu avant l'heure prévue
const STAY = 30 * MIN; // resté assez longtemps pour que ce ne soit pas un simple passage

/**
 * L'absence est-elle finie ? Oui après l'heure du retour dès que quelqu'un est là, un peu avant s'il reste, et
 * de toute façon trois heures après. Un passage en pleine absence ne l'arrête pas. `since` : présence sans
 * interruption depuis cet instant, ou null.
 */
export function tripDone(absence, now, since) {
  const [from, back] = [localTime(absence.d1, absence.h1), localTime(absence.d2, absence.h2)];
  if (!absence.on || from === null || back === null || back <= from || now < from) return false;
  if (now >= back + 3 * HOUR) return true;
  if (since === null) return false;
  // Quelqu'un qui n'est pas encore parti ne rentre pas : il faut une arrivée pendant l'absence.
  return now >= back || (now >= back - EARLY && since > from && now - since >= STAY);
}

/** Où en est-on ? L'absence ne commence que quand tout le monde est parti. */
export function tripPhase(absence, trip, now, home) {
  if (!absence?.on || !trip) return { phase: 'none' };
  if (now < trip.from) return { phase: 'before', text: `Prévue ${dayClock(trip.from)}` };
  // Trois heures de grâce après l'heure de retour, puis l'absence est terminée.
  if (now >= trip.back + 3 * HOUR) return { phase: 'over', text: 'Terminée' };
  if (home) return { phase: 'home', text: 'Il y a encore quelqu’un : chauffage normal' };
  if (now >= trip.start) return { phase: 'restart', text: 'Relance avant le retour' };
  return {
    phase: 'away',
    text: trip.frost
      ? 'Tout le monde est parti : hors-gel'
      : 'Tout le monde est parti : consigne d’absence',
  };
}
