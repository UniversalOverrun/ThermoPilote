// Portes intérieures avec un capteur d'ouverture, facultatif. Ouverte, la chaleur d'une pièce part chez la voisine :
// l'estimation en tient compte, et une pièce n'est plus chauffée au-dessus de ce qu'elle peut garder.
import { readOpening } from './fenetres.js';
import { sides } from './maison.js';
import { MIN } from './temps.js';

/** Un simple passage ne change rien : la porte doit rester ouverte ce temps. */
export const STAYS = 5 * MIN;
const MORE = 0.5; // °C de plus que la voisine : en dessous, rien à perdre

/** Pièces des deux côtés d'une porte, vide si elle donne dehors. */
export function doorRooms(house, item) {
  if (item.k !== 'door') return [];
  const pair = sides(house, item);
  return pair[0] && pair[1] && pair[0] !== pair[1] ? pair : [];
}

/**
 * État de chaque porte intérieure qui a un capteur. `open` : ouverte depuis assez longtemps. Un capteur muet ou
 * introuvable est signalé dans `sensors` et sa porte compte comme une porte sans capteur.
 */
export function readDoors({ house, index, now }) {
  const doors = [];
  const sensors = [];
  for (const item of house.items) {
    const rooms = item.dev ? doorRooms(house, item) : [];
    if (!rooms.length) continue;
    const read = readOpening(index, item, now);
    const name = rooms.map((r) => r.name).join(' et ');
    sensors.push({ id: item.id, door: true, room: name, inv: Boolean(item.inv), ...read });
    if (read.ok)
      doors.push({
        id: item.id,
        rooms: rooms.map((r) => r.id),
        open: read.open && now - read.at >= STAYS,
        since: read.at,
      });
  }
  return { doors, sensors };
}

/** Le plan avec l'état réel de ces portes, pour les passages de chaleur. */
export const withDoors = (house, doors) =>
  doors.length
    ? {
        ...house,
        items: house.items.map((i) => {
          const door = doors.find((d) => d.id === i.id);
          return door ? { ...i, now: door.open ? 'open' : 'shut' } : i;
        }),
      }
    : house;

/** Ce qu'on apprend entre ces deux pièces dépend de leur porte : 'open', 'shut', ou null sans capteur. */
export function doorBetween(doors, a, b) {
  const own = doors.filter((d) => d.rooms.includes(a) && d.rooms.includes(b));
  if (!own.length) return null;
  return own.some((d) => d.open) ? 'open' : 'shut';
}

/** Écarts appris, chacun dans l'état où la porte est maintenant. Sans mesure dans cet état : l'écart habituel. */
export function offsetsNow(offsets = {}, doors) {
  const now = { ...offsets };
  for (const { rooms } of doors)
    for (const [a, b] of [rooms, [...rooms].reverse()]) {
      const own = offsets[`${a}>${b}|${doorBetween(doors, a, b)}`];
      if (own) now[`${a}>${b}`] = own;
    }
  return now;
}

/**
 * Porte ouverte sur une pièce moins chauffée : { to, since, level }, ou null. `targets` : température visée dans
 * chaque pièce, `temps` : température du moment. `level` : ce que la pièce peut garder sans chauffer l'autre.
 */
export function leakOf(room, { doors, house, targets, temps }) {
  let worst = null;
  for (const door of doors) {
    if (!door.open || !door.rooms.includes(room.id)) continue;
    const to = house.rooms.find((r) => r.id === door.rooms.find((id) => id !== room.id));
    const level = Math.max(targets[to.id] ?? -Infinity, temps[to.id]?.t ?? -Infinity);
    if (!Number.isFinite(level) || (targets[room.id] ?? -Infinity) - level <= MORE) continue;
    if (!worst || level < worst.level) worst = { to: to.name, since: door.since, level };
  }
  return worst;
}
