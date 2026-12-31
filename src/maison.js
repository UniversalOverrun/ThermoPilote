// Plan de la maison : pièces voisines, portes, et température estimée d'une pièce sans capteur.

export const inRoom = (room, item) =>
  item.l === room.l &&
  item.x >= room.x &&
  item.x <= room.x + room.w &&
  item.y >= room.y &&
  item.y <= room.y + room.h;

const strictlyIn = (room, item) =>
  inRoom(room, item) &&
  item.x > room.x &&
  item.x < room.x + room.w &&
  item.y > room.y &&
  item.y < room.y + room.h;

const overlap = (a, b) =>
  a.l === b.l &&
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);

/**
 * Pièce qui contient ce point. Quand deux pièces se superposent, la plus petite gagne :
 * une pièce posée dans le coin d'une grande donne à la grande une forme en L.
 */
export function roomOf(house, item) {
  const inside = house.rooms.filter((room) => strictlyIn(room, item));
  const list = inside.length ? inside : house.rooms.filter((room) => inRoom(room, item));
  return list.reduce(
    (best, room) =>
      best && !(overlap(best, room) && room.w * room.h < best.w * best.h) ? best : room,
    undefined,
  );
}

export const itemsOf = (house, room, kind) =>
  house.items.filter((item) => item.k === kind && roomOf(house, item) === room);

const SIDE = 0.3;

/** Pièces visibles de part et d'autre d'un point de mur (`v` : mur vertical). */
export const sides = (house, { l, v, x, y }) =>
  [-SIDE, SIDE].map((d) => roomOf(house, { l, x: v ? x + d : x, y: v ? y : y + d }));

/** Longueur du mur commun visible, en mètres. On suit les murs de la plus petite pièce. */
export function sharedWall(house, a, b) {
  if (a === b || a.l !== b.l) return 0;
  const [small, big] = a.w * a.h <= b.w * b.h ? [a, b] : [b, a];
  const { l, x, y, w, h } = small;
  let total = 0;
  for (const [v, c] of [
    [1, x],
    [1, x + w],
    [0, y],
    [0, y + h],
  ]) {
    const length = v ? h : w;
    const steps = Math.ceil(length * 4);
    for (let k = 0; k < steps; k += 1) {
      const p = ((k + 0.5) * length) / steps;
      const pair = sides(house, v ? { l, v, x: c, y: y + p } : { l, v, x: x + p, y: c });
      if (pair.includes(small) && pair.includes(big)) total += length / steps;
    }
  }
  return total > 0.2 ? total : 0;
}

/** Pièces reliées par un escalier : celle où il est posé, et celle choisie ou au même endroit. */
export function stairEnds(house, item) {
  const from = roomOf(house, item);
  const chosen = house.rooms.find((room) => room.id === item.to && room.l !== item.l);
  const to =
    chosen ??
    roomOf(house, { ...item, l: item.l + 1 }) ??
    roomOf(house, { ...item, l: item.l - 1 });
  return from && to ? [from, to] : [];
}

/** Du passage de chaleur le plus fort au plus faible. */
const LINKS = ['open', 'stairs', 'door', 'wall'];

/** Pièces voisines, avec `link` : le meilleur passage de chaleur entre les deux. */
export function neighbours(house, room) {
  return house.rooms
    .filter((other) => other !== room)
    .map((other) => {
      const wall = sharedWall(house, room, other);
      const joins = (item) => {
        if (!['open', 'stairs', 'door'].includes(item.k)) return false;
        if (item.k !== 'stairs' && !wall) return false;
        const pair = item.k === 'stairs' ? stairEnds(house, item) : sides(house, item);
        return pair.includes(room) && pair.includes(other);
      };
      const kinds = house.items.filter(joins).map((item) => item.k);
      if (wall) kinds.push('wall');
      return { room: other, wall, link: LINKS.find((kind) => kinds.includes(kind)) };
    })
    .filter((n) => n.link)
    .sort((a, b) => LINKS.indexOf(a.link) - LINKS.indexOf(b.link) || b.wall - a.wall);
}

