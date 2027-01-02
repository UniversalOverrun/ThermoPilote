// Reste de la maison (four, plaques…) quand les mesures arrivent en retard.
// Le compteur peut dater de plusieurs minutes alors que le contacteur, lui, vient de changer :
// une simple soustraction ferait croire à de la place libre. On garde donc deux bornes.
import { MIN } from './temps.js';

export const DEFAULT_DELAY = 5; // minutes
const LONGEST = 15;
const POLL = 20e3; // ms entre deux lectures qui comptent
const YOUNG = 20e3; // ms : valeur toute fraîche
const OLD = 60e3; // ms : le compteur ne suit plus
const WATCH = 20; // lectures, 10 minutes environ, avant de croire un compteur rapide
const TRIES = 3; // essais avant de croire son retard
const UNSURE = 100; // W

const upTo = (max) => ({ lo: 0, hi: Math.max(0, max) });

/** Puissance possible d'un circuit : certaine, ou entre 0 et sa puissance habituelle. */
export function circuitRange({
  on,
  power,
  idle = false,
  powerAt = 0,
  changedAt = 0,
  expected = 0,
}) {
  const usual = Math.max(expected, power ?? 0);
  // Éteint : la dernière mesure est souvent celle d'avant l'arrêt.
  if (on === false) return power >= 50 ? upTo(power) : upTo(0);
  if (power === null && idle) return upTo(0);
  if (on === null || power === null || powerAt < changedAt) return upTo(usual);
  // Allumé à 0 W : mesure en retard, ou courte pause du radiateur, qui peut repartir sans prévenir.
  if (power < 50) return upTo(usual);
  return { lo: Math.max(0, power), hi: Math.max(0, power) };
}

const sum = (list) =>
  list.reduce((a, r) => ({ lo: a.lo + r.lo, hi: a.hi + r.hi }), { lo: 0, hi: 0 });

/**
 * `keep` sert aux chauffages déjà en marche (on ne coupe pas pour une mesure en retard),
 * `start` aux nouveaux départs (au pire des cas). Quand tout est à jour, les deux sont égaux. `lag` : retard
 * prouvé d'un compteur rapide, en minutes, sinon null.
 */
export function houseRest({ circuits, meter, meterAt, delay, lag = null, balance = {}, now }) {
  const wait = delay * MIN;
  const ranges = circuits.map((c) => circuitRange(c));
  const snapshot = { at: now, ...sum(ranges) };
  // La valeur du compteur peut décrire n'importe quel moment depuis cette heure-là.
  const from = Math.min(meterAt ?? now, now) - wait;
  const past = balance.past ?? [];
  const first = past.findLastIndex((p) => p.at <= from);
  const kept = [...past.slice(Math.max(0, first)), snapshot].slice(-200);
  if (meter === null) {
    const rest = now - (balance.at ?? 0) < 60 * MIN ? (balance.rest ?? 0) : 0;
    return { keep: rest, start: rest, late: false, balance: { ...balance, past: kept } };
  }
  const changed = circuits.map((c, i) =>
    (c.changedAt ?? 0) > from
      ? upTo(Math.max(ranges[i].hi, c.expected ?? 0, c.power ?? 0))
      : ranges[i],
  );
  const all = [...kept, sum(changed)];
  let start = Math.max(0, meter - Math.min(...all.map((p) => p.lo)));
  const low = Math.max(0, meter - Math.max(...all.map((p) => p.hi)));
  let keep = start - low > UNSURE ? Math.min(start, Math.max(low, balance.rest ?? low)) : start;
  // Un écart qui dure n'est plus un retard : c'est bien le reste de la maison qui consomme.
  let since = start - keep > UNSURE ? (balance.since ?? now) : null;
  // Les mesures des radiateurs, elles, restent lentes : patienter au moins comme avec un compteur ordinaire.
  if (since !== null && now - since > 2 * Math.max(delay, DEFAULT_DELAY) * MIN) {
    keep = start;
    since = null;
  }
  // Compteur rapide, lu après le dernier changement : il dit vrai. Ce que les circuits allumés n'expliquent pas
  // est pris par un autre appareil, même si la mesure d'un radiateur qui vient de s'éteindre n'est pas arrivée.
  const last = Math.max(0, ...circuits.map((c) => c.changedAt ?? 0));
  if (lag !== null && meterAt - last >= lag * MIN) {
    const firm = meter - sum(ranges.filter((_, i) => circuits[i].on !== false)).hi;
    keep = Math.max(keep, firm);
    start = Math.max(start, keep);
  }
  return {
    keep,
    start,
    late: start - keep > UNSURE,
    balance: { past: kept, rest: keep, since, at: now },
  };
}

