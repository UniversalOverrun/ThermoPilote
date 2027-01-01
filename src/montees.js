// Un an de montées en température par pièce : tout ce qui influence la chauffe est noté, mais seul ce qui améliore
// vraiment la prévision sur des jours jamais vus est utilisé.
import { HOUR, MIN, localDay } from './temps.js';

const YEAR = 366 * 24 * HOUR;
const MONTH = 30 * 24 * HOUR;
const SHORT = 20 * MIN; // en dessous, une montée ne dit rien
const STALE = 30 * MIN; // coupure la plus longue pendant une montée
export const ENOUGH = 20; // montées avant de prévoir
const DAYS = 10; // jours différents avant de prévoir
const FOLDS = 5;
const WORTH = 0.98; // un paramètre de plus doit réduire l'erreur d'au moins 2 %
const BETTER = 0.95; // et l'ensemble d'au moins 5 % face à la moyenne des dernières chauffes
const MOST = 5; // paramètres utilisés en même temps
const MAX_SPEED = 6;
const MIN_SPEED = 0.2;

const between = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** Tout ce qui est noté au début d'une montée, et son nom à l'écran. L'ordre est celui des mesures gardées. */
export const FACTORS = {
  recent: 'les dernières chauffes',
  out: 'le froid dehors',
  inside: 'la température de la pièce',
  power: 'la puissance du chauffage',
  near: 'la température des pièces proches',
  nearHeat: 'le chauffage des pièces proches',
  walls: 'les chauffes juste avant',
  sun: 'le soleil',
  wind: 'le vent',
  humid: 'l’humidité dehors',
  people: 'le nombre de personnes',
  hour: 'l’heure',
  season: 'la saison',
};
const KEYS = Object.keys(FACTORS);

/** Soleil de 0 (nuit ou ciel couvert) à 1. Sans heures de lever et de coucher : de 8 h à 18 h. */
export function sunAt({ clouds = null, sky = null, rise = null, set = null } = {}, now) {
  const hour = (t) => new Date(t).getHours() + new Date(t).getMinutes() / 60;
  const [from, to] = rise !== null && set !== null ? [hour(rise), hour(set)] : [8, 18];
  const high = to > from ? Math.sin((Math.PI * (hour(now) - from)) / (to - from)) : 0;
  const clear =
    clouds !== null
      ? 1 - clouds / 100
      : ({ clear: 1, 'partly-cloudy': 0.6, wind: 0.6, night: 0 }[sky] ??
        (sky === null || sky === 'unknown' ? null : 0.15));
  if (hour(now) <= from || hour(now) >= to) return 0;
  return clear === null ? null : Math.max(0, high) * clear;
}

/** Heure et saison en deux nombres de -1 à 1 : 1 à 15 h, 1 au plus froid de l'année. */
export const hourOf = (now) =>
  Math.cos((Math.PI * 2 * (new Date(now).getHours() + new Date(now).getMinutes() / 60 - 15)) / 24);
export const seasonOf = (now) =>
  Math.cos(
    (Math.PI * 2 * (now - new Date(new Date(now).getFullYear(), 0, 20))) / (365.25 * 24 * HOUR),
  );

/**
 * Suit la montée en cours d'une pièce. `facts` : ce qui l'influence, sans `inside`. Elle va du début de la
 * chauffe jusqu'au plus haut : après, le chauffage ne fait que tenir la température. Rend true quand une
 * montée vient d'être gardée.
 */
export function trackClimb(memory, runs, id, { heating, temperature, facts }, now) {
  let run = runs[id];
  if (run && !(now - run.seen <= STALE)) run = undefined;
  if (heating && temperature !== null) {
    if (!run)
      runs[id] = { at: now, t: temperature, top: temperature, topAt: now, seen: now, facts };
    else {
      run.seen = now;
      // La puissance n'est souvent connue qu'un moment après l'allumage.
      if (facts.power && !(run.facts.power > facts.power)) run.facts.power = facts.power;
      if (temperature > run.top) Object.assign(run, { top: temperature, topAt: now });
    }
    return false;
  }
  delete runs[id];
  if (!run || temperature === null) return false;
  const hours = (run.topAt - run.at) / HOUR;
  const rise = run.top - run.t;
  if (hours * HOUR < SHORT || rise < 0.3) return false;
  const values = KEYS.map((key) => r2(key === 'inside' ? (run.t + run.top) / 2 : run.facts[key]));
  memory[id] = tidy([...(memory[id] ?? []), [run.at, r2(rise), r2(hours), ...values]], now);
  return true;
}

/** Un an au plus. Après un mois, une seule montée par jour : la plus grande. */
function tidy(list, now) {
  const best = new Map();
  const fresh = [];
  for (const climb of list) {
    if (now - climb[0] > YEAR) continue;
    if (now - climb[0] <= MONTH) fresh.push(climb);
    else {
      const day = localDay(new Date(climb[0]));
      if (!(best.get(day)?.[1] >= climb[1])) best.set(day, climb);
    }
  }
  return [...best.values(), ...fresh].slice(-500);
}