/** Écart de départ et confiance selon le passage ; l'écart est ensuite appris. */
const DEFAULTS = {
  open: { offset: -0.5, confidence: 80 },
  stairs: { offset: -1, confidence: 70 },
  door: { offset: -1, confidence: 75 },
  wall: { offset: -1, confidence: 50 },
};
const HEATED_BONUS = 0.8; // °C par heure de chauffe
const MOST = 3;
const WARMING = 60; // minutes

/**
 * Effet du chauffage dans une pièce sans capteur, en heures de chauffe. Il monte et descend peu à
 * peu : ajouté d'un coup, il coupait le radiateur au bout de 5 minutes. `memory` : { v, at }.
 */
export function heatShare(memory = { v: 0, at: null }, heating, now) {
  const minutes = memory.at === null ? 0 : Math.max(0, now - memory.at) / 60e3;
  const step = Math.min(10, minutes) / WARMING;
  return { v: Math.min(MOST, Math.max(0, memory.v + (heating ? step : -step))), at: now };
}

/**
 * Température d'une pièce sans capteur valide. `measured` : id → °C des autres pièces,
 * `offsets` : écarts habituels appris (« pièce>voisine » → { v, n }), `silentDays` : âge de la panne.
 */
export function estimate(house, room, { measured, offsets = {}, heated = null, silentDays = 0 }) {
  const known = neighbours(house, room).filter((n) => measured[n.room.id] != null);
  if (!known.length) return null;
  const near1 = known[0];
  const learned = offsets[`${room.id}>${near1.room.id}`];
  const offset = learned ? learned.v : DEFAULTS[near1.link].offset;
  // Un écart appris contient déjà l'effet habituel du chauffage : on retire la moyenne, sinon une
  // pièce en marche semblerait ne jamais se réchauffer.
  const heat = heated === null ? 0 : HEATED_BONUS * (heated - (learned ? 0.5 : 0));
  const base = DEFAULTS[near1.link].confidence;
  // Une panne ancienne ne rend pas l'estimation pire que dans une pièce sans capteur : sinon la pièce
  // finirait en protection contre le gel au bout de quelques semaines.
  const confidence = Math.round(base - (learned ? 0 : 10) - Math.min(10, silentDays));
  return {
    t: measured[near1.room.id] + offset + heat,
    from: near1.room.name,
    offset,
    heat,
    confidence,
  };
}

/** Vapeur d'eau que l'air peut contenir à cette température (formule de Magnus). */
const vapour = (t) => Math.exp((17.62 * t) / (243.12 + t));
const isBath = (room) => room.types?.includes('bath');

/**
 * Humidité de chaque pièce : { v, estimated, from }, ou null. `measured` : id → % des capteurs. Sans
 * mesure, l'air de la pièce voisine est ramené à la température de la pièce : à quantité d'eau égale,
 * un air plus froid est plus humide. Une salle de bain voisine ne sert qu'en dernier : la douche la
 * rend bien plus humide que le reste. Sert à l'affichage seulement.
 */
export function humidities(house, temps, measured) {
  const known = (room) => measured[room.id] != null && temps[room.id]?.t != null;
  const out = {};
  for (const room of house.rooms) {
    if (measured[room.id] != null) {
      out[room.id] = { v: measured[room.id], estimated: false };
      continue;
    }
    const near = neighbours(house, room).filter((n) => known(n.room));
    const from = (near.find((n) => !isBath(n.room)) ?? near[0])?.room;
    const t = temps[room.id]?.t;
    if (!from || t == null) {
      out[room.id] = null;
      continue;
    }
    const v = (measured[from.id] * vapour(temps[from.id].t)) / vapour(t);
    out[room.id] = { v: Math.min(99, v), estimated: true, from: from.name };
  }
  return out;
}
