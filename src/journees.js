// Une ligne par jour de présence et d'absence, gardée un peu plus de deux ans : les vacances tombent souvent aux
// mêmes dates d'une année à l'autre, et il faut deux années pour les comparer.
import { HOUR, MIN, localDay, localTime } from './temps.js';

const KEPT = 800; // jours
const STEP = 15 * MIN; // au-delà, Thermopilote était arrêté : rien n'est supposé

/** Une absence déclarée est-elle en cours ? Ces jours-là ne disent rien des semaines ordinaires. */
export function inTrip(absence, now) {
  if (!absence?.on) return false;
  const [from, back] = [localTime(absence.d1, absence.h1), localTime(absence.d2, absence.h2)];
  return from !== null && back !== null && now >= from && now < back;
}

/**
 * Suit la journée en cours, modifiée sur place. `log.days` : { [jour]: { in, out, top, a, b, trip } }. `in` et
 * `out` : minutes avec et sans quelqu'un, `top` : personnes en même temps, `a` : premier départ et `b` : dernier
 * retour (maison vide puis occupée), en minutes depuis minuit.
 */
export function trackDay(log, { count, trip, now }) {
  const date = new Date(now);
  const day = ((log.days ??= {})[localDay(date)] ??= { in: 0, out: 0, top: 0 });
  const minute = date.getHours() * 60 + date.getMinutes();
  const step = now - (log.at ?? now);
  if (step > 0 && step <= STEP) {
    const key = log.home ? 'in' : 'out';
    day[key] = Math.round((day[key] + step / MIN) * 10) / 10;
  }
  const home = count > 0;
  if (log.home === true && !home) day.a ??= minute;
  if (log.home === false && home) day.b = minute;
  day.top = Math.max(day.top, count);
  if (trip) day.trip = true;
  Object.assign(log, { at: now, home });
  const oldest = localDay(new Date(now - KEPT * 24 * HOUR));
  for (const key of Object.keys(log.days)) if (key < oldest) delete log.days[key];
}