/** Résout un petit système (élimination de Gauss). Rend null s'il n'a pas de solution sûre. */
export function solve(A, y) {
  const n = y.length;
  const M = A.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r += 1) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j += 1) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Ajuste une vitesse sur ces paramètres. Peu de montées : les effets restent petits (régression ridge). */
function adjust(rows, keys) {
  const base = mean(rows.map((r) => r.speed));
  const stats = keys.map((key) => {
    const known = rows.map((r) => r[key]).filter((v) => v !== null);
    const center = known.length ? mean(known) : 0;
    const width = Math.sqrt(mean(known.map((v) => (v - center) ** 2))) || 1;
    return { key, center, width, low: Math.min(...known), high: Math.max(...known) };
  });
  const scaled = rows.map((r) =>
    stats.map(({ key, center, width }) => (r[key] === null ? 0 : (r[key] - center) / width)),
  );
  const A = keys.map((_, i) =>
    keys.map((__, j) => scaled.reduce((s, x) => s + x[i] * x[j], i === j ? 3 : 0)),
  );
  const y = keys.map((_, i) => scaled.reduce((s, x, k) => s + x[i] * (rows[k].speed - base), 0));
  const effects = keys.length ? solve(A, y) : [];
  return effects && { base, stats, effects };
}

/** Jamais au-delà de ce qui a déjà été vu : un grand froid nouveau ne donne pas une vitesse absurde. */
const speedOf = ({ base, stats, effects }, facts) =>
  between(
    stats.reduce(
      (sum, { key, center, width, low, high }, i) =>
        facts[key] == null
          ? sum
          : sum + (effects[i] * (between(facts[key], low, high) - center)) / width,
      base,
    ),
    MIN_SPEED,
    MAX_SPEED,
  );

/** Erreur en heures par °C, donc sur le temps de chauffe, qui est ce qui compte. */
const miss = (guess, speed) => Math.abs(1 / guess - 1 / speed);

/**
 * Ce que les montées d'une pièce permettent de prévoir. Chaque paramètre est essayé, et jugé sur des semaines
 * mises de côté : il n'est gardé que s'il réduit l'erreur. Rend { count, used, before, after, model } ;
 * `before` et `after` : erreur en minutes par °C, `model` null si les dernières chauffes prévoient aussi bien.
 */
export function studyClimbs(climbs = []) {
  const rows = climbs
    .map(([at, rise, hours, ...values]) => ({
      at,
      speed: between(rise / hours, MIN_SPEED, MAX_SPEED),
      ...Object.fromEntries(KEYS.map((key, i) => [key, values[i] ?? null])),
    }))
    .filter((r) => r.recent !== null);
  const result = { count: rows.length, used: [], before: null, after: null, model: null };
  const days = new Set(rows.map((r) => localDay(new Date(r.at)))).size;
  if (rows.length < ENOUGH || days < DAYS) return result;
  // Un paramètre souvent inconnu, ou qui n'a pas bougé, ne peut rien apprendre.
  const ready = KEYS.filter((key) => {
    const known = rows.map((r) => r[key]).filter((v) => v !== null);
    return known.length >= rows.length * 0.8 && Math.max(...known) - Math.min(...known) > 0.01;
  });
  // Des morceaux de temps entiers : deux montées du même jour se ressemblent trop pour se juger.
  const fold = (i) => Math.floor((i * FOLDS) / rows.length);
  const error = (keys) => {
    let sum = 0;
    for (let f = 0; f < FOLDS; f += 1) {
      const model = adjust(
        rows.filter((_, i) => fold(i) !== f),
        keys,
      );
      if (!model) return Infinity;
      rows.forEach((r, i) => {
        if (fold(i) === f) sum += miss(speedOf(model, r), r.speed);
      });
    }
    return sum / rows.length;
  };
  const before = mean(rows.map((r) => miss(between(r.recent, MIN_SPEED, MAX_SPEED), r.speed)));
  let used = [];
  let after = error([]);
  while (used.length < MOST) {
    const next = ready
      .filter((key) => !used.includes(key))
      .map((key) => ({ key, e: error([...used, key]) }))
      .sort((a, b) => a.e - b.e)[0];
    if (!next || next.e > after * WORTH) break;
    used = [...used, next.key];
    after = next.e;
  }
  // Moins d'une demi-minute par °C : le gain ne se verrait pas.
  const good = used.length > 0 && after <= before * BETTER && before - after > 1 / 120;
  return {
    ...result,
    used: good ? used : [],
    before: before * 60,
    after: (good ? after : before) * 60,
    model: good ? adjust(rows, used) : null,
  };
}

/** Vitesse prévue maintenant. `recent` : moyenne des dernières chauffes, dont elle ne s'éloigne pas de plus de moitié. */
export function climbSpeed(study, facts) {
  const { recent } = facts;
  if (!study?.model || recent == null) return recent ?? null;
  return r2(between(speedOf(study.model, facts), recent * 0.5, recent * 1.5));
}
