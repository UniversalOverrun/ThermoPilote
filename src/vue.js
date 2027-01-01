// La maison vue de biais, à 45°, étage par étage. Rend un dessin SVG : l'interface l'affiche tel
// quel, et image.js en fait une image pour le tableau de bord.
import { roomOf } from './maison.js';
import { lookOf } from './styles.js';

const AX = 0.8; // pixels par mètre, avant mise à l'échelle
const AY = 0.46;
const AZ = 0.86;
const WALL = 0.95; // murs coupés bas, pour voir dans les pièces
const THICK = 0.1;
const SLAB = 0.22;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const one = (v) => v.toFixed(1).replace('.', ',');
const r1 = (v) => Math.round(v * 10) / 10;

const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
const rgb = (c) => `rgb(${c.join(',')})`;
const SCALE = [
  [14, [44, 112, 176]],
  [17, [52, 148, 150]],
  [19, [226, 160, 62]],
  [22, [214, 78, 38]],
];
/** Bleu : frais, orange : chaud. Gris : température inconnue. */
export function floorColor(t) {
  if (t == null) return [110, 124, 130];
  if (t <= SCALE[0][0]) return SCALE[0][1];
  const next = SCALE.findIndex(([limit]) => t <= limit);
  if (next < 0) return SCALE.at(-1)[1];
  const [[a, from], [b, to]] = [SCALE[next - 1], SCALE[next]];
  return mix(from, to, (t - a) / (b - a));
}

/** Tourne la maison d'un quart de tour, `turns` fois. */
function rotate({ rooms, items }, turns, size) {
  let house = { rooms, items };
  let [w, h] = size;
  for (let k = 0; k < turns; k += 1) {
    const height = h;
    house = {
      rooms: house.rooms.map((r) => ({ ...r, x: height - r.y - r.h, y: r.x, w: r.h, h: r.w })),
      items: house.items.map((i) => ({ ...i, x: height - i.y, y: i.x, v: i.v ? 0 : 1 })),
    };
    [w, h] = [h, w];
  }
  return house;
}

const HALF = { door: 0.42, open: 0.62, window: 0.6 };

/** Murs d'un étage : limites entre deux cases qui n'ont pas la même pièce, ouvertures découpées. */
function wallsOf(house, l) {
  const rooms = house.rooms.filter((r) => r.l === l);
  const axis = (a, size) =>
    [...new Set(rooms.flatMap((r) => [r[a], r[a] + r[size]]))].sort((p, q) => p - q);
  const [xs, ys] = [axis('x', 'w'), axis('y', 'h')];
  const plan = { rooms, items: [] };
  const owner = (i, j) =>
    i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1
      ? undefined
      : cells[i * (ys.length - 1) + j].room;
  const cells = [];
  for (let i = 0; i < xs.length - 1; i += 1)
    for (let j = 0; j < ys.length - 1; j += 1)
      cells.push({
        x: xs[i],
        y: ys[j],
        w: xs[i + 1] - xs[i],
        h: ys[j + 1] - ys[j],
        room: roomOf(plan, { l, x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 }),
      });
  const gaps = house.items.filter((i) => i.l === l && HALF[i.k]);
  const walls = [];
  const line = (v, c, list) => {
    // `list` : [début, fin, pièce avant, pièce après] le long de la ligne.
    for (const [from, to, before, after] of list) {
      if (before === after) continue;
      const holes = gaps
        .filter((i) => Boolean(i.v) === v && Math.abs((v ? i.x : i.y) - c) < 0.3)
        .map((i) => ({ item: i, at: v ? i.y : i.x }));
      const stops = [
        from,
        to,
        ...holes.flatMap((g) => [g.at - HALF[g.item.k], g.at + HALF[g.item.k]]),
      ]
        .filter((p) => p >= from && p <= to)
        .sort((a, b) => a - b);
      for (let k = 1; k < stops.length; k += 1) {
        const [a, b] = [stops[k - 1], stops[k]];
        if (b - a < 0.01) continue;
        const mid = (a + b) / 2;
        const hole = holes.find((g) => Math.abs(mid - g.at) <= HALF[g.item.k]);
        walls.push({ v, c, a, b, before, after, item: hole?.item });
      }
    }
  };
  xs.forEach((c, i) =>
    line(
      true,
      c,
      ys.slice(1).map((to, j) => [ys[j], to, owner(i - 1, j), owner(i, j)]),
    ),
  );
  ys.forEach((c, j) =>
    line(
      false,
      c,
      xs.slice(1).map((to, i) => [xs[i], to, owner(i, j - 1), owner(i, j)]),
    ),
  );
  return { cells: cells.filter((c) => c.room), walls };
}

