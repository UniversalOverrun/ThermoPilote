// Plan de la maison : pièces voisines, portes, et température estimée d'une pièce sans capteur.

import { countOf, heatSeen, offsetOf, trustOf } from './apprentissage.js';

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
// `passage` et `shut` : porte avec un capteur, ouverte ou fermée.
const LINKS = ['open', 'stairs', 'passage', 'door', 'shut', 'wall', 'floor'];
const kindOf = (item) =>
  item.k === 'door' && item.now ? (item.now === 'open' ? 'passage' : 'shut') : item.k;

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
      const kinds = house.items.filter(joins).map(kindOf);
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
  passage: { offset: -0.7, confidence: 78 },
  door: { offset: -1, confidence: 75 },
  shut: { offset: -1, confidence: 55 },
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
// Degrés gagnés par heure de chauffe récente, tant que ce n'est pas appris. Une pièce ouverte sur une
// autre partage sa chaleur : elle gagne moins.
const GAIN = 1.1;
const GAIN_OPEN = 0.65;
// Ce qui part d'une pièce, en W par °C d'écart : vers les autres pièces selon le passage, et vers dehors
// selon sa surface et sa VMC. Une baie ouverte brasse beaucoup d'air.
const FLOWS = { open: 250, stairs: 80, passage: 120, door: 30, shut: 10 };
const [WALL, FLOOR] = [4, 1]; // par m de mur commun, par m² de plancher commun
const LEAKS = 1.5; // par m² de pièce
const VMC_FLOW = 15;
const GAIN_TOP = 2;
const FADES = 3; // heures : la chaleur d'une chauffe s'en va peu à peu
const PASSES = 0.3; // part de cette chaleur qui profite à la pièce d'à côté

/**
 * Chauffe récente d'une pièce, en heures, dont l'effet s'efface peu à peu. Un radiateur qui marche par
 * petits coups compte donc aussi : deux minutes sur six réchauffent la pièce. `memory` : { v, at }.
 */
