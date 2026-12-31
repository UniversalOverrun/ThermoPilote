// Température d'une pièce changée à la main : pour un temps, ou pour de bon.
import { MODES } from './reglages.js';
import { HOUR, clock, dayClock, localDay } from './temps.js';

/** Ce qui était en cours : un changement « jusqu'au prochain changement » s'arrête quand il varie. */
export const stateOf = (own) => `${own.mode}|${own.act ?? ''}`;

/** Personne n'est là, absence prévue ou arrêt : le réglage normal passe devant. */
const AWAY = ['Absence', 'Hors-gel', 'Arrêt'];
export const holdable = (own) => Boolean(own.fixed) || !AWAY.includes(own.mode);

/** `hold` : { t, until } en heures, ou { t, state } jusqu'au prochain changement. */
export const holdOver = (hold, own, now) =>
  hold.until ? now >= hold.until : hold.state !== stateOf(own);

/** Température voulue par le réglage : celle de l'horaire en cours, sinon celle du mode. */
export const usualTarget = (room, own) =>
  own.mode === 'Arrêt' ? null : (own.t ?? room.t[MODES.indexOf(own.mode)]);

export function newHold({ t, hours }, own, now) {
  const value = Math.round(Number(t) * 2) / 2;
  if (!(value >= 5 && value <= 25)) throw new Error('Choisis une température entre 5 et 25 °C');
  if (hours === null) return { t: value, until: null, state: stateOf(own) };
  if (!(hours >= 0.5 && hours <= 72)) throw new Error('Choisis une durée entre 30 min et 72 h');
  return { t: value, until: now + hours * HOUR, state: null };
}

/** Change pour de bon : l'horaire en cours s'il a sa propre température, sinon le mode. */
export function forGood(house, id, own, t) {
  const { t: value } = newHold({ t, hours: null }, own, 0);
  return {
    ...house,
    rooms: house.rooms.map((room) => {
      if (room.id !== id) return room;
      if (own.t != null)
        return { ...room, uses: room.uses.map((u, i) => (i === own.use ? { ...u, t: value } : u)) };
      return { ...room, t: room.t.map((v, i) => (i === MODES.indexOf(own.mode) ? value : v)) };
    }),
  };
}

export const untilText = (until, now) =>
  !until
    ? 'jusqu’au prochain changement de mode'
    : localDay(until) === localDay(now)
      ? `jusqu’à ${clock(until)}`
      : `jusqu’au ${dayClock(until)}`;