/** Plus grande partie visible d'une pièce, pour y poser son étiquette. */
function anchorOf(cells, room) {
  const own = cells.filter((c) => c.room === room);
  const total = own.reduce((s, c) => s + c.w * c.h, 0);
  if (!total) return null;
  const middle = ['x', 'y'].map((a, k) => {
    const size = k ? 'h' : 'w';
    return own.reduce((s, c) => s + (c[a] + c[size] / 2) * c.w * c.h, 0) / total;
  });
  const inside = own.some(
    (c) => middle[0] >= c.x && middle[0] <= c.x + c.w && middle[1] >= c.y && middle[1] <= c.y + c.h,
  );
  if (inside) return middle;
  const big = own.reduce((a, c) => (c.w * c.h > a.w * a.h ? c : a));
  return [big.x + big.w / 2, big.y + big.h / 2];
}

/** Un radiateur chauffe en vrai. Ses courtes pauses à 0 W ne comptent pas, sinon tout clignote. */
const isRunning = (live, h) =>
  h.real && (h.ids.some((id) => live.warming?.[id]) || h.realPower == null || h.realPower >= 50);

/** Ce que l'on dit de chaque pièce. */
export function roomFacts({ house, live }, room) {
  const temp = live?.temps?.[room.id];
  const heaters = (live?.decision?.heaters ?? []).filter((h) => h.rooms.includes(room.id));
  const targets = heaters.map((h) => h.target).filter((t) => t != null);
  const items = new Set(
    house.items.filter((i) => i.l === room.l && roomOf(house, i)?.id === room.id).map((i) => i.id),
  );
  return {
    t: temp?.t ?? null,
    estimated: Boolean(temp?.estimated),
    target: targets.length ? Math.max(...targets) : null,
    heated: heaters.length > 0,
    heating: heaters.some((h) => isRunning(live, h)),
    window: Boolean(live?.windows?.[room.id]),
    other: Boolean(live?.others?.[room.id]),
    alert: (live?.faults ?? []).some((f) => items.has(f.key.split(':')[1])),
  };
}

const FLAME = 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z';
/** Flamme pleine et orange : ça chauffe. Vide et grise : éteint. (x, y) : coin en haut à gauche. */
const flame = (on, x, y, size) =>
  `<g data-flame="${on ? 'on' : 'off'}" transform="translate(${r1(x)} ${r1(y)}) scale(${r1((size / 24) * 100) / 100})"><path d="${FLAME}" fill="${on ? '#ff7a1a' : 'none'}" stroke="${on ? '#e85d04' : '#84909a'}" stroke-width="${on ? 1.4 : 2.2}" stroke-linejoin="round"/></g>`;

