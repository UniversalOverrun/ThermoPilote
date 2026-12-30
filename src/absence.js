// Absence prévue : faut-il passer en hors-gel, et quand relancer ?
import { HOUR, hoursInside, localTime, startForHours, dayClock } from './temps.js';

const COMFORT = 19;
const AWAY = 17;
const FROST = 7;

/**
 * Calcul volontairement simple, présenté comme une estimation.
 * `thermal` : { outside, tau (h de refroidissement), rate (°C/h de relance), loss (kW/°C) }.
 */
export function planTrip(absence, ranges, thermal = {}, whHours = 3) {
  const { outside = 5, tau = 60, rate = 1, loss = 0.1 } = thermal;
  const from = localTime(absence.d1, absence.h1);
  const back = localTime(absence.d2, absence.h2);
  if (from == null || back == null || back <= from) return null;
  const hours = (back - from) / HOUR;
  let t = COMFORT;
  let saved = 0;
  for (let i = 0; i < hours; i += 1) {
    t = Math.max(FROST, t - (t - outside) / tau);
    saved += Math.max(0, AWAY - t) * loss;
  }
  const frostNeed = Math.max(0, COMFORT - t) / rate;
  const awayNeed = (COMFORT - AWAY) / rate;
  const possible = frostNeed < hours * 0.6;
  const worth = possible && saved >= 5;
  const frost = absence.how === 'frost' || (absence.how !== 'abs' && worth);
  const need = Math.min(hours, frost ? frostNeed : awayNeed);
  let start = back - need * HOUR;
  // La relance commence plus tôt si cela la place dans les heures creuses précédentes.
  if (hoursInside(ranges, start, back) < need / 2) {
    const cheap = startForHours(ranges, back, need, Math.max(from, back - 24 * HOUR));
    if (cheap != null && hoursInside(ranges, cheap, back) >= need * 0.9)
      start = Math.min(start, cheap);
  }
  const water = startForHours(ranges, back, whHours, from);
  const why =
    absence.how === 'frost'
      ? `Hors-gel choisi à la main. Économie estimée : ${Math.round(saved)} kWh.`
      : absence.how === 'abs'
        ? 'Choisi à la main : les pièces restent à la consigne d’absence.'
        : worth
          ? `Ça vaut le coup : environ ${Math.round(saved)} kWh économisés, et la maison sera chaude à temps.`
          : possible
            ? `Ça ne vaut pas le coup : seulement ${Math.round(saved)} kWh d’économie.`
            : 'Trop court : la maison ne serait pas chaude à temps.';
  return { from, back, hours, frost, need, start, water, saved: Math.round(saved), why };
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
