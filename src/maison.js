// Plan de la maison : pièces voisines, portes, et température estimée d'une pièce sans capteur.

import { offsetOf } from './apprentissage.js';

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

/**
 * Les deux étages sont-ils dessinés l'un au-dessus de l'autre ? Un escalier dont l'arrivée, choisie à
 * la main, n'est pas à sa verticale montre que non : la superposition ne veut alors rien dire.
 */
const aligned = (house, low, high) =>
  house.items
    .filter((i) => i.k === 'stairs' && i.to)
    .every((item) => {
      const from = roomOf(house, item);
      const to = house.rooms.find((r) => r.id === item.to);
      if (!from || !to || Math.min(from.l, to.l) !== low || Math.max(from.l, to.l) !== high)
        return true;
      return inRoom(to, { ...item, l: to.l });
    });

/** Surface commune visible entre une pièce et celle du dessus ou du dessous, en m². */
export function sharedFloor(house, a, b) {
  if (Math.abs(a.l - b.l) !== 1) return 0;
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [w, h] = [Math.min(a.x + a.w, b.x + b.w) - x, Math.min(a.y + a.h, b.y + b.h) - y];
  if (w <= 0 || h <= 0 || !aligned(house, Math.min(a.l, b.l), Math.max(a.l, b.l))) return 0;
  // Points tous les 50 cm : une petite pièce posée dans le coin d'une grande cache son sol.
  const [cols, rows] = [Math.ceil(w * 2), Math.ceil(h * 2)];
  let seen = 0;
  for (let i = 0; i < cols; i += 1)
    for (let j = 0; j < rows; j += 1) {
      const at = { x: x + ((i + 0.5) * w) / cols, y: y + ((j + 0.5) * h) / rows };
      if (roomOf(house, { ...at, l: a.l }) === a && roomOf(house, { ...at, l: b.l }) === b)
        seen += 1;
    }
  const area = (seen * w * h) / (cols * rows);
  return area >= 2 ? area : 0;
}

/**
 * Refroidissement dû à la VMC, en °C. Une bouche tire 30 à 60 m³ d'air par heure : elle emporte la
 * chaleur de la pièce, surtout quand il fait froid dehors. Sans météo, on compte un temps d'hiver doux.
 */
const VMC = 0.05;
const vmcLoss = (room, inside, outside) =>
  room.vmc ? Math.min(1.5, Math.max(0, VMC * (inside - (outside ?? inside - 10)))) : 0;

/** Du passage de chaleur le plus fort au plus faible. */
const LINKS = ['open', 'stairs', 'door', 'wall', 'floor'];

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
      const floor = kinds.length ? 0 : sharedFloor(house, room, other);
      if (floor) kinds.push('floor');
      return { room: other, wall, floor, link: LINKS.find((kind) => kinds.includes(kind)) };
    })
    .filter((n) => n.link)
    .sort(
      (a, b) =>
        LINKS.indexOf(a.link) - LINKS.indexOf(b.link) || b.wall - a.wall || b.floor - a.floor,
    );
}

/** Écart de départ et confiance selon le passage ; l'écart est ensuite appris. */
const DEFAULTS = {
  open: { offset: -0.5, confidence: 80 },
  // La chaleur monte : l'étage suit de près le bas de l'escalier, alors que le bas, lui, n'est pas
  // réchauffé par le haut et est en général au moins aussi chaud.
  up: { offset: -0.5, confidence: 75 },
  down: { offset: 0, confidence: 60 },
  door: { offset: -1, confidence: 75 },
  wall: { offset: -1, confidence: 50 },
  above: { offset: -0.5, confidence: 45 }, // la pièce est au-dessus de l'autre
  below: { offset: -0.5, confidence: 40 },
};
/** Réglage de départ entre `room` (à estimer) et sa voisine : escalier et plancher ont un sens. */
function defaultsOf(room, n) {
  const over = room.l > n.room.l;
  if (n.link === 'stairs') return DEFAULTS[over ? 'up' : 'down'];
  if (n.link !== 'floor') return DEFAULTS[n.link];
  const { offset, confidence } = DEFAULTS[over ? 'above' : 'below'];
  // Une pièce au-dessus d'une petite partie seulement en dit moins.
  const part = Math.min(1, n.floor / (room.w * room.h));
  return { offset, confidence: confidence - 15 * (1 - part) };
}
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
 * Pièces mesurées qui renseignent sur `room`, voisines ou plus loin. Le chemin traverse les pièces
 * sans mesure (`through`) et s'arrête à la première mesurée : elle dit déjà ce qu'il y a derrière.
 * Chaque passage ajoute son incertitude (`doubt`, plus petit = mieux) et son écart habituel.
 */
function reach(house, room, known, through = () => true) {
  const best = new Map([[room, { doubt: 0, offset: 0, room }]]);
  const todo = [room];
  while (todo.length) {
    const from = todo.shift();
    const path = best.get(from);
    for (const n of neighbours(house, from)) {
      const { offset, confidence } = defaultsOf(from, n);
      const doubt = Math.hypot(path.doubt, 100 - confidence + 10);
      if (doubt >= 100 || doubt >= (best.get(n.room)?.doubt ?? Infinity)) continue;
      best.set(n.room, { room: n.room, doubt, offset: path.offset + offset });
      if (!known(n.room) && through(n.room)) todo.push(n.room);
    }
  }
  best.delete(room);
  return [...best.values()].filter((n) => known(n.room));
}

