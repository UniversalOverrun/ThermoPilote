// Chaleur qui ne vient pas du radiateur commandé : chauffage d'appoint, poêle, four, grand soleil. Tant qu'elle
// dure, la pièce n'apprend rien : sa vitesse de chauffe, son refroidissement et ses écarts seraient faux.
import { HOUR, MIN } from './temps.js';

const LOOK = HOUR; // durée sur laquelle on cherche la montée
const LONG = 3 * HOUR; // durée qui donne la température d'avant
const REST = 30 * MIN; // radiateur juste coupé : il est encore chaud, la pièce peut monter un peu
const GAP = 30 * MIN; // coupure la plus longue : personne ne sait ce qui s'est passé
const RISE = 1; // °C gagnés
const ABOVE = 0.5; // et au moins autant au-dessus de ce que la pièce avait déjà
const LASTS = 12 * HOUR; // au plus : ensuite, c'est la nouvelle normale de la pièce

/**
 * Rend true tant qu'autre chose chauffe la pièce. `heating` : son radiateur chauffe ; `helped` : une pièce ouverte
 * sur elle, plus chaude, vient de chauffer, donc monter est normal ; `airing` : fenêtre ouverte, la pièce remontera
 * ensuite toute seule. Jugé radiateur éteint seulement : en marche, une pièce normale monte très vite au début, et
 * 40 maisons simulées donnaient des centaines de fausses alertes.
 */
export function otherHeat(memory, id, { t, heating, helped = false, airing = false }, now) {
  if (t === null) return Boolean(memory[id]?.since);
  let m = memory[id];
  if (!m || now - m.seen > GAP) m = memory[id] = { points: [], since: null, quiet: 0 };
  m.seen = now;
  if (airing) {
    Object.assign(m, { points: [], since: null, base: null, quiet: now + LOOK });
    return false;
  }
  if (m.heating !== heating) {
    // Ce que la pièce avait atteint avant reste connu : y revenir n'est pas une chaleur nouvelle.
    if (m.heating !== undefined) m.old = { at: now, t: Math.max(...m.points.map((p) => p[1]), t) };
    Object.assign(m, { heating, points: [], quiet: Math.max(m.quiet, heating ? 0 : now + REST) });
  }
  if (now < m.quiet && !m.since) return false;
  m.points = [...m.points.filter((p) => p[0] >= now - LONG), [now, t]];
  const recent = m.points.filter((p) => p[0] >= now - LOOK);
  const low = Math.min(...recent.map((p) => p[1]));
  const older = m.points.filter((p) => p[0] < now - LOOK).map((p) => p[1]);
  if (m.old && now - m.old.at < LONG) older.push(m.old.t);
  const sign =
    !heating &&
    !helped &&
    t - low >= RISE - 1e-6 &&
    (!older.length || t - Math.max(...older) >= ABOVE - 1e-6);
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

/** Le seuil et où en est la pièce : { rise, minutes, now }. `now` : °C gagnés en une heure, null si rien n'est surveillé. */
export function watchOf(m, now) {
  const recent = (m?.points ?? []).filter((p) => p[0] >= now - LOOK).map((p) => p[1]);
  const watched = m && !m.heating && (m.since || now >= m.quiet) && recent.length > 0;
  return {
    rise: RISE,
    minutes: REST / MIN,
    now: watched ? Math.max(0, recent.at(-1) - Math.min(...recent)) : null,
  };
}

/**
 * Dernière pause de l'apprentissage d'une pièce : { why, from, to }, `to` null tant qu'elle dure. `why` : 'fenetre',
 * 'chaleur', 'chute' ou null. `since` : début connu de l'autre chaleur.
 */
export function trackBreak(memory, id, why, now, since = null) {
  const last = memory[id];
  if (last && last.to === null) {
    if (last.why === why) return;
    last.to = now;
  }
  if (why) memory[id] = { why, from: (why === 'chaleur' && since) || now, to: null };
}