const SIGNS = {
  alert: ['#e5394a', 'M12 5v9M12 18.4v.2', 3.6],
  window: ['#1e9bd7', 'M6 5h12v14H6zM12 5v14M6 12h12', 2],
  // Trois vagues d'air chaud : un appoint, un sèche-linge, le soleil. Pas une flamme : ce n'est pas le radiateur.
  other: [
    '#8b5cd6',
    'M6 5c3 2.5-3 4.5 0 7s-3 4.5 0 7M12 5c3 2.5-3 4.5 0 7s-3 4.5 0 7M18 5c3 2.5-3 4.5 0 7s-3 4.5 0 7',
    2.2,
  ],
};
/** Pastilles à cheval sur le coin en haut à droite d'une bulle : elles ne cachent ni nom ni valeur. */
const signs = (facts, x, y, r) =>
  Object.keys(SIGNS)
    .filter((key) => facts[key])
    .map((key, i) => {
      const [color, d, width] = SIGNS[key];
      const cx = x - i * r * 2.1;
      return `<g data-sign="${key}"><circle cx="${r1(cx)}" cy="${r1(y)}" r="${r1(r)}" fill="${color}" stroke="#ffffff" stroke-width="2"/><g transform="translate(${r1(cx - r * 0.8)} ${r1(y - r * 0.8)}) scale(${r1(((r * 1.6) / 24) * 100) / 100})"><path d="${d}" fill="none" stroke="#ffffff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
    })
    .join('');

/**
 * `names` : 'bulles', 'cotes' (noms sur les côtés), 'rangs' (noms au-dessus et au-dessous, pour un
 * écran étroit), 'numeros' ou 'chiffres' (températures seules).
 * `turns` : quarts de tour. `level` : un seul étage, sinon tous. `text` : taille des étiquettes.
 */
export function drawHouse(state, options = {}) {
  const {
    width = 1280,
    height = 720,
    turns = 0,
    level = null,
    text = 1,
    names: kind = 'bulles',
  } = options;
  // Noms sur les côtés : la maison garde le milieu.
  const side = kind === 'cotes' ? BOX + 40 : 0;
  const look = lookOf(options.look ?? state.config?.look);
  const { live } = state;
  const plan = state.house;
  const levels = plan.levels
    .map((name, l) => ({ name, l }))
    .filter(({ l }) => (level === null || l === level) && plan.rooms.some((r) => r.l === l));
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="La maison vue de biais">${look.panel ? `<rect width="${width}" height="${height}" fill="${look.panel}"/>` : ''}`;
  if (!levels.length)
    return `${open}<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-size="34" fill="#8a9ba0">Dessine d’abord tes pièces dans le plan</text></svg>`;

  const shown = plan.rooms.filter((r) => levels.some(({ l }) => l === r.l));
  // Noms en rangs : la maison garde la hauteur qui reste entre eux.
  const [above, below] =
    kind === 'rangs' ? rowsFor(shown.length).map((n) => n * (ROW + GAP) + GAP / 2) : [0, 0];
  const room = height - above - below;
  const edge = (list, f) => Math[f](...list);
  const left = edge(
    shown.map((r) => r.x),
    'min',
  );
  const top = edge(
    shown.map((r) => r.y),
    'min',
  );
  const size = [
    edge(
      shown.map((r) => r.x + r.w),
      'max',
    ) - left,
    edge(
      shown.map((r) => r.y + r.h),
      'max',
    ) - top,
  ];
  const move = (o) => ({ ...o, x: o.x - left, y: o.y - top });
  const house = rotate(
    { rooms: shown.map(move), items: plan.items.map(move) },
    ((turns % 4) + 4) % 4,
    size,
  );
  const [w, h] = turns % 2 ? [size[1], size[0]] : size;

  // Superposés : chaque étage est soulevé juste au-dessus de celui du dessous. Décalés : on garde
  // la disposition qui donne le plus grand dessin.
  const wide = (w + h) * AX;
  const deep = (w + h) * AY + (WALL + SLAB) * AZ;
  const piled = (options.floors ?? state.config?.floors) !== 'decales';
  const places = piled
    ? [(i) => [0, -i * deep * 0.58]]
    : [
        (i) => [i % 2 ? wide * 0.56 : 0, -i * deep * 0.62],
        (i) => [0, -i * deep * 1.02],
        (i) => [i * wide * 1.02, 0],
      ];
  const layouts = places.map((place) => {
    const corners = levels.flatMap((_, i) => {
      const [dx, dy] = place(i);
      return [
        [dx - h * AX, dy - WALL * AZ],
        [dx + w * AX, dy + (w + h) * AY + SLAB * AZ],
      ];
    });
    const x0 = Math.min(...corners.map((c) => c[0]));
    const x1 = Math.max(...corners.map((c) => c[0]));
    const y0 = Math.min(...corners.map((c) => c[1]));
    const y1 = Math.max(...corners.map((c) => c[1]));
    const k = Math.min((width - 60 - 2 * side) / (x1 - x0), (room - 70) / (y1 - y0), 120);
    return {
      place,
      k,
      dx: width / 2 - ((x0 + x1) / 2) * k,
      dy: above + room / 2 - ((y0 + y1) / 2) * k,
    };
  });
  const best = layouts.reduce((a, b) => (b.k > a.k * 1.05 ? b : a));
  const { k } = best;
  const project = (i) => {
    const [ox, oy] = best.place(i);
    return (x, y, z = 0) => [
      r1(best.dx + (ox + (x - y) * AX) * k),
      r1(best.dy + (oy + (x + y) * AY - z * AZ) * k),
    ];
  };

  const poly = (points, fill, extra = '') =>
    `<path d="M${points.map((p) => p.join(' ')).join('L')}Z" fill="${fill}" ${look.edge ? `stroke="${look.edge}" stroke-width="1.2" stroke-linejoin="round"` : ''} ${extra}/>`;
  /** Boîte droite : dessus, face avant droite (x+), face avant gauche (y+). */
  const box = (P, [x0, y0, z0], [x1, y1, z1], colors, extra = '') =>
    `<g ${extra}>${poly([P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z0)], colors[1])}${poly([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], colors[2])}${poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], colors[0])}</g>`;

  const facts = new Map(plan.rooms.map((r) => [r.id, roomFacts(state, r)]));
  const isOpen = (id) => live?.openings?.some((o) => o.id === id && o.ok && o.open);
  const isHot = (id) =>
    live?.decision?.heaters.some((d) => d.ids.includes(id) && isRunning(live, d));
  const labels = [];
  const busy = []; // radiateurs et escaliers, à laisser visibles
  const links = [];
  const spots = levels.map((_, i) => project(i));
  const plans = [];
  /** Ce point du dessin tombe-t-il sur un étage, murs compris ? */
  const covered = (px, py) =>
    plans.some((cells, i) =>
      [0, WALL].some((z) => {
        const [ox, oy] = best.place(i);
        const a = ((px - best.dx) / k - ox) / AX;
        const b = ((py - best.dy) / k - oy + z * AZ) / AY;
        const [x, y] = [(a + b) / 2, (b - a) / 2];
        return cells.some((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
      }),
    );

  const drawn = levels.map(({ l }, i) => {
    const P = spots[i];
    const { cells, walls } = wallsOf(house, l);
    plans[i] = cells;
    const items = house.items.filter((o) => o.l === l);
    let base = '';
    for (const c of walls.filter((s) => s.before && !s.after)) {
      const p = c.v ? (t, z) => P(c.c, t, z) : (t, z) => P(t, c.c, z);
      base += poly([p(c.a, 0), p(c.b, 0), p(c.b, -SLAB), p(c.a, -SLAB)], look.slab[c.v ? 0 : 1]);
    }
    const floors = house.rooms
      .filter((r) => r.l === l)
      .map((room) => {
        const own = cells.filter((c) => c.room === room);
        if (!own.length) return '';
        const color = floorColor(facts.get(room.id).t);
        const paint = look.floor(rgb(color));
        const d = own
          .map(
            (c) =>
              `M${[P(c.x, c.y), P(c.x + c.w, c.y), P(c.x + c.w, c.y + c.h), P(c.x, c.y + c.h)].map((p) => p.join(' ')).join('L')}Z`,
          )
          .join('');
        const at = anchorOf(cells, room);
        labels.push({
          room,
          at: P(...at),
          facts: facts.get(room.id),
          rank: 1 + plan.rooms.findIndex((r) => r.id === room.id),
        });
        return `<path data-room="${esc(room.id)}" d="${d}" fill="${paint.fill}" fill-opacity="${paint.opacity}" stroke="${paint.line}" stroke-width="${paint.width}"/>`;
      })
      .join('');

    // Du fond vers l'avant.
    const parts = [];
    const add = (x, y, svg) => parts.push([x + y, svg]);
    for (const s of walls) {
      const half = THICK / 2;
      const at = (a, b, z0, z1, colors, extra) =>
        s.v
          ? box(P, [s.c - half, a, z0], [s.c + half, b, z1], colors, extra)
          : box(P, [a, s.c - half, z0], [b, s.c + half, z1], colors, extra);
      // Un mur devant une pièce la cacherait : il est presque transparent.
      const paint = look.wall;
      const veil = s.before ? `opacity="${look.veil}"` : '';
      const kind = s.item?.k;
      const [mx, my] = s.v ? [s.c, (s.a + s.b) / 2] : [(s.a + s.b) / 2, s.c];
      if (!kind) add(mx, my, at(s.a, s.b, 0, WALL, paint, veil));
      if (kind === 'window') {
        const opened = isOpen(s.item.id);
        const glass = opened
          ? ['#ffb27a', '#ff8a4c', '#ff9d64']
          : ['#e6f8ff', '#7fc9e6', '#9adcf4'];
        add(mx, my, at(s.a, s.b, 0, 0.3, paint, veil));
        if (opened) {
          // Battant ouvert vers l'extérieur.
          const out = s.after ? -0.5 : 0.5;
          const [lo, hi] = [Math.min(0, out), Math.max(0, out)];
          add(
            mx,
            my + 0.01,
            s.v
              ? box(P, [s.c + lo, s.a, 0.3], [s.c + hi, s.a + 0.06, WALL], glass, 'opacity="0.9"')
              : box(P, [s.a, s.c + lo, 0.3], [s.a + 0.06, s.c + hi, WALL], glass, 'opacity="0.9"'),
          );
        } else add(mx, my + 0.01, at(s.a, s.b, 0.3, WALL, glass, 'opacity="0.7"'));
      }
      if (kind === 'door') {
        const { wood } = look;
        const into = s.after ? 0.7 : -0.7;
        const [lo, hi] = [Math.min(0, into), Math.max(0, into)];
        add(
          mx,
          my,
          s.v
            ? box(P, [s.c + lo, s.a, 0], [s.c + hi, s.a + 0.06, WALL], wood, 'opacity="0.85"')
            : box(P, [s.a, s.c + lo, 0], [s.a + 0.06, s.c + hi, WALL], wood, 'opacity="0.85"'),
        );
      }
    }
    for (const o of items) {
      if (o.k === 'heater') {
        const hot = isHot(o.id);
        const [a, b] = o.v ? [0.09, 0.5] : [0.5, 0.09];
        const colors = hot ? ['#ffd2a6', '#e2551b', '#ff7a33'] : look.off;
        const [cx, cy] = P(o.x, o.y);
        busy.push(
          around([
            P(o.x - a, o.y - b, 0),
            P(o.x + a, o.y + b, 0.6),
            P(o.x - a, o.y + b, 0.6),
            P(o.x + a, o.y - b, 0.6),
          ]),
        );
        const glow = hot
          ? `<ellipse cx="${cx}" cy="${cy}" rx="${r1(1.05 * AX * k)}" ry="${r1(1.05 * AY * k)}" fill="#ffb066" opacity="0.38"/>`
          : '';
        add(o.x, o.y, glow + box(P, [o.x - a, o.y - b, 0.08], [o.x + a, o.y + b, 0.6], colors));
      }
      if (o.k === 'stairs') {
        let steps = '';
        for (let n = 0; n < 6; n += 1) {
          const p = -0.6 + n * 0.2;
          const z = 0.15 * (n + 1);
          steps += o.v
            ? box(P, [o.x - 0.35, o.y - p - 0.2, 0], [o.x + 0.35, o.y - p, z], look.step)
            : box(P, [o.x - p - 0.2, o.y - 0.35, 0], [o.x - p, o.y + 0.35, z], look.step);
        }
        add(o.x, o.y, steps);
        const [sa, sb] = o.v ? [0.35, 0.6] : [0.6, 0.35];
        busy.push(
          around([
            P(o.x - sa, o.y - sb, 0.9),
            P(o.x + sa, o.y + sb, 0),
            P(o.x - sa, o.y + sb, 0),
            P(o.x + sa, o.y - sb, 0),
          ]),
        );
        // L'escalier relie deux étages écartés sur le dessin.
        const other = levels.findIndex((q) => q.l === l + 1);
        if (other >= 0) links.push([P(o.x, o.y, 0.9), spots[other](o.x, o.y)]);
      }
    }
    parts.sort((a, b) => a[0] - b[0]);
    // Superposés : des traits montrent où l'étage se pose sur celui du dessous.
    let drops = '';
    if (piled && i) {
      const corners = cells.flatMap((c) => [
        [c.x, c.y + c.h],
        [c.x + c.w, c.y],
        [c.x + c.w, c.y + c.h],
      ]);
      const far = (f) => corners.reduce((a, b) => (f(b) > f(a) ? b : a));
      for (const p of [far(([x, y]) => y - x), far(([x, y]) => x - y), far(([x, y]) => x + y)])
        drops += `<path d="M${P(...p, -SLAB).join(' ')}L${spots[i - 1](...p).join(' ')}" stroke="${look.title}" stroke-width="2" stroke-dasharray="7 6" opacity="0.8"/>`;
    }
    return { svg: drops + base + floors + parts.map((p) => p[1]).join('') };
  });

  const dashed = links
    .map(
      ([a, b]) =>
        `<path d="M${a.join(' ')}L${b.join(' ')}" stroke="${look.link}" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round" opacity="0.8"/>`,
    )
    .join('');
  // Nom de chaque étage le long d'un bord avant, là où il ne recouvre aucun étage.
  const sides =
    kind === 'cotes'
      ? columnsOf(labels, { width, height })
      : kind === 'rangs'
        ? rowsOf(labels, { width, height })
        : null;
  const titles = [];
  if (levels.length > 1)
    levels.forEach(({ name }, i) => {
      const label = cut(name, 22);
      const size = { w: label.length * 12.5 * text, h: 24 * text };
      const spot = (px, py) => ({
        ...size,
        x: Math.min(width - side - size.w / 2 - 8, Math.max(side + size.w / 2 + 8, px)),
        y: Math.min(height - below - size.h / 2 - 6, Math.max(above + size.h / 2 + 6, py)),
      });
      const P = spots[i];
      const choices = [0.32, 0.6, 0.1, 0.85].flatMap((f) => {
        const [lx, ly] = P(w * f, h, -SLAB);
        const [rx, ry] = P(w, h * f, -SLAB);
        const gap = size.w / 2 + 6;
        return [spot(lx - gap, ly + 26 * text), spot(rx + gap, ry + 26 * text)];
      });
      const [bx, by] = P(0, h, WALL);
      choices.push(spot(bx, by - 22 * text));
      const hits = (c) => {
        let n = titles.some((o) => overlap(c, o, 6) > 0) ? 20 : 0;
        for (const fx of [-0.5, -0.25, 0, 0.25, 0.5])
          for (const fy of [-0.5, 0.5]) if (covered(c.x + fx * c.w, c.y + fy * c.h)) n += 1;
        for (const s of sides ?? [])
          if (crosses(s.at, { x: s.from.at(-1)[0], y: s.from.at(-1)[1] }, c)) n += 3;
        return n;
      };
      const at = choices.map((c) => [hits(c), c]).reduce((p, q) => (q[0] < p[0] ? q : p))[1];
      titles.push({ ...at, label });
    });
  const names = titles
    .map(
      (t) =>
        `<text x="${r1(t.x)}" y="${r1(t.y + 7 * text)}" text-anchor="middle" font-size="${20 * text}" font-weight="600" fill="${look.title}">${esc(t.label)}</text>`,
    )
    .join('');
  const frame = { width, height, text, look, busy, titles, kind };
  const signs = sides
    ? columns(sides, frame)
    : kind === 'bulles'
      ? tags(labels, frame)
      : badges(labels, frame);
  return `${open}${drawn.map((d) => d.svg).join('')}${dashed}${names}${signs}</svg>`;
}

/** Rectangle qui entoure des points. */
function around(points) {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}
/** Surface commune de deux rectangles (centre, largeur, hauteur), avec un écart à garder. */
function overlap(a, b, gap = 0) {
  const dx = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
  const dy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y);
  return dx > 0 && dy > 0 ? Math.min(dx, a.w, b.w) * Math.min(dy, a.h, b.h) : 0;
}
/** Un trait passe-t-il dans ce rectangle ? */
const crosses = ([ax, ay], b, box) => {
  for (let f = 0.1; f < 1; f += 0.1)
    if (
      Math.abs(ax + (b.x - ax) * f - box.x) < box.w / 2 &&
      Math.abs(ay + (b.y - ay) * f - box.y) < box.h / 2
    )
      return true;
  return false;
};

/** Nom entier, sur deux lignes s'il est long. */
export function wrap(name, max = 15) {
  if (name.length <= max) return [name];
  const words = name.split(/\s+/);
  let first = '';
  while (words.length && `${first} ${words[0]}`.trim().length <= max)
    first = `${first} ${words.shift()}`.trim();
  if (!first) return [cut(name, max + 3)];
  return words.length ? [first, cut(words.join(' '), max + 3)] : [first];
}

const STEP = 18;
const REACH = 16; // pas autour de la pièce
/**
 * Place chaque bulle au plus près de sa pièce, sans toucher une autre bulle ni un nom d'étage, et en
 * laissant voir radiateurs et escaliers quand c'est possible.
 */
function arrange(boxes, { width, height, busy, titles }) {
  const cost = (b, x, y, ready) => {
    const here = { x, y, w: b.w, h: b.h };
    let sum = Math.hypot(x - b.at[0], (y - b.at[1]) * 1.2);
    for (const o of ready) {
      const area = overlap(here, o, 8);
      if (area) sum += 1e4 + area * 10;
      // Ni trait sous une bulle, ni bulle sur le trait d'une autre.
      if (o.at && (crosses(b.at, here, o) || crosses(o.at, o, here))) sum += 250;
    }
    for (const t of titles) if (overlap(here, t, 4)) sum += 5e3;
    for (const o of busy) sum += overlap(here, o) * 0.12;
    return sum;
  };
  for (let round = 0; round < 4; round += 1) {
    let moved = false;
    for (const b of boxes) {
      const ready = boxes.filter((o) => o !== b && (round || o.done));
      let found = null;
      for (let i = -REACH; i <= REACH; i += 1)
        for (let j = -REACH; j <= REACH; j += 1) {
          const x = Math.min(width - b.w / 2 - 6, Math.max(b.w / 2 + 6, b.at[0] + i * STEP));
          const y = Math.min(height - b.h / 2 - 6, Math.max(b.h / 2 + 6, b.at[1] + j * STEP));
          if (found && Math.hypot(x - b.at[0], (y - b.at[1]) * 1.2) >= found[0]) continue;
          const value = cost(b, x, y, ready);
          if (!found || value < found[0]) found = [value, x, y];
        }
      if (found[1] !== b.x || found[2] !== b.y || !b.done) moved = true;
      [b.x, b.y, b.done] = [found[1], found[2], true];
    }
    if (round && !moved) break;
  }
}

const lineOf = ({ alert, heating, window }, look) =>
  alert ? '#ff6b78' : window ? '#8fdcff' : heating ? '#ff8a3c' : look.chip.line;
const warmth = (facts) =>
  facts.t == null ? '?' : `${facts.estimated ? '≈ ' : ''}${one(facts.t)}°`;

const BOX = 250; // largeur des bulles sur les côtés
/** La température visée, ou rien sans chauffage ou à l'arrêt. */
const aimOf = ({ target }) => (target == null ? '' : `Cible ${String(target).replace('.', ',')}°`);

/** Places des deux colonnes de noms, de part et d'autre de la maison, dans l'ordre du dessin. */
function columnsOf(labels, { width, height }) {
  const sorted = [...labels].sort((a, b) => a.at[0] - b.at[0]);
  const half = Math.ceil(sorted.length / 2);
  return [sorted.slice(0, half), sorted.slice(half)].flatMap((list, right) => {
    const step = height / list.length;
    const f = Math.min(1, step / 206);
    return list
      .sort((a, b) => a.at[1] - b.at[1])
      .map((label, n) => {
        const name = wrap(label.room.name, 14);
        const x = right ? width - BOX - 20 : 20;
        return {
          ...label,
          name,
          f,
          x,
          w: BOX,
          y: r1(step * (n + 0.5)),
          h: (76 + name.length * 34 + (aimOf(label.facts) ? 38 : 0)) * f,
          from: [[right ? x : x + BOX, r1(step * (n + 0.5))]],
        };
      });
  });
}

const ACROSS = 3; // bulles par rang, sur un écran étroit
const GAP = 18;
const SHRINK = 0.9;
const ROW = 182 * SHRINK; // hauteur d'un rang : un nom sur deux lignes et la cible
const PHONE = 720;
/** Nombre de rangs au-dessus et au-dessous de la maison. */
const rowsFor = (count) => {
  const rows = Math.ceil(count / ACROSS);
  return [Math.ceil(rows / 2), Math.floor(rows / 2)];
};

/**
 * Taille du dessin dans l'interface, la même que sur la carte du tableau de bord. Il s'agrandit
 * quand il y a beaucoup de pièces, pour que les noms restent lisibles.
 */
export function frameOf(count, narrow) {
  if (!narrow)
    return { names: 'cotes', width: 1280, height: Math.max(720, Math.ceil(count / 2) * 150) };
  const [above, below] = rowsFor(count);
  return {
    names: 'rangs',
    width: PHONE,
    height: Math.round(560 + (above + below) * (ROW + GAP)),
    text: 1.1,
  };
}

/** Places des noms en rangs : les pièces du haut du dessin au-dessus, les autres au-dessous. */
function rowsOf(labels, { width, height }) {
  const sorted = [...labels].sort((a, b) => a.at[1] - b.at[1]);
  const [above, below] = rowsFor(labels.length);
  const half = Math.ceil((labels.length * above) / (above + below));
  const w = (width - GAP * (ACROSS + 1)) / ACROSS;
  return [sorted.slice(0, half), sorted.slice(half).reverse()].flatMap((list, low) => {
    const rows = Math.ceil(list.length / ACROSS);
    // Du bord du dessin vers la maison.
    return Array.from({ length: rows }, (_, n) => {
      // Un rang incomplet reste au bord : les traits passent entre les bulles des rangs pleins.
      const row = list
        .slice(
          Math.max(0, list.length - (rows - n) * ACROSS),
          list.length - (rows - n - 1) * ACROSS,
        )
        .sort((a, b) => a.at[0] - b.at[0]);
      const pad = (width - row.length * w - (row.length - 1) * GAP) / 2;
      const out = (v) => r1(low ? height - v : v); // distance au bord, en haut comme en bas
      const top = GAP / 2 + n * (ROW + GAP);
      return row.map((label, i) => {
        const name = wrap(label.room.name, 12);
        const h = (76 + name.length * 34 + (aimOf(label.facts) ? 38 : 0)) * SHRINK;
        const x = r1(pad + i * (w + GAP));
        const from = [[r1(x + w / 2), out(top + ROW / 2 + h / 2)]];
        if (n < rows - 1) {
          // Un rang plus près de la maison : le trait passe entre ses bulles.
          const middle = Math.abs(x + w / 2 - width / 2) < w / 3;
          const side = (middle ? label.at[0] : x) < width / 2 ? 1 : 2;
          const lane = GAP / 2 + side * (w + GAP) + (middle === (side === 1) ? 4 : -4);
          from.push(
            [r1(lane), out(top + ROW + GAP / 2)],
            [r1(lane), out(rows * (ROW + GAP) + GAP / 2)],
          );
        }
        return { ...label, name, f: SHRINK, x, w, y: out(top + ROW / 2), h, from };
      });
    }).flat();
  });
}

/** Noms et températures sur les côtés, reliés chacun à leur pièce. */
function columns(boxes, { look }) {
  const drawn = boxes.map(({ room, at, facts, name, f, x, w, y, h, from }) => {
    const line = lineOf(facts, look);
    const strong = line === look.chip.line ? look.title : line;
    const row = (v, dy, size, color, weight) =>
      `<text x="${x + 16}" y="${r1(y - h / 2 + dy * f)}" font-size="${r1(size * f)}" font-weight="${weight}" fill="${color}">${esc(v)}</text>`;
    const value = warmth(facts);
    const aim = aimOf(facts);
    const base = 52 + name.length * 34;
    const icons = `${facts.heated ? flame(facts.heating, x + w - 10 - 40 * f, y - h / 2 + (base - 37) * f, 40 * f) : ''}${signs(facts, x + w - 4, y - h / 2 + 3, 19 * f)}`;
    return [
      `<path d="M${[...from, at].map((p) => p.join(' ')).join('L')}" fill="none" stroke="${strong}" stroke-width="2.5" opacity="0.75"/><circle cx="${at[0]}" cy="${at[1]}" r="9" fill="${strong}" stroke="#ffffff" stroke-width="2.5"/>`,
      `<g data-room="${esc(room.id)}"><rect x="${x}" y="${r1(y - h / 2)}" width="${r1(w)}" height="${r1(h)}" rx="${look.chip.round}" fill="${look.chip.fill}" fill-opacity="${look.chip.opacity}" stroke="${line}" stroke-width="${line === look.chip.line ? 1.5 : 4}"/>${name.map((v, i) => row(v, 36 + i * 32, 28, look.ink[1], 600)).join('')}${row(value, base, facts.heated && value.length > 5 ? 42 : 50, look.ink[0], 700)}${aim ? row(aim, base + 38, 30, look.ink[1], 400) : ''}${icons}</g>`,
    ];
  });
  return drawn.map((d) => d[0]).join('') + drawn.map((d) => d[1]).join('');
}

/** Une pastille par pièce : son numéro, repris dans la liste, ou seulement sa température. */
function badges(labels, { width, height, look, busy, titles, kind }) {
  const f = Math.min(1, Math.max(0.65, Math.sqrt(9 / labels.length)));
  const boxes = labels.map(({ room, at, facts, rank }) => {
    const value = kind === 'numeros' ? String(rank) : warmth(facts);
    // La flamme va avec la température ; un numéro reste seul, la liste dit le reste.
    const lit = kind !== 'numeros' && facts.heated;
    const w = Math.max(66, value.length * 28 + 24 + (lit ? 34 : 0)) * f;
    return { room, facts, at, value, lit, x: at[0], y: at[1], h: 66 * f, w };
  });
  arrange(boxes, { width, height, busy, titles });
  return boxes
    .map((b) => {
      const line = lineOf(b.facts, look);
      const far = Math.abs(b.x - b.at[0]) > b.w / 2 || Math.abs(b.y - b.at[1]) > b.h / 2;
      const link = far
        ? `<path d="M${b.at.join(' ')}L${r1(b.x)} ${r1(b.y)}" stroke="${look.title}" stroke-width="2.5"/><circle cx="${b.at[0]}" cy="${b.at[1]}" r="6" fill="${look.title}"/>`
        : '';
      return `${link}<g data-room="${esc(b.room.id)}"><rect x="${r1(b.x - b.w / 2)}" y="${r1(b.y - b.h / 2)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="${r1(b.h / 2)}" fill="${look.chip.fill}" fill-opacity="0.95" stroke="${line}" stroke-width="${line === look.chip.line ? 1.5 : 5}"/>${b.lit ? flame(b.facts.heating, b.x + b.w / 2 - 50 * f, b.y - 21 * f, 40 * f) : ''}<text x="${r1(b.x - (b.lit ? 17 * f : 0))}" y="${r1(b.y + 16 * f)}" text-anchor="middle" font-size="${r1(44 * f)}" font-weight="700" fill="${look.ink[0]}">${esc(b.value)}</text></g>`;
    })
    .join('');
}

/** Étiquettes des pièces. Avec beaucoup de pièces, elles sont un peu plus petites. */
function tags(labels, { width, height, text: asked, look, busy, titles }) {
  const text = asked * Math.min(1, Math.max(0.72, Math.sqrt(9 / Math.max(1, labels.length))));
  const big = 30 * text;
  const small = 18 * text;
  const boxes = labels.map(({ room, at, facts }) => {
    const name = wrap(room.name);
    const temp = facts.t == null ? '?' : `${facts.estimated ? '≈ ' : ''}${one(facts.t)}°`;
    const goal = aimOf(facts);
    const w = Math.max(
      ...name.map((line) => line.length * small * 0.68),
      temp.length * big * 0.66 + (facts.heated ? big * 0.95 : 0),
      goal.length * small * 0.62,
    );
    return {
      room,
      name,
      temp,
      goal,
      facts,
      at,
      w: w + 26 * text,
      h: ((goal ? 78 : 58) + (name.length - 1) * 20) * text,
      x: at[0],
      y: at[1],
    };
  });
  arrange(boxes, { width, height, busy, titles });
  const lines = boxes
    .filter((b) => Math.abs(b.x - b.at[0]) > b.w / 2 || Math.abs(b.y - b.at[1]) > b.h / 2)
    .map(
      (b) =>
        `<path d="M${b.at.join(' ')}L${r1(b.x)} ${r1(b.y)}" stroke="${look.title}" stroke-width="2"/><circle cx="${b.at[0]}" cy="${b.at[1]}" r="5" fill="${look.title}"/>`,
    )
    .join('');
  return (
    lines +
    boxes
      .map((b) => {
        const x = b.x - b.w / 2;
        const y = b.y - b.h / 2;
        const low = (b.name.length - 1) * 20;
        const { alert, heating, window } = b.facts;
        const line = alert ? '#ff6b78' : window ? '#8fdcff' : heating ? '#ff8a3c' : look.chip.line;
        const icon = 27 * text;
        const icons = `${b.facts.heated ? flame(b.facts.heating, x + b.w - 5 * text - icon, y + (26 + low) * text, icon) : ''}${signs(b.facts, x + b.w - 5 * text, y + 4 * text, 10 * text)}`;
        const row = (value, dy, size, color, weight) =>
          `<text x="${r1(x + 13 * text)}" y="${r1(y + dy * text)}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(value)}</text>`;
        return `<g data-room="${esc(b.room.id)}"><rect x="${r1(x)}" y="${r1(y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="${look.chip.round * text}" fill="${look.chip.fill}" fill-opacity="${look.chip.opacity}" stroke="${line}" stroke-width="${line === look.chip.line ? 1 : 2.5}"/>${b.name.map((line, n) => row(line, 21 + n * 20, small, look.ink[1], 600)).join('')}${row(b.temp, 50 + low, big, look.ink[0], 700)}${b.goal ? row(b.goal, 70 + low, small, look.ink[2], 400) : ''}${icons}</g>`;
      })
      .join('')
  );
}