/**
 * Rythme du compteur : rapide quand ses valeurs sont toutes fraîches à chaque lecture pendant 10 minutes, et
 * changent vraiment. Deux lectures en retard sur quatre, ou une valeur d'une minute, et il redevient ordinaire.
 */
export function watchPace(memory, { meter, meterAt, now }) {
  const pace = (memory.pace ??= { list: [], fast: false });
  if (now - (pace.at ?? 0) < POLL) return;
  const age = now - meterAt;
  const gap = now - (pace.at ?? now) > 5 * MIN; // Thermopilote arrêté : tout est à revoir
  const seen = { late: age > YOUNG, same: meter === pace.v };
  Object.assign(pace, { at: now, v: meter });
  if (meter === null || age > OLD || gap) {
    Object.assign(pace, { list: [], fast: false });
    return;
  }
  pace.list = [...pace.list, seen].slice(-WATCH);
  const late = (list) => list.filter((p) => p.late).length;
  // Une valeur répétée n'est pas une mesure : un relais peut renvoyer la même sans rien lire.
  const stuck = pace.list.filter((p) => p.same).length > WATCH / 2;
  if (late(pace.list.slice(-4)) >= 2 || stuck) {
    if (pace.fast) pace.list = [];
    pace.fast = false;
  } else if (pace.list.length === WATCH && late(pace.list) <= 2) pace.fast = true;
}

/**
 * Retard du compteur, appris : temps entre un contacteur qui change et le compteur qui bouge
 * d'autant. On garde les derniers essais, à part pour un compteur rapide (`quick`).
 */
export function learnDelay(memory, { circuits, meter, meterAt, now }) {
  if (meter === null) return;
  const last = (memory.last ??= {});
  const moved = circuits.filter((c) => {
    // Une température changée n'allume pas forcément : rien à en apprendre.
    if (c.drive) return false;
    const before = last[c.key];
    last[c.key] = c.changedAt;
    return before !== undefined && before !== c.changedAt && c.on !== null;
  });
  if (moved.length) {
    // Deux changements à la suite ne se distinguent pas dans le compteur.
    const [c] = moved;
    const alone = moved.length === 1 && !memory.pending && c.expected >= 500;
    memory.pending = {
      at: Math.max(...moved.map((m) => m.changedAt)),
      sign: c.on ? 1 : -1,
      power: alone ? c.expected : 0,
      base: memory.meter ?? meter,
    };
  }
  const p = memory.pending;
  if (p) {
    const seen = p.power && meterAt > p.at && (meter - p.base) * p.sign >= p.power * 0.6;
    const list = memory.pace?.fast ? 'quick' : 'samples';
    if (seen) memory[list] = [...(memory[list] ?? []), (meterAt - p.at) / MIN].slice(-10);
    if (seen || now - p.at > LONGEST * MIN) memory.pending = null;
  }
  memory.meter = meter;
}

/**
 * Retard utilisé, en minutes : celui choisi à la main, ou l'automatique. L'automatique s'allonge
 * si le compteur est plus lent, et ne descend sous 5 min que pour un compteur rapide, après quelques essais.
 * Là, un seul essai long est oublié : un radiateur qui tarde à chauffer, ou un autre appareil. S'il dit vrai, le
 * suivant le sera aussi, et un compteur qui prend du retard se voit tout de suite (`watchPace`).
 */
export function meterDelay(config, memory = {}) {
  if (config.meter_delay_mode === 'man') return config.meter_delay;
  const longest = Math.max(0, ...(memory.samples ?? []));
  const usual = Math.min(LONGEST, Math.max(DEFAULT_DELAY, Math.ceil(longest * 1.25)));
  if (!memory.pace?.fast) return usual;
  const lag = quickLag(memory);
  if (lag === null) return Math.min(usual, DEFAULT_DELAY);
  return Math.min(LONGEST, Math.max(1, Math.ceil(lag)));
}

/** Retard prouvé d'un compteur rapide, en minutes, avec de la marge. null s'il ne l'est pas, ou pas encore. */
export function quickLag(memory = {}) {
  const quick = (memory.quick ?? []).slice(-5).sort((a, b) => b - a);
  if (!memory.pace?.fast || quick.length < TRIES) return null;
  return quick[quick.length > TRIES ? 1 : 0] * 1.25;
}