/** Part de chacune : une pièce ouverte compte bien plus qu'un mur ou qu'une pièce éloignée. */
function sharesOf(near) {
  const weights = near.map((n) => 1 / n.doubt ** 2);
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}

/** « Cuisine et Palier » : les pièces qui comptent, la plus importante d'abord. */
const named = (sources) => {
  const names = sources.filter((s) => s.share >= 0.1).map((s) => s.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0];
};
const rounded = (near, shares) =>
  near
    .map((n, i) => ({ name: n.room.name, share: Math.round(shares[i] * 100) / 100 }))
    .sort((a, b) => b.share - a.share);

const AGREE = 0.5; // °C d'écart entre voisines : elles se confirment
const DISAGREE = 3; // °C : elles se contredisent

/**
 * Température d'une pièce sans capteur valide, d'après les pièces mesurées autour d'elle. `measured` :
 * id → °C, `offsets` : écarts habituels appris (« pièce>autre » → { v, n }), `silentDays` : âge de la
 * panne, `airing` : pièces dont la fenêtre est ouverte, écartées s'il en reste une autre, `outside` : °C dehors. Null si les
 * mesures sont trop loin pour être utiles.
 */
export function estimate(
  house,
  room,
  { measured, offsets = {}, heated = null, silentDays = 0, airing = () => false, outside = null },
) {
  const known = (r) => measured[r.id] != null;
  const calm = reach(
    house,
    room,
    (r) => known(r) && !airing(r),
    (r) => !airing(r),
  );
  const near = (calm.length ? calm : reach(house, room, known)).map((n) => {
    const learned = offsets[`${room.id}>${n.room.id}`];
    // Un écart déjà appris est plus sûr que l'écart de départ.
    return learned
      ? { ...n, ...offsetOf(learned), learned: true, doubt: Math.max(10, n.doubt - 10) }
      : { ...n, gain: null, learned: false };
  });
  const best = 100 - Math.min(...near.map((n) => n.doubt));
  if (!near.length || best < 30) return null;
  const shares = sharesOf(near);
  const mean = (value) => near.reduce((sum, n, i) => sum + shares[i] * value(n), 0);
  // Un écart appris sans l'effet du chauffage contient sa moyenne : on la retire, sinon une pièce en
  // marche semblerait ne jamais se réchauffer.
  const warmth = (n) =>
    n.gain === null ? HEATED_BONUS * (heated - (n.learned ? 0.5 : 0)) : n.gain * heated;
  const heat = heated === null ? 0 : mean(warmth);
  // Un écart appris contient déjà l'effet de la VMC : elle tournait pendant l'apprentissage.
  const vmc = (n) => (n.learned ? 0 : vmcLoss(room, measured[n.room.id], outside));
  const each = (n) => measured[n.room.id] + n.offset - vmc(n);
  const middle = mean(each);
  let confidence = best;
  if (near.length > 1) {
    const spread = Math.sqrt(mean((n) => (each(n) - middle) ** 2)) * 2;
    const part = Math.min(1, Math.max(0, (DISAGREE - spread) / (DISAGREE - AGREE)));
    // D'accord : jusqu'à 10 points de plus. En désaccord : jusqu'à 20 de moins.
    confidence += -20 + 30 * part;
  }
  // Une panne ancienne, ou des pièces en désaccord, ne font pas passer sous 30 : la pièce finirait en
  // protection contre le gel, alors qu'une estimation existe.
  confidence = Math.max(30, confidence - Math.min(10, silentDays));
  const sources = rounded(near, shares);
  return {
    t: middle + heat,
    from: named(sources),
    sources,
    offset: mean((n) => n.offset),
    heat,
    vmc: mean(vmc),
    confidence: Math.round(Math.min(90, confidence)),
  };
}

/** Vapeur d'eau que l'air peut contenir à cette température (formule de Magnus). */
const vapour = (t) => Math.exp((17.62 * t) / (243.12 + t));
const isBath = (room) => room.types?.includes('bath');

/**
 * Humidité de chaque pièce : { v, estimated, from }, ou null. `measured` : id → % des capteurs. Sans
 * mesure, l'eau contenue dans l'air des pièces autour est ramenée à la température de la pièce : à quantité
 * égale, un air plus froid est plus humide. Une salle de bain ne sert qu'en dernier : la douche la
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
    const dry = reach(house, room, (r) => known(r) && !isBath(r));
    const near = dry.length ? dry : reach(house, room, known);
    const t = temps[room.id]?.t;
    if (!near.length || t == null) {
      out[room.id] = null;
      continue;
    }
    const shares = sharesOf(near);
    const water = near.reduce(
      (sum, { room: r }, i) => sum + shares[i] * measured[r.id] * vapour(temps[r.id].t),
      0,
    );
    out[room.id] = {
      v: Math.min(99, water / vapour(t)),
      estimated: true,
      from: named(rounded(near, shares)),
    };
  }
  return out;
}