export function heatShare(memory = { v: 0, at: null }, heating, now) {
  const minutes = memory.at === null ? 0 : Math.max(0, now - memory.at) / 60e3;
  const stays = Math.exp(-Math.min(10, minutes) / 60 / FADES);
  return { v: memory.v * stays + (heating ? FADES * (1 - stays) : 0), at: now };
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

/**
 * Pièce ouverte sur une autre, ou reliée par un escalier, et puissance connue : un gros radiateur dans
 * une petite pièce la réchauffe plus. `gain` : °C par heure de chauffe récente ; `drop` : °C perdus vers
 * dehors sans chauffer, pour `cold` °C d'écart avec dehors. Derrière une porte, trop d'inconnues : null.
 */
function bodyOf(room, near, power, cold) {
  if (!power || !near.some((n) => ['open', 'stairs'].includes(n.link))) return null;
  const inner = near.reduce(
    (sum, n) => sum + (FLOWS[n.link] ?? 0) + n.wall * WALL + n.floor * FLOOR,
    0,
  );
  const outer = room.w * room.h * LEAKS + (room.vmc ? VMC_FLOW : 0);
  return {
    gain: Math.min(GAIN_TOP, power / (inner + outer) / FADES),
    drop: (Math.max(0, cold) * outer) / (inner + outer),
  };
}

const HELP = 0.3; // poids de cet indice face au calcul ordinaire
/**
 * Une pièce mesurée, ouverte sur celle-ci, garde sa température en chauffant trop peu pour ses propres
 * pertes : la chaleur vient sans doute d'ici. Rend { t, weight } : la température qu'il faut pour cela.
 * Seulement quand cette pièce a chauffé, et sans écart appris.
 */
function helping(house, room, known, { measured, offsets, heats, powers, outside }) {
  const own = powers[room.id] ? (heats[room.id] ?? 0) : 0;
  const next = neighbours(house, room).find(
    (n) => n.link === 'open' && known(n.room) && powers[n.room.id],
  )?.room;
  if (!own || !next || offsets[`${room.id}>${next.id}`]) return null;
  const t = measured[next.id];
  const lost = next.w * next.h * LEAKS * (t - (outside ?? t - 10));
  const lacks = lost - (powers[next.id] * (heats[next.id] ?? 0)) / FADES;
  const more = Math.min(3, Math.max(-1.5, lacks / FLOWS.open));
  return { t: t + more, weight: HELP * Math.min(1, own) };
}

/** Parts de chaque voisine, dont la somme vaut `part`. */
const scaled = (list, part) => {
  const total = list.reduce((sum, n) => sum + n.weight, 0);
  return part > 0 ? list.map((n) => ({ ...n, share: (part * n.weight) / total })) : [];
};

/**
 * Pièces sans mesure autour de `room`, elle comprise, chacune avec les pièces dont elle dépend : `share`,
 * écart (`offset`), perte de la VMC (`vmc`) et effet de son chauffage (`heat`). Un écart appris avec des
 * pièces mesurées passe avant les écarts de départ.
 */
function network(house, room, known, open, { measured, offsets, heats, powers, outside }) {
  const rooms = new Set([room]);
  const links = new Map();
  const temps = house.rooms.filter(known).map((r) => measured[r.id]);
  const inside = temps.reduce((a, b) => a + b, 0) / temps.length;
  for (const r of rooms) {
    const heated = heats[r.id];
    const learned = reach(house, r, known, open).filter((n) => offsets[`${r.id}>${n.room.id}`]);
    const near = neighbours(house, r);
    const body = bodyOf(r, near, powers[r.id], inside - (outside ?? inside - 10));
    const first = body?.gain ?? null;
    const gainNow = first ?? (near.some((n) => n.link === 'open') ? GAIN_OPEN : GAIN);
    // Moitié écart de départ, moitié calcul : l'isolation de la pièce n'est pas connue.
    const vmc = vmcLoss(r, inside, outside) * (body ? 0.5 : 1);
    const guessed = near
      .filter((n) => known(n.room) || open(n.room))
      .map((n) => {
        const { offset, confidence } = defaultsOf(r, n);
        return {
          room: n.room,
          weight: 1 / (110 - confidence) ** 2,
          // Entre deux pièces sans mesure, aucune n'est plus froide que l'autre a priori.
          offset: known(n.room) ? (body ? (offset - body.drop) / 2 : offset) : 0,
          vmc,
          heat: gainNow * (heated ?? 0),
        };
      });
    const taught = learned.map((n) => {
      const memory = offsets[`${r.id}>${n.room.id}`];
      const {
        offset,
        gain,
        usual,
        other = 0,
      } = offsetOf(memory, first, offsets[`${n.room.id}>${r.id}`]);
      // Un écart appris sans l'effet du chauffage contient sa moyenne : on la retire. Il contient
      // aussi l'effet de la VMC, qui tournait pendant l'apprentissage.
      const own =
        heated == null ? 0 : gain === null ? (first ?? GAIN) * (heated - usual) : gain * heated;
      // La voisine mesurée est plus chaude parce qu'elle chauffe, pas celle-ci.
      const heat = own - other * (heats[n.room.id] ?? 0);
      return { room: n.room, weight: 1 / Math.max(10, n.doubt - 10) ** 2, offset, vmc: 0, heat };
    });
    // Ce qui est appris remplace peu à peu le calcul.
    const seen = Math.max(0, ...learned.map((n) => countOf(offsets[`${r.id}>${n.room.id}`])));
    const trust = guessed.length ? trustOf(seen) : 1;
    const list = [...scaled(taught, trust), ...scaled(guessed, taught.length ? 1 - trust : 1)];
    links.set(r, list);
    for (const n of list) if (!known(n.room)) rooms.add(n.room);
  }
  return links;
}

/**
 * Équilibre entre ces pièces : chacune prend la moyenne de ses voisines. On refait le tour jusqu'à ce
 * que plus rien ne bouge. Rend, pour `room`, la part de chaque pièce mesurée et les corrections.
 */
function settle(links, room, known) {
  const none = { offset: 0, vmc: 0, heat: 0, shares: new Map() };
  const state = new Map();
  for (let turn = 0; turn < 200; turn += 1) {
    let moved = 0;
    for (const [r, list] of links) {
      const next = { offset: 0, vmc: 0, heat: 0, shares: new Map() };
      for (const n of list) {
        const other = known(n.room) ? none : (state.get(n.room) ?? none);
        next.offset += n.share * (n.offset + other.offset);
        next.vmc += n.share * (n.vmc + other.vmc);
        next.heat += n.share * (n.heat + PASSES * other.heat);
        const from = known(n.room) ? [[n.room, 1]] : other.shares;
        for (const [source, part] of from)
          next.shares.set(source, (next.shares.get(source) ?? 0) + n.share * part);
      }
      const old = state.get(r) ?? none;
      for (const key of ['offset', 'vmc', 'heat'])
        moved = Math.max(moved, Math.abs(next[key] - old[key]));
      for (const [source, part] of next.shares)
        moved = Math.max(moved, Math.abs(part - (old.shares.get(source) ?? 0)));
      state.set(r, next);
    }
    if (moved < 1e-6) break;
  }
  return state.get(room);
}

const HOLDS = 0.5; // les murs gardent la moitié de la chaleur, même fenêtre longtemps ouverte
/**
 * Air froid entré par une fenêtre ouverte, en part de l'écart avec dehors (0 à 0,5) : il monte en une
 * heure environ, puis s'efface au même rythme une fois la fenêtre fermée. `memory` : { v, at }.
 */
export function chillShare(memory = { v: 0, at: null }, open, now) {
  const minutes = memory.at === null ? 0 : Math.max(0, now - memory.at) / 60e3;
  const stays = Math.exp(-Math.min(10, minutes) / 60);
  return { v: memory.v * stays + (open ? HOLDS * (1 - stays) : 0), at: now };
}

const SURE = 30; // confiance en dessous de laquelle une estimation ne vaut rien
const AGREE = 0.5; // °C d'écart entre voisines : elles se confirment
const DISAGREE = 3; // °C : elles se contredisent

/**
 * Température d'une pièce sans capteur valide. Toutes les pièces sans mesure sont calculées ensemble :
 * le chauffage de l'une réchauffe un peu les autres. `measured` : id → °C, `offsets` : écarts habituels
 * appris (« pièce>autre » → { v, n }), `heats` : chauffe récente par pièce (heatShare), `powers` : puissance de ses chauffages (W), `silentDays` :
 * âge de la panne, `airing` : pièces dont la fenêtre est ouverte, écartées s'il en reste une autre,
 * `outside` : °C dehors, `chills` : air froid entré par pièce (chillShare). Null si les mesures sont trop loin pour être utiles.
 */
export function estimate(
  house,
  room,
  {
    measured,
    offsets = {},
    heats = {},
    powers = {},
    chills = {},
    silentDays = 0,
    airing = () => false,
    outside = null,
  },
) {
  const has = (r) => measured[r.id] != null;
  let known = (r) => has(r) && !airing(r);
  let open = (r) => !airing(r);
  let near = reach(house, room, known, open);
  // Rien d'assez proche sans elles : une pièce aérée ou chauffée par autre chose vaut mieux que rien.
  if (!near.some((n) => n.doubt <= 100 - SURE)) {
    [known, open] = [has, () => true];
    near = reach(house, room, known);
  }
  // Un écart déjà appris est plus sûr que l'écart de départ.
  near = near.map((n) =>
    offsets[`${room.id}>${n.room.id}`] ? { ...n, doubt: Math.max(10, n.doubt - 10) } : n,
  );
  const best = 100 - Math.min(...near.map((n) => n.doubt));
  if (!near.length || best < SURE) return null;
  const links = network(house, room, known, open, { measured, offsets, heats, powers, outside });
  const { offset, vmc, heat, shares } = settle(links, room, known);
  const parts = [...shares].map(([r, share]) => ({ room: r, share }));
  const total = parts.reduce((sum, n) => sum + n.share, 0);
  const mean = (value) => parts.reduce((sum, n) => sum + n.share * value(n), 0) / total;
  const middle = mean((n) => measured[n.room.id]);
  let confidence = best;
  if (parts.length > 1) {
    const guess = (n) => {
      const learned = offsets[`${room.id}>${n.room.id}`];
      const path = near.find((other) => other.room === n.room);
      if (!learned) return measured[n.room.id] + (path?.offset ?? offset);
      const gap = offsetOf(learned, null, offsets[`${n.room.id}>${room.id}`]);
      return measured[n.room.id] + gap.offset - (gap.other ?? 0) * (heats[n.room.id] ?? 0);
    };
    const center = mean(guess);
    const spread = Math.sqrt(mean((n) => (guess(n) - center) ** 2)) * 2;
    const part = Math.min(1, Math.max(0, (DISAGREE - spread) / (DISAGREE - AGREE)));
    // D'accord : jusqu'à 10 points de plus. En désaccord : jusqu'à 20 de moins.
    confidence += -20 + 30 * part;
  }
  // Une panne ancienne, ou des pièces en désaccord, ne font pas passer sous 30 : la pièce finirait en
  // protection contre le gel, alors qu'une estimation existe.
  confidence = Math.max(30, confidence - Math.min(10, silentDays));
  const sources = rounded(
    parts,
    parts.map((n) => n.share / total),
  );
  const plain = middle + offset - vmc + heat;
  const help = helping(house, room, known, { measured, offsets, heats, powers, outside });
  const closed = help ? plain + help.weight * (help.t - plain) : plain;
  // Fenêtre ouverte, ou refermée depuis peu : la pièce s'est rapprochée de la température dehors.
  const chill = (chills[room.id] ?? 0) * Math.max(0, closed - (outside ?? closed - 10));
  return {
    t: closed - chill,
    chill,
    from: named(sources),
    sources,
    offset,
    heat,
    vmc,
    confidence: Math.round(Math.min(90, confidence)),
  };
}

const HOUR_OF_HEAT = FADES * (1 - Math.exp(-1 / FADES)); // chauffe récente après une heure allumé
/**
 * Ce qui est appris pour remplacer un jour le capteur de `room` : `count` mesures, `links` : écart
 * habituel avec les pièces les plus utiles, chauffage éteint, et `warms` : °C gagnés face à la première
 * en une heure de chauffe, ou null si les mesures ne le montrent pas encore.
 */
export function lessonOf(house, room, offsets) {
  const pair = (r) => offsets[`${room.id}>${r.id}`];
  const gapTo = (r) => offsetOf(pair(r), null, offsets[`${r.id}>${room.id}`]);
  const near = reach(house, room, pair).sort((a, b) => a.doubt - b.doubt);
  const seen = near.find((n) => heatSeen(pair(n.room)));
  return {
    count: Math.max(0, ...near.map((n) => countOf(pair(n.room)))),
    links: near.slice(0, 3).map(({ room: r }) => ({ name: r.name, gap: gapTo(r).offset })),
    warms: seen ? gapTo(seen.room).gain * HOUR_OF_HEAT : null,
    than: seen?.room.name ?? null,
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
