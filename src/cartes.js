// Choix d'une pièce dans les réglages d'une carte Gladys. Gladys n'y accepte qu'une liste fixe : elle
// propose « Chambre 1, Chambre 2… » et chaque vraie pièce garde sa place dans cette liste.
import { guessTypes } from './usages.js';

/** Type de pièce → [nom français, nom anglais, nombre de places]. */
export const PLACES = {
  living: ['Salon', 'Living room', 2],
  kitchen: ['Cuisine', 'Kitchen', 2],
  dining: ['Salle à manger', 'Dining room', 1],
  bedroom: ['Chambre', 'Bedroom', 8],
  bath: ['Salle de bain', 'Bathroom', 4],
  wc: ['Toilettes', 'Toilet', 4],
  office: ['Bureau', 'Office', 3],
  hall: ['Palier ou couloir', 'Landing or hallway', 4],
  other: ['Autre pièce', 'Other room', 8],
};
export const placeList = Object.entries(PLACES).flatMap(([type, [fr, en, count]]) =>
  Array.from({ length: count }, (_, i) => ({
    value: `${type}${i + 1}`,
    type,
    label: { fr: `${fr} ${i + 1}`, en: `${en} ${i + 1}` },
  })),
);
const known = new Map(placeList.map((p) => [p.value, p]));
export const placeName = (value) => known.get(value)?.label ?? null;

// « Autre » règle les modes de la pièce, il ne dit pas ce qu'elle est : son nom le dit mieux.
const chosenTypes = (room) => (room.types ?? []).filter((type) => type !== 'other');

/**
 * Donne une place à chaque pièce qui n'en a pas. Une place donnée ne bouge plus : ajouter, renommer
 * ou supprimer une pièce ne change pas les autres cartes. Seul un nouveau type choisi la change.
 */
export function givePlaces(rooms, words) {
  const taken = new Set();
  const keep = (room) => {
    const place = known.get(room.place);
    if (!place || taken.has(room.place)) return null;
    if (room.types && !(room.types.length ? room.types : ['other']).includes(place.type))
      return null;
    taken.add(room.place);
    return room.place;
  };
  const places = rooms.map(keep);
  const give = (room, i, wanted) => {
    if (places[i]) return;
    const type = chosenTypes(room)[0] ?? guessTypes(room.name, words)[0] ?? 'other';
    const free = wanted
      ? placeList.filter((p) => p.value === `${type}${wanted}`)
      : [type, 'other'].flatMap((t) => placeList.filter((p) => p.type === t));
    const place = free.find((p) => !taken.has(p.value));
    if (!place) return;
    taken.add(place.value);
    places[i] = place.value;
  };
  // « Chambre 2 » prend d'abord la place Chambre 2, si elle est libre.
  rooms.forEach((room, i) => {
    const number = /\d+/.exec(room.name)?.[0];
    if (number) give(room, i, Number(number));
  });
  rooms.forEach((room, i) => give(room, i));
  return rooms.map((room, i) => ({ ...room, place: places[i] ?? '' }));
}
