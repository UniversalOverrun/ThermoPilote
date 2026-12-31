// Reste de la maison (four, plaques…) quand les mesures arrivent en retard.
// Le compteur peut dater de plusieurs minutes alors que le contacteur, lui, vient de changer :
// une simple soustraction ferait croire à de la place libre. On garde donc deux bornes.
import { MIN } from './temps.js';

export const DEFAULT_DELAY = 5; // minutes
const LONGEST = 15;
const UNSURE = 100; // W

const upTo = (max) => ({ lo: 0, hi: Math.max(0, max) });

/** Puissance possible d'un circuit : certaine, ou entre 0 et sa puissance habituelle. */
export function circuitRange({ on, power, powerAt = 0, changedAt = 0, expected = 0 }) {
  const usual = Math.max(expected, power ?? 0);
  // Éteint : la dernière mesure est souvent celle d'avant l'arrêt.
  if (on === false) return power >= 50 ? upTo(power) : upTo(0);
  if (on === null || power === null || powerAt < changedAt) return upTo(usual);
  // Allumé à 0 W : mesure en retard, ou courte pause du radiateur, qui peut repartir sans prévenir.
  if (power < 50) return upTo(usual);
  return { lo: Math.max(0, power), hi: Math.max(0, power) };
}

const sum = (list) =>
  list.reduce((a, r) => ({ lo: a.lo + r.lo, hi: a.hi + r.hi }), { lo: 0, hi: 0 });

/**
 * `keep` sert aux chauffages déjà en marche (on ne coupe pas pour une mesure en retard),
 * `start` aux nouveaux départs (au pire des cas). Quand tout est à jour, les deux sont égaux.
 */
export function houseRest({ circuits, meter, meterAt, delay, balance = {}, now }) {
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
  const start = Math.max(0, meter - Math.min(...all.map((p) => p.lo)));
  const low = Math.max(0, meter - Math.max(...all.map((p) => p.hi)));
  let keep = start - low > UNSURE ? Math.min(start, Math.max(low, balance.rest ?? low)) : start;
  // Un écart qui dure n'est plus un retard : c'est bien le reste de la maison qui consomme.
  let since = start - keep > UNSURE ? (balance.since ?? now) : null;
  if (since !== null && now - since > 2 * wait) {
    keep = start;
    since = null;
  }
  return {
    keep,
    start,
    late: start - keep > UNSURE,
    balance: { past: kept, rest: keep, since, at: now },
  };
}

/**
 * Retard du compteur, appris : temps entre un contacteur qui change et le compteur qui bouge
 * d'autant. On garde le plus long des derniers essais, avec de la marge.
 */
export function learnDelay(memory, { circuits, meter, meterAt, now }) {
  if (meter === null) return;
  const last = (memory.last ??= {});
  const moved = circuits.filter((c) => {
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
    if (seen) memory.samples = [...(memory.samples ?? []), (meterAt - p.at) / MIN].slice(-10);
    if (seen || now - p.at > LONGEST * MIN) memory.pending = null;
  }
  memory.meter = meter;
}

/**
 * Retard utilisé, en minutes : celui choisi à la main, ou l'automatique. L'automatique s'allonge
 * si le compteur est plus lent, mais ne descend jamais sous 5 min : un retard peut être rare.
 */
export function meterDelay(config, memory = {}) {
  if (config.meter_delay_mode === 'man') return config.meter_delay;
  const longest = Math.max(0, ...(memory.samples ?? []));
  return Math.min(LONGEST, Math.max(DEFAULT_DELAY, Math.ceil(longest * 1.25)));
}
