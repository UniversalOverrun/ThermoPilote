// Plan de la maison : pièces voisines, portes, et température estimée d'une pièce sans capteur.

const near = (a, b) => Math.abs(a - b) < 0.3;

export const inRoom = (room, item) =>
  item.l === room.l &&
  item.x >= room.x &&
  item.x <= room.x + room.w &&
  item.y >= room.y &&
  item.y <= room.y + room.h;

export const roomOf = (house, item) => house.rooms.find((room) => inRoom(room, item));

export const itemsOf = (house, room, kind) =>
  house.items.filter((item) => item.k === kind && roomOf(house, item) === room);

/** Longueur du mur commun, en mètres. */
export function sharedWall(a, b) {
  if (a === b || a.l !== b.l) return 0;
  const y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  if ((near(a.x + a.w, b.x) || near(b.x + b.w, a.x)) && y > 0.2) return y;
  if ((near(a.y + a.h, b.y) || near(b.y + b.h, a.y)) && x > 0.2) return x;
  return 0;
}

const onEdge = (room, item) =>
  item.l === room.l &&
  (item.v
    ? (near(item.x, room.x) || near(item.x, room.x + room.w)) &&
      item.y >= room.y &&
      item.y <= room.y + room.h
    : (near(item.y, room.y) || near(item.y, room.y + room.h)) &&
      item.x >= room.x &&
      item.x <= room.x + room.w);

export function neighbours(house, room) {
  return house.rooms
    .map((other) => ({
      room: other,
      wall: sharedWall(room, other),
      door: house.items.some(
        (i) => (i.k === 'door' || i.k === 'open') && onEdge(room, i) && onEdge(other, i),
      ),
    }))
    .filter((n) => n.wall > 0)
    .sort((a, b) => b.door - a.door || b.wall - a.wall);
}

export const DEFAULT_OFFSET = -1;
const HEATED_BONUS = 0.8;

/**
 * Température d'une pièce sans capteur valide. `measured` : id → °C des autres pièces,
 * `offsets` : écarts habituels appris (« pièce>voisine » → { v, n }), `silentDays` : âge de la panne.
 */
export function estimate(
  house,
  room,
  { measured, offsets = {}, heatedRecently = false, silentDays = 0 },
) {
  const known = neighbours(house, room).filter((n) => measured[n.room.id] != null);
  if (!known.length) return null;
  const near1 = known[0];
  const learned = offsets[`${room.id}>${near1.room.id}`];
  const offset = learned ? learned.v : DEFAULT_OFFSET;
  // Un écart appris contient déjà l'effet habituel du chauffage : pas de bonus en plus.
  const heat = heatedRecently && !learned ? HEATED_BONUS : 0;
  const base = near1.door ? 75 : 50;
  const confidence = Math.round(Math.max(20, base - (learned ? 0 : 10) - silentDays));
  return {
    t: measured[near1.room.id] + offset + heat,
    from: near1.room.name,
    offset,
    heat,
    confidence,
  };
}
