// Chaleur qui ne vient pas du radiateur commandé : chauffage d'appoint, poêle, four, grand soleil. Tant qu'elle
// dure, la pièce n'apprend rien : sa vitesse de chauffe, son refroidissement et ses écarts seraient faux.
import { HOUR, MIN } from './temps.js';

const LOOK = HOUR; // durée sur laquelle on cherche la montée
const LONG = 3 * HOUR; // durée qui donne la température d'avant
const REST = 30 * MIN; // radiateur juste coupé : il est encore chaud, la pièce peut monter un peu
const GAP = 30 * MIN; // coupure la plus longue : personne ne sait ce qui s'est passé
const RISE = 1; // °C gagnés
const ABOVE = 0.5; // et au moins autant au-dessus de ce que la pièce avait déjà
const FAST = 2.5; // radiateur en marche : bien plus vite que d'habitude
const KNOWN = 5; // montées gardées avant de savoir ce qui est habituel
const LASTS = 12 * HOUR; // au plus : ensuite, c'est la nouvelle normale de la pièce
const POWER = 6; // place de la puissance dans une montée gardée (voir FACTORS, src/montees.js)

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Montée la plus rapide encore normale, en °C/h, d'après les montées gardées. Null : pas encore connue. */
export function fastest(climbs = [], power = null) {
  if (climbs.length < KNOWN) return null;
  const usual = middle(climbs.map(([, rise, hours]) => rise / hours));
  // Un radiateur changé pour un plus puissant chauffe plus vite, et c'est normal.
  const before = climbs.map((c) => c[POWER]).filter((w) => w > 0);
  const stronger = power && before.length ? Math.max(1, power / middle(before)) : 1;
  return usual * stronger * FAST;
}

/**
 * Rend true tant qu'autre chose chauffe la pièce. `heating` : son radiateur chauffe ; `helped` : une pièce ouverte
 * sur elle, plus chaude, vient de chauffer, donc monter est normal ; `airing` : fenêtre ouverte, la pièce remontera
 * ensuite toute seule ; `limit` : montée la plus rapide encore normale (`fastest`).
 */
export function otherHeat(memory, id, { t, heating, helped = false, airing = false, limit }, now) {
  if (t === null) return Boolean(memory[id]?.since);
  let m = memory[id];
  if (!m || now - m.seen > GAP) m = memory[id] = { points: [], since: null, quiet: 0 };
  m.seen = now;
  if (airing) {
    Object.assign(m, { points: [], since: null, quiet: now + LOOK });
    return false;
  }
  // Une montée se juge radiateur en marche, ou radiateur éteint, jamais à cheval sur les deux.
  if (m.heating !== heating) {
    // Ce que la pièce avait atteint avant reste connu : y revenir n'est pas une chaleur nouvelle.
    if (m.heating !== undefined) m.old = { at: now, t: Math.max(...m.points.map((p) => p[1]), t) };
    Object.assign(m, { heating, points: [], quiet: Math.max(m.quiet, heating ? 0 : now + REST) });
  }
  if (now < m.quiet && !m.since) return false;
  m.points = [...m.points.filter((p) => p[0] >= now - LONG), [now, t]];
  const recent = m.points.filter((p) => p[0] >= now - LOOK);
  const [from, low] = recent.reduce((a, b) => (b[1] < a[1] ? b : a));
  const rise = t - low;
  const speed = rise / Math.max(1 / 3, (now - from) / HOUR);
  const older = m.points.filter((p) => p[0] < now - LOOK).map((p) => p[1]);
  if (!heating && m.old && now - m.old.at < LONG) older.push(m.old.t);
  const sign =
    rise >= RISE - 1e-6 &&
    (heating
      ? limit !== null && speed > limit
      : !helped && (!older.length || t - Math.max(...older) >= ABOVE - 1e-6));
  if (sign) {
    m.since ??= now;
    m.base ??= low;
    m.last = now;
  } else if (
    m.since &&
    (t < m.base + ABOVE || (heating && now - m.last > HOUR) || now - m.since > LASTS)
  )
    Object.assign(m, { since: null, base: null, points: [[now, t]], old: { at: now, t } });
  return Boolean(m.since);
}
