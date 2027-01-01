// Chaleur qui ne vient pas du radiateur commandé : chauffage d'appoint, poêle, four, grand soleil. Tant qu'elle
// dure, la pièce n'apprend rien : sa vitesse de chauffe, son refroidissement et ses écarts seraient faux.
import { HOUR, MIN } from './temps.js';

const LOOK = HOUR; // durée sur laquelle on cherche la montée
const LONG = 3 * HOUR; // durée qui donne la température d'avant
const REST = 30 * MIN; // radiateur juste coupé : il est encore chaud, la pièce peut monter un peu
const GAP = 30 * MIN; // coupure la plus longue : personne ne sait ce qui s'est passé
const RISE = 1; // °C gagnés
const ABOVE = 0.5; // et au moins autant au-dessus de ce que la pièce avait déjà
const FAR = 1; // °C au-dessus de l'habitude du jour et de la température demandée : aucun retour à la normale n'y mène
const DAY = 24 * HOUR;
const KNOWN = 12 * HOUR; // de mesures, avant de croire cette habitude
const LASTS = 12 * HOUR; // au plus : ensuite, c'est la nouvelle normale de la pièce

/**
 * Rend true tant qu'autre chose chauffe la pièce. `heating` : son radiateur chauffe ; `helped` : une pièce ouverte
 * sur elle, plus chaude, vient de chauffer, donc monter est normal ; `airing` : fenêtre ouverte, la pièce remontera
 * ensuite toute seule. Jugé radiateur éteint seulement : en marche, une pièce normale monte très vite au début, et
 * 40 maisons simulées donnaient des centaines de fausses alertes.
 */
export function otherHeat(
  memory,
  id,
  { t, heating, helped = false, airing = false, target = null },
  now,
) {
  if (t === null) return Boolean(memory[id]?.since);
  let m = memory[id];
  if (!m || now - m.seen > GAP)
    m = memory[id] = { points: [], since: null, quiet: 0, mean: m?.mean, heard: m?.heard };
  // Température moyenne d'une journée, sans les moments où autre chose chauffe.
  if (!m.since) {
    const step = Math.min(GAP, now - (m.seen ?? now));
    m.heard = Math.min(DAY, (m.heard ?? 0) + step);
    m.mean = (m.mean ?? t) + (t - (m.mean ?? t)) * Math.min(1, step / Math.max(m.heard, step, 1));
  }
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
  const climbs = !heating && t - low >= RISE - 1e-6;
  const higher = !older.length || t - Math.max(...older) >= ABOVE - 1e-6;
  // Deuxième séchage de la soirée : la pièce avait déjà cette température, mais bien au-dessus de son habitude.
  const again = m.heard >= KNOWN && t - Math.max(m.mean, target ?? m.mean) >= FAR - 1e-6;
  const sign = climbs && !helped && (higher || again);
  // Pourquoi une montée n'est pas comptée, pour l'écran.
  m.skip = !climbs || sign ? null : helped ? 'voisine' : 'deja';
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

const DAMP = 10; // points d'humidité gagnés en une demi-heure : douche, lessive qui sèche, cuisine
const DRY = 5; // points au-dessus d'avant : l'air est redevenu normal
const STEAM = 2 * HOUR; // au plus : une salle de bain peut rester humide longtemps

/** Rend true pendant une douche, et jusqu'à ce que l'air redevienne sec : sa chaleur s'en va bien plus vite que celle des murs. */
export function steamy(memory, id, humidity, now) {
  const m = (memory[id] ??= { points: [], since: null });
  if (m.since !== null) {
    if (now - m.since < STEAM && !(humidity !== null && humidity <= m.base + DRY)) return true;
    Object.assign(m, { since: null, points: [] });
  }
  if (humidity === null) return false;
  m.points = [...m.points.filter((p) => p[0] >= now - REST), [now, humidity]];
  const low = Math.min(...m.points.map((p) => p[1]));
  if (humidity - low < DAMP) return false;
  Object.assign(m, { since: now, base: low });
  return true;
}

/** Le seuil et où en est la pièce : { rise, minutes, now, skip }. `now` : °C gagnés en une heure, null si rien n'est surveillé. `skip` :
 * 'deja' (revenue à une température récente) ou 'voisine' (chauffée par la pièce d'à côté), si elle ne compte pas. */
export function watchOf(m, now) {
  const recent = (m?.points ?? []).filter((p) => p[0] >= now - LOOK).map((p) => p[1]);
  const watched = m && !m.heating && (m.since || now >= m.quiet) && recent.length > 0;
  return {
    rise: RISE,
    minutes: REST / MIN,
    skip: (watched && !m.since && m.skip) || null,
    now: watched ? Math.max(0, recent.at(-1) - Math.min(...recent)) : null,
  };
}

/**
 * Dernière pause de l'apprentissage d'une pièce : { why, from, to }, `to` null tant qu'elle dure. `why` : 'fenetre',
 * 'chaleur', 'douche', 'chute', 'capteur', 'voisine' ou null. `since` : début connu de l'autre chaleur.
 */
export function trackBreak(memory, id, why, now, since = null) {
  const last = memory[id];
  if (last && last.to === null) {
    if (last.why === why) return;
    last.to = now;
  }
  if (why) memory[id] = { why, from: (why === 'chaleur' && since) || now, to: null };
}

const ORDINARY = 14 * DAY; // un appoint présent depuis aussi longtemps fait partie de la maison
const FORGOTTEN = 3 * DAY; // sans appoint à côté aussi longtemps, le compte repart

/**
 * Une pièce voisine est chauffée par autre chose : faut-il ignorer les chauffes d'ici ? Oui pendant deux semaines
 * sans une seule chauffe ordinaire (`memory[id]` est effacé à chacune). Après, l'appoint est l'ordinaire.
 */
export function ignoreNear(memory, id, near, now) {
  if (!near) return false;
  if (!memory[id] || now - memory[id].seen > FORGOTTEN) memory[id] = { since: now };
  memory[id].seen = now;
  return now - memory[id].since < ORDINARY;
}

/**
 * Un capteur qui revient après un long silence (pile changée) a souvent été tenu en main : sa température ne sert pas
 * à apprendre tant qu'elle bouge. Une heure au moins, dont une demi-heure à 0,3 °C près, et trois heures au plus.
 */
export function settling(memory, id, { state, value }, now) {
  const m = memory[id];
  if (state !== 'ok') {
    if (!m || m.at) memory[id] = { gone: now };
    if (state === 'muet') memory[id].long = true;
    return false;
  }
  if (!m) return false;
  if (!m.at) {
    // Un trou de quelques instants dans la lecture de Gladys n'est pas un silence.
    if (!m.long && now - m.gone < 3 * HOUR) {
      delete memory[id];
      return false;
    }
    Object.assign(m, { at: now, since: now, t: value });
  }
  if (Math.abs(value - m.t) > 0.3) Object.assign(m, { t: value, since: now });
  const ready = now - m.at >= HOUR && now - m.since >= 30 * MIN;
  if (ready || now - m.at >= 3 * HOUR) delete memory[id];
  return Boolean(memory[id]);
}
