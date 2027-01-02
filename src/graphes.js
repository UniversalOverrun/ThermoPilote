// Graphiques de consommation, en SVG 16:9 : cadran de 24 h, anneaux et barres.
import { money } from './argent.js';
import { lookOf } from './styles.js';
import { COOL } from './symboles.js';
import { inRanges } from './temps.js';
import { wrap } from './vue.js';

export const GRAPHS = {
  cadran: 'Cadran 24 h',
  anneau: 'Anneau heures creuses et pleines',
  anneaux: 'Trois anneaux du jour',
  barres: 'Barres sur 14 jours',
};
/** « Jeu. 31 décembre » */
export const dayName = (day) => {
  const text = new Date(`${day}T12:00`).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
  return text[0].toUpperCase() + text.slice(1);
};
const [W, H] = [960, 540];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r1 = (v) => Math.round(v * 10) / 10;
export const kwh = (v) => (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',');
/** Un total, ou « … » tant que Gladys n'a pas donné tous ses jours. */
export const amount = (part) =>
  part.reading ? '…' : `${part.about && part.kwh >= 0.05 ? '≈ ' : ''}${kwh(part.kwh)}`;
export const lasting = (hours) => {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
};
const percent = (part, all) => (all > 0 ? Math.round((part / all) * 100) : 0);

/** Arc entre deux fractions de tour, 0 en haut. */
function arc(cx, cy, r, from, to, color, width, extra = '') {
  const size = to - from;
  if (size <= 0) return '';
  if (size > 0.999)
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  const at = (f) => {
    const a = (f - 0.25) * 2 * Math.PI;
    return `${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`;
  };
  return `<path d="M${at(from)}A${r} ${r} 0 ${size > 0.5 ? 1 : 0} 1 ${at(from + size)}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
}

/**
 * `use` : bilan de useOf. `name` : pièce ou chauffe-eau. `ranges` : heures creuses.
 */
export function drawGraph(kind, { use, name, ranges, now, look: lookName, sign, day, count }) {
  const cost = (value) => money(value, sign);
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(GRAPHS[kind] ?? `${count} derniers jours`)} : ${esc(name)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>`;
  const middle = { anchor: 'middle' };
  const bold = { anchor: 'middle', weight: 700 };
  const [cx, cy] = [270, 270];
  /** Colonne de droite : trois chiffres, avec leur couleur. */
  const facts = (list) =>
    list
      .map(([label, value, color, price = ''], i) => {
        const y = 118 + i * 140;
        return `${color ? `<rect x="560" y="${y - 28}" width="10" height="82" rx="5" fill="${color}"/>` : ''}${text(590, y, label, 28, plain)}${text(590, y + 50, value, 46, strong, { weight: 700 })}${text(W - 28, y + 49, price, 32, plain, { anchor: 'end' })}`;
      })
      .join('');

  // Un autre jour : tout le tour est à lui, sans aiguille.
  const past = day ? use.days.find((d) => d.day === day) : null;
  if (kind === 'cadran') {
    const shown = past ?? use.today;
    const dial = past ? Array.from({ length: 48 }, (_, i) => past.slots?.[i] ?? 0) : use.dial;
    const base = past ? new Date(`${day}T12:00`).getTime() : now;
    const date = new Date(now);
    const R = 186;
    let ring = arc(cx, cy, R, 0, 1, g.track, 46);
    let cheap = '';
    const current = past ? 48 : date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
    for (let i = 0; i < 48; i += 1) {
      const middleOf = new Date(base).setHours(Math.floor(i / 2), (i % 2) * 30 + 15, 0, 0);
      const inside = inRanges(ranges, middleOf);
      if (inside) cheap += arc(cx, cy, R + 38, i / 48 - 0.0005, (i + 1) / 48 + 0.0005, g.hc, 9);
      const minutes = dial[i];
      if (minutes >= 1)
        ring += arc(
          cx,
          cy,
          R,
          i / 48 + 0.001,
          (i + 1) / 48 - 0.001,
          inside ? g.hc : g.hp,
          i <= current ? 46 : 16,
          `opacity="${r1(0.35 + 0.65 * Math.min(1, minutes / 30))}"`,
        );
    }
    const hours = [0, 3, 6, 9, 12, 15, 18, 21]
      .map((h) => {
        const a = (h / 24 - 0.25) * 2 * Math.PI;
        return text(cx + 142 * Math.cos(a), cy + 142 * Math.sin(a) + 8, h, 22, soft, middle);
      })
      .join('');
    const a = ((date.getHours() + date.getMinutes() / 60) / 24 - 0.25) * 2 * Math.PI;
    const hand = past
      ? ''
      : `<path d="M${r1(cx + 160 * Math.cos(a))} ${r1(cy + 160 * Math.sin(a))}L${r1(cx + 232 * Math.cos(a))} ${r1(cy + 232 * Math.sin(a))}" stroke="${g.hand}" stroke-width="5" stroke-linecap="round"/>`;
    return `${open}${ring}${cheap}${hours}${hand}${text(cx, cy + 6, amount(shown), 58, strong, bold)}${text(cx, cy + 40, past ? 'kWh' : 'kWh aujourd’hui', 20, soft, middle)}${text(cx, cy + 78, cost(shown.cost), 30, strong, bold)}${
      past && shown.kwh > 0 && !dial.some((m) => m >= 1)
        ? text(cx, 526, 'Heures de chauffe non gardées', 20, soft, middle)
        : dial.some((m, i) => i > current && m >= 1)
          ? text(cx, 526, 'Trait fin après l’aiguille : hier', 20, soft, middle)
          : ''
    }${facts([
      [
        past ? `Chauffe, ${dayName(day).toLowerCase()}` : 'Chauffe aujourd’hui',
        shown.reading ? '…' : lasting(shown.hours),
      ],
      ['Heures creuses', `${amount({ ...shown, kwh: shown.hc })} kWh`, g.hc, cost(shown.costHc)],
      ['Heures pleines', `${amount({ ...shown, kwh: shown.hp })} kWh`, g.hp, cost(shown.costHp)],
    ])}</svg>`;
  }

  if (kind === 'jours') {
    const list = use.days.slice(-count);
    const total = count > 7 ? use.month : use.week;
    const top = Math.max(1, ...list.map((d) => d.kwh));
    const step = (W - 72) / count;
    const [base, tall] = [474, count > 7 ? 250 : 226];
    const bars = list
      .map((d, i) => {
        const date = new Date(`${d.day}T12:00`);
        const x = 36 + i * step;
        const wide = step * 0.74;
        const low = (d.hc / top) * tall;
        const high = (d.hp / top) * tall;
        const bar = (y, height, color) =>
          `<rect x="${r1(x + step * 0.13)}" y="${r1(y)}" width="${r1(wide)}" height="${r1(height)}" fill="${color}"/>`;
        const at = x + step / 2;
        const label =
          count <= 7
            ? `${'DLMMJVS'[date.getDay()]} ${date.getDate()}`
            : (count - 1 - i) % 7 === 0
              ? `${date.getDate()}/${date.getMonth() + 1}`
              : '';
        return `${bar(base - tall, tall, `${g.track}" opacity="0.45`)}${bar(base - low, low, g.hc)}${bar(base - low - high, high, g.hp)}${count <= 7 && d.kwh > 0 ? text(at, base - low - high - 12, kwh(d.kwh), 32, plain, middle) : ''}${label ? text(Math.min(at, W - 48), 516, label, 30, i === count - 1 ? strong : soft, middle) : ''}`;
      })
      .join('');
    const half = (x, color, label, energy, price) =>
      `<rect x="${x}" y="100" width="12" height="66" rx="6" fill="${color}"/>${text(x + 28, 124, label, 28, plain)}${text(x + 28, 164, [`${total.reading ? '…' : kwh(energy)} kWh`, cost(price)].filter(Boolean).join(' · '), 34, strong, { weight: 700 })}`;
    return `${open}${text(36, 60, `${count} derniers jours`, 34, plain)}${text(W - 36, 62, [`${amount(total)} kWh`, cost(total.cost)].filter(Boolean).join(' · '), 46, strong, { anchor: 'end', weight: 700 })}${half(36, g.hc, 'Heures creuses', total.hc, total.costHc)}${half(W / 2 + 10, g.hp, 'Heures pleines', total.hp, total.costHp)}${bars}</svg>`;
  }

  if (kind === 'anneau') {
    const { hc, hp, kwh: all, cost: paid, costHc, costHp } = use.week;
    const share = all > 0 ? hc / all : 0;
    return `${open}${arc(cx, cy, 180, 0, 1, g.track, 62)}${arc(cx, cy, 180, 0, share, g.hc, 62)}${arc(cx, cy, 180, share, all > 0 ? 1 : 0, g.hp, 62)}${text(cx, cy + 6, amount(use.week), 64, strong, bold)}${text(cx, cy + 42, 'kWh sur 7 jours', 22, soft, middle)}${text(cx, cy + 82, cost(paid), 32, strong, bold)}${facts(
      [
        [`Heures creuses, ${percent(hc, all)} %`, `${kwh(hc)} kWh`, g.hc, cost(costHc)],
        [`Heures pleines, ${percent(hp, all)} %`, `${kwh(hp)} kWh`, g.hp, cost(costHp)],
        ['Sur 30 jours', `${amount(use.month)} kWh`, null, cost(use.month.cost)],
      ],
    )}</svg>`;
  }

  if (kind === 'anneaux') {
    const before = use.days.slice(-8, -1).filter((d) => d.kwh > 0);
    const mean = before.length ? before.reduce((s, d) => s + d.kwh, 0) / before.length : 0;
    const compared = percent(use.today.kwh, mean);
    const rings = [
      [204, mean ? use.today.kwh / mean : 0, g.hp],
      [150, use.today.hours / 24, g.hand],
      [96, use.today.kwh > 0 ? use.today.hc / use.today.kwh : 0, g.hc],
    ]
      .map(
        ([r, f, color]) =>
          arc(cx, cy, r, 0, 1, g.track, 40) +
          arc(cx, cy, r, 0, Math.min(1, f), color, 40, 'stroke-linecap="round"'),
      )
      .join('');
    return `${open}${rings}${facts([
      [
        mean ? `${compared} % d’un jour moyen` : 'Consommé aujourd’hui',
        `${amount(use.today)} kWh`,
        g.hp,
        cost(use.today.cost),
      ],
      ['Temps de chauffe', use.today.reading ? '…' : lasting(use.today.hours), g.hand],
      ['En heures creuses', `${percent(use.today.hc, use.today.kwh)} %`, g.hc],
    ])}</svg>`;
  }

  const days = use.days.slice(-14);
  const top = Math.max(1, ...days.map((d) => d.kwh));
  const step = (W - 100) / days.length;
  const tall = 320;
  const bars = days
    .map((d, i) => {
      const x = 50 + i * step + step * 0.16;
      const width = step * 0.68;
      const [low, high] = [(d.hc / top) * tall, (d.hp / top) * tall];
      const date = new Date(`${d.day}T12:00`);
      return `<rect x="${r1(x)}" y="${440 - tall}" width="${r1(width)}" height="${tall}" rx="6" fill="${g.track}" opacity="0.45"/><rect x="${r1(x)}" y="${r1(440 - low)}" width="${r1(width)}" height="${r1(low)}" fill="${g.hc}"/><rect x="${r1(x)}" y="${r1(440 - low - high)}" width="${r1(width)}" height="${r1(high)}" fill="${g.hp}"/>${d.kwh > 0 ? text(x + width / 2, 440 - low - high - 9, kwh(d.kwh), 19, plain, middle) : ''}${text(x + width / 2, 470, 'DLMMJVS'[date.getDay()], 22, i === days.length - 1 ? strong : soft, middle)}${text(x + width / 2, 496, date.getDate(), 18, soft, middle)}`;
    })
    .join('');
  return `${open}<rect x="50" y="34" width="22" height="22" rx="5" fill="${g.hc}"/>${text(82, 53, 'Heures creuses', 24, plain)}<rect x="300" y="34" width="22" height="22" rx="5" fill="${g.hp}"/>${text(332, 53, 'Heures pleines', 24, plain)}${text(W - 50, 53, [`${kwh(days.reduce((s, d) => s + d.kwh, 0))} kWh`, cost(costOf(days))].filter(Boolean).join(' · '), 32, strong, { anchor: 'end', weight: 700 })}${bars}</svg>`;
}

/**
 * Dernières 24 h d'un chauffage : quand il chauffe (colonnes), température, consigne et fenêtre.
 * Sans température (chauffe-eau), les colonnes et les heures creuses suffisent.
 */
export function drawState({
  name,
  points = [],
  marks = [],
  spans,
  ranges,
  now,
  look: lookName,
  cool = false,
}) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const tone = cool ? COOL : g.hp;
  const text = (x, y, value, size, color, anchor = 'start') =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const start = now - 24 * 3600e3;
  const water = !points.length && !marks.length;
  const [left, right, high, low] = [water ? 40 : 84, W - 36, 84, 392];
  const X = (t) => left + ((Math.max(start, t) - start) / (now - start)) * (right - left);
  const block = (from, to, y, height, color, extra = '') =>
    to <= start
      ? ''
      : `<rect x="${r1(X(from))}" y="${y}" width="${r1(Math.max(3, X(to) - X(from)))}" height="${height}" fill="${color}" ${extra}/>`;

  const steps = marks.map((m, i) => ({
    from: m[0],
    to: marks[i + 1]?.[0] ?? now,
    t: m[1],
    open: m[2],
  }));
  const temps = points.filter(([t]) => t >= start);
  const values = [...temps.map(([, v]) => v), ...steps.map((s) => s.t).filter((t) => t !== null)];
  const min = values.length ? Math.floor(Math.min(...values) - 0.5) : 15;
  const max = values.length ? Math.max(min + 3, Math.ceil(Math.max(...values) + 0.5)) : 21;
  const Y = (v) => low - ((v - min) / (max - min)) * (low - high);

  let out = '';
  for (const [from, to] of spans) {
    out += block(from, to, high, low - high, tone, `opacity="${water ? 1 : 0.3}"`);
    if (!water) out += block(from, to, low + 8, 26, tone);
  }
  out = `<rect x="${left}" y="${water ? high : low + 8}" width="${right - left}" height="${water ? low - high : 26}" fill="${g.track}" opacity="0.6"/>${out}`;
  if (!water) {
    const every = Math.ceil((max - min) / 5);
    for (let v = min; v <= max; v += every)
      out += `<path d="M${left} ${r1(Y(v))}H${right}" stroke="${g.track}" stroke-width="1.5"/>${text(left - 12, Y(v) + 8, `${v}°`, 24, soft, 'end')}`;
  } else
    for (let t = start; t < now; t += 15 * 60e3)
      if (inRanges(ranges, t + 1)) out += block(t, Math.min(now, t + 16 * 60e3), low + 8, 12, g.hc);
  // Heures rondes, toutes les 4 heures.
  const first = new Date(start);
  first.setHours(Math.ceil((first.getHours() + 1) / 4) * 4, 0, 0, 0);
  for (let t = first.getTime(); t < now - 40 * 60e3; t += 4 * 3600e3)
    out += text(Math.max(left + 24, X(t)), 466, `${new Date(t).getHours()} h`, 24, soft, 'middle');
  const veil = steps
    .filter((s) => s.open)
    .map((s) => block(s.from, s.to, high - 10, 10, g.hc))
    .join('');
  let last = 0;
  const dash = steps
    .filter((s) => s.t !== null && s.to > start)
    .map((s) => {
      const word = last === s.from ? 'L' : 'M';
      last = s.to;
      return `${word}${r1(X(s.from))} ${r1(Y(s.t))}H${r1(X(s.to))}`;
    })
    .join('');
  let before = 0;
  const line = temps
    .map(([t, v]) => {
      const word = t - before > 45 * 60e3 ? 'M' : 'L';
      before = t;
      return `${word}${r1(X(t))} ${r1(Y(v))}`;
    })
    .join('');
  if (dash)
    out += `<path d="${dash}" fill="none" stroke="${g.hc}" stroke-width="4" stroke-dasharray="12 8"/>`;
  if (line)
    out += `<path d="${line}" fill="none" stroke="${strong}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`;

  const total = spans.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(start, a)), 0) / 3600e3;
  const legend = [
    [
      `<rect y="-18" width="22" height="22" rx="4" fill="${tone}"/>`,
      `${cool ? 'Clim' : 'Chauffe'} : ${lasting(total)}`,
    ],
    ...(water
      ? [[`<rect y="-13" width="22" height="12" fill="${g.hc}"/>`, 'Heures creuses']]
      : [
          [`<path d="M0-7h26" stroke="${strong}" stroke-width="5"/>`, 'Température'],
          [
            `<path d="M0-7h28" stroke="${g.hc}" stroke-width="4" stroke-dasharray="12 4"/>`,
            'Consigne',
          ],
          ...(veil
            ? [[`<rect y="-12" width="22" height="10" fill="${g.hc}"/>`, 'Fenêtre ouverte']]
            : []),
        ]),
  ];
  let x = left;
  const top = legend
    .map(([mark, label]) => {
      const at = x;
      x += 36 + label.length * 12.4 + 18;
      return `<g transform="translate(${r1(at)} 48)">${mark}</g>${text(at + 36, 48, label, 22, plain)}`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Chauffe des dernières 24 h : ${esc(name)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>${top}${out}${veil}${text(right, 510, 'maintenant', 22, soft, 'end')}${text(left, 510, 'il y a 24 h', 22, soft)}</svg>`;
}

/** Les graphiques de la carte « État du chauffage » : des heures de chauffe, pas des kWh. */
export const STATE_GRAPHS = {
  cadran: 'Heures de chauffe sur 24 h',
  anneau: 'Temps de chauffe en heures creuses et pleines',
  anneaux: 'Temps de chauffe du jour',
  barres: 'Heures de chauffe sur 14 jours',
};
const PART = 5 * 60e3;
export function drawStateGraph(kind, { name, use, ranges, now, look: lookName }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, anchor = 'start', weight = 400) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(STATE_GRAPHS[kind])} : ${esc(name)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>`;
  const [cx, cy, R] = [270, 262, 186];
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const start = now - 24 * 3600e3;
  // Périodes de chauffe des dernières 24 h, coupées aux changements de tarif et à minuit.
  const parts = [];
  for (const [from, to] of use.spans)
    for (let t = Math.max(from, start); t < to;) {
      const end = Math.min(to, (Math.floor(t / PART) + 1) * PART);
      const [off, today] = [inRanges(ranges, t), t >= midnight];
      const last = parts.at(-1);
      if (last?.to === t && last.off === off && last.today === today) last.to = end;
      else parts.push({ from: t, to: end, off, today });
      t = end;
    }
  const hours = (test) => parts.filter(test).reduce((s, p) => s + p.to - p.from, 0) / 3600e3;
  const [day, all, cheap] = [use.today.hours, hours(() => true), hours((p) => p.off)];
  const facts = (list) =>
    list
      .map(([label, value, color], i) => {
        const y = 118 + i * 140;
        return `${color ? `<rect x="560" y="${y - 28}" width="10" height="82" rx="5" fill="${color}"/>` : ''}${text(590, y, label, 28, plain)}${text(590, y + 50, value, 46, strong, 'start', 700)}`;
      })
      .join('');
  const middle = (value, label) =>
    text(cx, cy + 8, value, 46, strong, 'middle', 700) +
    text(cx, cy + 42, label, 20, soft, 'middle');
  const split = [
    ['En heures creuses', lasting(cheap), g.hc],
    ['En heures pleines', lasting(all - cheap), g.hp],
  ];

  if (kind === 'cadran') {
    const turn = (t) => {
      const date = new Date(t);
      return (date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600) / 24;
    };
    let out = arc(cx, cy, R, 0, 1, g.track, 46);
    for (let i = 0; i < 48; i += 1)
      if (inRanges(ranges, new Date(now).setHours(Math.floor(i / 2), (i % 2) * 30 + 15, 0, 0)))
        out += arc(cx, cy, R + 38, i / 48 - 0.0005, (i + 1) / 48 + 0.0005, g.hc, 9);
    for (const p of parts) {
      const from = turn(p.from);
      const size = Math.max(0.002, (p.to - p.from) / (24 * 3600e3));
      out += arc(cx, cy, R, from, from + size, p.off ? g.hc : g.hp, p.today ? 46 : 16);
    }
    for (const h of [0, 3, 6, 9, 12, 15, 18, 21]) {
      const a = (h / 24 - 0.25) * 2 * Math.PI;
      out += text(cx + 142 * Math.cos(a), cy + 142 * Math.sin(a) + 8, h, 22, soft, 'middle');
    }
    const a = (turn(now) - 0.25) * 2 * Math.PI;
    out += `<path d="M${r1(cx + 160 * Math.cos(a))} ${r1(cy + 160 * Math.sin(a))}L${r1(cx + 232 * Math.cos(a))} ${r1(cy + 232 * Math.sin(a))}" stroke="${g.hand}" stroke-width="5" stroke-linecap="round"/>`;
    if (parts.some((p) => !p.today))
      out += text(cx, 526, 'Trait fin après l’aiguille : hier', 20, soft, 'middle');
    return `${open}${out}${middle(lasting(day), 'de chauffe')}${text(cx, cy + 66, 'aujourd’hui', 20, soft, 'middle')}${facts([['Chauffe sur 24 h', lasting(all)], ...split])}</svg>`;
  }

  if (kind === 'anneau') {
    const share = all > 0 ? cheap / all : 0;
    return `${open}${arc(cx, cy, 180, 0, 1, g.track, 62)}${arc(cx, cy, 180, 0, share, g.hc, 62)}${arc(cx, cy, 180, share, all > 0 ? 1 : 0, g.hp, 62)}${middle(lasting(all), 'de chauffe sur 24 h')}${facts([...split, ['Aujourd’hui', lasting(day)]])}</svg>`;
  }

  if (kind === 'anneaux') {
    const before = use.days.slice(-8, -1).filter((d) => d.hours > 0);
    const mean = before.reduce((s, d) => s + d.hours, 0) / (before.length || 1);
    const rings = [
      [204, mean ? day / mean : 0, g.hp],
      [150, all / 24, g.hand],
      [96, all > 0 ? cheap / all : 0, g.hc],
    ]
      .map(
        ([r, f, color]) =>
          arc(cx, cy, r, 0, 1, g.track, 40) +
          arc(cx, cy, r, 0, Math.min(1, f), color, 40, 'stroke-linecap="round"'),
      )
      .join('');
    return `${open}${rings}${facts([
      [
        mean ? `${percent(day, mean)} % d’un jour moyen` : 'Chauffe aujourd’hui',
        lasting(day),
        g.hp,
      ],
      ['Allumé, sur 24 h', `${percent(all, 24)} %`, g.hand],
      ['En heures creuses', `${percent(cheap, all)} %`, g.hc],
    ])}</svg>`;
  }

  const days = use.days.slice(-14);
  const top = Math.max(1, ...days.map((d) => d.hours));
  const step = (W - 100) / days.length;
  const bars = days
    .map((d, i) => {
      const [x, width, tall] = [50 + i * step + step * 0.16, step * 0.68, (d.hours / top) * 320];
      const date = new Date(`${d.day}T12:00`);
      return `<rect x="${r1(x)}" y="120" width="${r1(width)}" height="320" rx="6" fill="${g.track}" opacity="0.45"/><rect x="${r1(x)}" y="${r1(440 - tall)}" width="${r1(width)}" height="${r1(tall)}" fill="${g.hp}"/>${d.hours > 0 ? text(x + width / 2, 431 - tall, kwh(d.hours), 19, plain, 'middle') : ''}${text(x + width / 2, 470, 'DLMMJVS'[date.getDay()], 22, i === days.length - 1 ? strong : soft, 'middle')}${text(x + width / 2, 496, date.getDate(), 18, soft, 'middle')}`;
    })
    .join('');
  return `${open}${text(50, 53, 'Heures de chauffe par jour', 26, plain)}${text(W - 50, 53, lasting(days.reduce((s, d) => s + d.hours, 0)), 32, strong, 'end', 700)}${bars}</svg>`;
}

/** Les mêmes graphiques pour toute la maison, avec une couleur par pièce. */
export const HOUSE_GRAPHS = {
  total: 'Consommation totale de la maison',
  direct: 'Consommation en ce moment, par pièce',
  cadran: 'Cadran 24 h par pièce',
  anneau: 'Part de chaque pièce sur 7 jours',
  anneaux: 'Chaque pièce face à son jour moyen',
  barres: 'Barres par pièce sur 14 jours',
  courbe: 'Températures des pièces',
  jours: 'Bilan des 30 derniers jours',
  mois: 'Bilan de ce mois-ci',
  dernier: 'Bilan du mois dernier',
};
const SLOTS = 8;
/** Place de chaque bilan dans `state.months`. */
export const REPORTS = { mois: 0, dernier: 1, jours: 2 };

/** Somme des coûts, ou null s'il en manque un pour une vraie consommation. */
export const costOf = (list) => {
  const real = list.filter((u) => u.kwh >= 0.001);
  return real.length && real.every((u) => u.cost != null)
    ? real.reduce((total, u) => total + u.cost, 0)
    : null;
};
const plus = (a, b) => ({
  ...(a.about || b.about ? { about: true } : {}),
  cost: costOf([a, b]),
  hc: a.hc + b.hc,
  hp: a.hp + b.hp,
  kwh: a.kwh + b.kwh,
  hours: Math.max(a.hours, b.hours),
});
/** Au-delà de huit couleurs, on ne les distingue plus : les dernières pièces sont réunies. */
function gather(all) {
  const other = all.filter((r) => r.other);
  const rows = all.filter((r) => !r.other);
  if (rows.length <= SLOTS) return all;
  const rest = rows.slice(SLOTS - 1).map((r) => r.use);
  return [
    ...rows.slice(0, SLOTS - 1),
    {
      name: `${rest.length} autres${rows.some((r) => r.plug) ? '' : ' pièces'}`,
      grey: true,
      use: rest.reduce((a, b) => ({
        today: plus(a.today, b.today),
        week: plus(a.week, b.week),
        month: plus(a.month, b.month),
        days: a.days.map((d, i) => ({ day: d.day, ...plus(d, b.days[i]) })),
        dial: a.dial.map((m, i) => Math.max(m, b.dial[i])),
      })),
    },
    ...other,
  ];
}

/** « vers 19h30 », ou « hier vers 19h30 ». */
const strongest = (watts, now) => {
  const i = watts.indexOf(Math.max(...watts));
  const date = new Date(now);
  const before = i > date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
  return `${before ? 'hier ' : ''}vers ${Math.floor(i / 2)}h${i % 2 ? '30' : '00'}`;
};

/**
 * `rows` : [{ name, use }], le chauffe-eau d'abord puis les pièces, toujours dans le même ordre pour
 * que chacune garde sa couleur. `temps` : [{ name, points }] pour la courbe.
 */
export function drawHouseGraph(kind, { rows: all, temps = [], ranges, now, look: lookName, sign }) {
  const cost = (value) => money(value, sign);
  const costs = (get) => cost(costOf(rows.map((r) => get(r.use))));
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const rows = (kind === 'courbe' ? temps.slice(0, SLOTS) : gather(all)).map((r) => ({
    ...r,
    color: r.grey ? '#8f9a9d' : g.rooms[r.slot % SLOTS],
  }));
  const text = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const middle = { anchor: 'middle' };
  const bold = { anchor: 'middle', weight: 700 };
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(HOUSE_GRAPHS[kind])}"><rect width="${W}" height="${H}" fill="${g.panel}"/>`;
  const [cx, cy] = [270, 270];
  const busy = kind === 'cadran' ? (rows.find((r) => r.other)?.use.watts ?? []) : [];
  const peak = Math.max(0, ...busy);
  /** Colonne de droite : la couleur, le nom entier ou presque, et le chiffre. */
  const legend = (title, value, from = 560, price = () => '') => {
    // Deux lignes en bas au lieu d'une : la liste remonte un peu.
    const [tall, center] = peak ? [396, 274] : [424, 288];
    const step = Math.min(58, tall / rows.length);
    const size = Math.min(25, step * 0.5);
    const top = center - (step * rows.length) / 2;
    const room = Math.floor((W - 40 - from - 34 - 14) / (size * 0.58));
    return `${text(from, Math.max(34, top - 16), title, 20, soft)}${rows
      .map((r, i) => {
        const y = top + step * i + step / 2;
        const said = value(r);
        // Nom entier, sur deux lignes si la place manque.
        const lines = wrap(r.name, room - said.length - 1);
        const small = lines.length > 1 ? size * 0.82 : size;
        const label = lines
          .map((line, n) =>
            text(
              from + 34,
              y + 7 + (n - (lines.length - 1) / 2) * small * 1.02,
              line,
              r1(small),
              plain,
            ),
          )
          .join('');
        return `<rect x="${from}" y="${r1(y - 11)}" width="20" height="20" rx="5" fill="${r.color}"/>${label}${text(W - 40, price(r) ? y - 3 : y + 7, said, size, strong, { anchor: 'end', weight: 700 })}${text(W - 40, y - 3 + size * 0.96, price(r), r1(size * 0.92), plain, { anchor: 'end' })}`;
      })
      .join('')}`;
  };
  const full = rows.some((r) => r.other); // toute la maison, ou seulement les appareils suivis
  const watched = all.some((r) => r.plug);
  const sum = (get) => rows.reduce((total, r) => total + get(r.use), 0);
  const rough = (get) => !full && all.some((r) => get(r.use).about && get(r.use).kwh >= 0.05);
  const total = (get) =>
    all.some((r) => get(r.use).reading)
      ? '…'
      : `${rough(get) ? '≈ ' : ''}${kwh(sum((u) => get(u).kwh))}`;

  if (kind === 'cadran') {
    // « Autre consommation » : plus foncé quand elle est plus forte. Rien tant qu'aucune demi-heure n'est comptée.
    const own = rows.filter((r) => !r.other || peak);
    const pitch = Math.min(26, 118 / own.length);
    const wide = pitch - 3;
    let rings = '';
    own.forEach((r, n) => {
      const radius = 204 - n * pitch - wide / 2;
      rings += arc(cx, cy, radius, 0, 1, g.track, r1(wide));
      if (r.other)
        r.use.watts.forEach((w, i) => {
          if (w >= 5)
            rings += arc(
              cx,
              cy,
              radius,
              i / 48 - 0.0003,
              (i + 1) / 48 + 0.0003,
              plain,
              r1(wide),
              `opacity="${(0.08 + 0.92 * (w / peak) ** 1.2).toFixed(2)}"`,
            );
        });
      r.use.dial.forEach((minutes, i) => {
        if (minutes >= 1)
          rings += arc(
            cx,
            cy,
            radius,
            i / 48 - 0.0003,
            (i + 1) / 48 + 0.0003,
            r.color,
            r1(wide),
            `opacity="${r1(0.4 + 0.6 * Math.min(1, minutes / 30))}"`,
          );
      });
    });
    let cheap = '';
    for (let i = 0; i < 48; i += 1)
      if (inRanges(ranges, new Date(now).setHours(Math.floor(i / 2), (i % 2) * 30 + 15, 0, 0)))
        cheap += arc(cx, cy, 214, i / 48 - 0.0005, (i + 1) / 48 + 0.0005, plain, 5);
    const at = (h, radius) => {
      const a = (h / 24 - 0.25) * 2 * Math.PI;
      return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
    };
    const hours = [0, 3, 6, 9, 12, 15, 18, 21]
      .map((h) => {
        const [x, y] = at(h, 240);
        return text(x, y + 8, h, 22, soft, middle);
      })
      .join('');
    const date = new Date(now);
    const time = date.getHours() + date.getMinutes() / 60;
    const [a, b] = [at(time, 78), at(time, 222)];
    const hand = `<path d="M${a.map(r1).join(' ')}L${b.map(r1).join(' ')}" stroke="${g.panel}" stroke-width="8"/><path d="M${a.map(r1).join(' ')}L${b.map(r1).join(' ')}" stroke="${g.hand}" stroke-width="4" stroke-linecap="round"/>`;
    return `${open}${rings}${cheap}${hours}${hand}${
      full
        ? text(
            cx,
            cy + 2,
            total((u) => u.today),
            42,
            strong,
            bold,
          ) + text(cx, cy + 25, 'kWh du jour', 18, soft, middle)
        : text(cx, cy - 2, `${total((u) => u.today)} kWh`, 34, strong, bold) +
          text(cx, cy + 24, watched ? 'appareils suivis' : 'chauffage et eau', 17, soft, middle)
    }${text(
      cx,
      cy + 54,
      costs((u) => u.today),
      24,
      strong,
      bold,
    )}${peak ? text(W - 20, 498, `Autre consommation : au plus fort ${strongest(busy, now)}`, 18, plain, { anchor: 'end' }) : ''}${text(W - 20, 526, 'Trait fin : heures creuses. Après l’aiguille : hier', 18, soft, { anchor: 'end' })}${legend(
      'Aujourd’hui, en kWh',
      (r) => amount(r.use.today),
      560,
      (r) => cost(r.use.today.cost),
    )}</svg>`;
  }

  if (kind === 'anneau') {
    const total = sum((u) => u.week.kwh);
    let from = 0;
    const parts = rows
      .map((r) => {
        const share = total > 0 ? r.use.week.kwh / total : 0;
        const gap = share > 0.012 ? 0.0025 : 0;
        const svg = arc(cx, cy, 180, from + gap, from + share - gap, r.color, 62);
        from += share;
        return svg;
      })
      .join('');
    return `${open}${total > 0 ? '' : arc(cx, cy, 180, 0, 1, g.track, 62)}${parts}${text(cx, cy + 6, all.some((r) => r.use.week.reading) ? '…' : `${rough((u) => u.week) ? '≈ ' : ''}${kwh(total)}`, 64, strong, bold)}${text(cx, cy + 42, 'kWh sur 7 jours', 22, soft, middle)}${text(
      cx,
      cy + 82,
      costs((u) => u.week),
      32,
      strong,
      bold,
    )}${legend(
      full ? 'Part de chacun' : watched ? 'Appareils suivis' : 'Chauffage et eau, par pièce',
      (r) => `${percent(r.use.week.kwh, total)} %`,
      560,
      (r) => cost(r.use.week.cost),
    )}</svg>`;
  }

  if (kind === 'anneaux') {
    const mean = (use) => {
      const before = use.days.slice(-8, -1).filter((d) => d.kwh > 0);
      return before.length ? before.reduce((s, d) => s + d.kwh, 0) / before.length : 0;
    };
    const pitch = Math.min(40, 170 / rows.length);
    const rings = rows
      .map((r, n) => {
        const usual = mean(r.use);
        const radius = 236 - n * pitch - pitch / 2;
        const share = usual ? Math.min(1, r.use.today.kwh / usual) : 0;
        return (
          arc(cx, cy, r1(radius), 0, 1, g.track, r1(pitch - 4)) +
          arc(cx, cy, r1(radius), 0, share, r.color, r1(pitch - 4))
        );
      })
      .join('');
    return `${open}${rings}${legend(
      'Aujourd’hui, face à un jour moyen',
      (r) => {
        const usual = mean(r.use);
        return usual ? `${percent(r.use.today.kwh, usual)} %` : '–';
      },
      560,
      (r) => cost(r.use.today.cost),
    )}</svg>`;
  }

  const [left, right, low, high] = [60, 590, 470, 60];
  if (kind === 'courbe') {
    const start = now - 24 * 3600e3;
    const lines = rows.map((r) => ({ ...r, points: r.points.filter(([t]) => t >= start) }));
    const values = lines.flatMap((r) => r.points.map((p) => p[1]));
    const [min, max] = values.length
      ? [
          Math.floor(Math.min(...values)),
          Math.max(Math.floor(Math.min(...values)) + 2, Math.ceil(Math.max(...values))),
        ]
      : [15, 21];
    const X = (t) => left + ((t - start) / (now - start)) * (right - left);
    const Y = (v) => low - ((v - min) / (max - min)) * (low - high);
    const every = Math.ceil((max - min) / 6);
    let grid = '';
    for (let v = min; v <= max; v += every)
      grid += `<path d="M${left} ${r1(Y(v))}H${right}" stroke="${g.track}" stroke-width="1.5"/>${text(left - 10, Y(v) + 7, `${v}°`, 20, soft, { anchor: 'end' })}`;
    for (let h = 24; h >= 0; h -= 6) {
      const t = now - h * 3600e3;
      grid += text(X(t), low + 32, `${new Date(t).getHours()} h`, 20, soft, middle);
    }
    const curves = lines
      .map((r) => {
        let last = 0;
        // Un trou de plus de 45 min reste un trou.
        const d = r.points
          .map(([t, v]) => {
            const word = t - last > 45 * 60e3 ? 'M' : 'L';
            last = t;
            return `${word}${r1(X(t))} ${r1(Y(v))}`;
          })
          .join('');
        return d
          ? `<path d="${d}" fill="none" stroke="${r.color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`
          : '';
      })
      .join('');
    return `${open}${grid}${curves}${legend(temps.length > SLOTS ? `Températures, ${SLOTS} pièces sur ${temps.length}` : 'Températures sur 24 h', (r) => (r.points.length ? `${r.points.at(-1)[1].toFixed(1).replace('.', ',')}°` : '?'), 630)}</svg>`;
  }

  const count = 14;
  const days = Array.from({ length: count }, (_, i) => {
    const parts = rows.map((r) => ({ color: r.color, ...r.use.days.at(i - count) }));
    return { day: parts[0].day, parts, total: parts.reduce((s, p) => s + p.kwh, 0) };
  });
  const top = Math.max(1, ...days.map((d) => d.total));
  const step = (right - 40) / count;
  const bars = days
    .map((d, i) => {
      const x = 40 + i * step + step * 0.14;
      const width = step * 0.72;
      let y = 440;
      const parts = d.parts
        .map((p) => {
          const size = (p.kwh / top) * 340;
          y -= size;
          return size < 0.5
            ? ''
            : `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(width)}" height="${r1(size > 4 ? size - 2 : size)}" fill="${p.color}"/>`;
        })
        .join('');
      const date = new Date(`${d.day}T12:00`);
      return `${parts}${d.total > 0 ? text(x + width / 2, y - 8, kwh(d.total), 17, plain, middle) : ''}${text(x + width / 2, 468, 'DLMMJVS'[date.getDay()], 20, i === count - 1 ? strong : soft, middle)}${text(x + width / 2, 492, date.getDate(), 17, soft, middle)}`;
    })
    .join('');
  return `${open}${bars}${legend(
    full ? 'kWh sur 14 jours' : `${watched ? 'Appareils suivis' : 'Chauffage et eau'}, 14 jours`,
    (r) => kwh(r.use.days.slice(-count).reduce((s, d) => s + d.kwh, 0)),
    630,
    (r) => cost(costOf(r.use.days.slice(-count))),
  )}</svg>`;
}

/**
 * Tout ce que voit le compteur général : aujourd'hui, hier et 7 derniers jours, heures creuses et pleines
 * à part. `use` : bilan de useOf.
 */
export function drawTotal({ use, look: lookName, sign }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, more = '') =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" fill="${color}" ${more}>${esc(value)}</text>`;
  const bold = 'font-weight="700"';
  const end = 'text-anchor="end"';
  const block = ([title, part], i) => {
    const y = 62 + i * 160;
    const line = (n, label, value, cost, color) =>
      `<rect x="392" y="${y + 44 + n * 48}" width="10" height="32" rx="5" fill="${color}"/>${text(414, y + 70 + n * 48, label, 28, plain)}${text(790, y + 70 + n * 48, `${kwh(value)} kWh`, 30, strong, `${bold} ${end}`)}${text(W - 30, y + 70 + n * 48, money(cost, sign), 30, plain, end)}`;
    const share = part.kwh > 0 ? part.hc / part.kwh : 0;
    const wide = W - 30 - 392;
    const bar =
      part.kwh > 0
        ? `<rect x="392" y="${y + 20}" width="${wide}" height="12" rx="6" fill="${g.hp}"/>${share > 0 ? `<rect x="392" y="${y + 20}" width="${r1(Math.max(12, share * wide))}" height="12" rx="6" fill="${g.hc}"/>` : ''}`
        : `<rect x="392" y="${y + 20}" width="${wide}" height="12" rx="6" fill="${g.track}"/>`;
    return `<path d="M30 ${y}H${W - 30}" stroke="${g.track}" stroke-width="2"/>${text(30, y + 34, title, 28, soft)}${text(30, y + 88, `${amount(part)} kWh`, 50, strong, bold)}${text(30, y + 130, money(part.cost, sign), 36, plain, bold)}${bar}${line(0, 'Heures creuses', part.hc, part.costHc, g.hc)}${line(1, 'Heures pleines', part.hp, part.costHp, g.hp)}`;
  };
  const list = [
    ['Aujourd’hui', use.today],
    ['Hier', use.days.at(-2)],
    ['7 derniers jours', use.week],
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(HOUSE_GRAPHS.total)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>${text(30, 44, 'Toute la maison', 32, strong, bold)}${list.map(block).join('')}</svg>`;
}

const MONTHS =
  'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' ');
/** « Janvier 2027 » */
export const monthName = (month) => {
  const name = spoken(month);
  return `${name[0].toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
};
const spoken = (month) => MONTHS[Number(month.slice(5)) - 1];
const of = (word) => (/^[ao]/.test(word) ? `d’${word}` : `de ${word}`);
const MOST = 9; // lignes du bilan

/** Les pièces du bilan, avec leur nom et leur couleur, les plus gourmandes d'abord. */
export function monthRows(state, kind, report = state.months?.[REPORTS[kind]]) {
  if (!report?.total) return null;
  const { rows } = houseRows(state);
  const named = report.rows
    .map((r) => {
      if (r.id === 'other') return { ...r, name: 'Autre consommation', grey: true };
      const row = rows.find((x) => x.id === r.id);
      return row && { ...r, name: row.name, slot: row.slot };
    })
    .filter((r) => r && (r.kwh >= 0.05 || r.expected >= 0.05))
    .sort((a, b) => b.kwh - a.kwh);
  const rest = named.length > MOST ? named.splice(MOST - 1) : [];
  const sum = (f) => (rest.some((r) => r[f] === null) ? null : rest.reduce((s, r) => s + r[f], 0));
  if (rest.length)
    named.push({
      name: `${rest.length} autres`,
      grey: true,
      kwh: sum('kwh'),
      cost: sum('cost'),
      expected: sum('expected'),
    });
  return { ...report, rows: named };
}

/** Ce que le bilan ne peut pas dire, et pourquoi. */
function monthNote({ note, before, days, cold, gap, sliding }) {
  const old = sliding ? 'les 30 jours d’avant' : spoken(before);
  const than = sliding ? 'que les 30 jours d’avant' : `qu’en ${old}`;
  const lines = {
    premier: sliding
      ? 'Rien à comparer pour l’instant : aucune mesure avant ces 30 jours.'
      : `Aucune mesure ${of(old)} : rien à comparer pour l’instant.`,
    tot: 'Comparaison à partir de 3 jours de mesures.',
    court: `Seulement ${Math.floor(days?.before ?? 0)} jours mesurés ${sliding ? 'avant' : `en ${old}`} : pas de comparaison.`,
    meteo: `Météo incomplète depuis ${old} : chauffages pas comparés.`,
    doux: 'Il a fait trop doux dehors : chauffages pas comparés.',
  };
  const felt = Math.abs(cold ?? 0) < 0.5;
  const same =
    cold === null
      ? ''
      : felt
        ? `Il a fait aussi froid ${than}.`
        : `Il a fait ${Math.abs(cold).toFixed(1).replace('.', ',')} °C ${cold > 0 ? 'plus froid' : 'plus doux'} ${than} : c’est déjà pris en compte.`;
  const hole = gap >= 1 ? ` ${Math.round(gap)} jour${gap >= 1.5 ? 's' : ''} sans mesure.` : '';
  return `${lines[note] ?? same}${hole}`;
}

/** « 12 % de moins », ou rien quand la comparaison tromperait. */
const gapOf = ({ kwh: value, expected }) =>
  expected === null || expected < 0.5 ? null : Math.round((value / expected - 1) * 100);

/** Bilan d'un mois, en image. `report` : voir `monthRows`. */
export function drawMonth(report, { look: lookName, sign }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const right = { anchor: 'end' };
  const bold = { anchor: 'end', weight: 700 };
  const { rows, total, month, before, to, sliding } = report;
  const last = new Date(to).getDate();
  const whole = new Date(to).getMonth() !== new Date(to + 24 * 36e5).getMonth();
  const measured = Math.max(1, Math.round(report.days.now));
  const title = sliding
    ? `30 derniers jours${measured < 29 ? ` (${measured} ${measured > 1 ? 'mesurés' : 'mesuré'} pour l’instant)` : ''}`
    : `${monthName(month)}${whole ? '' : last === 1 ? ', le 1er' : `, du 1er au ${last}`}`;
  // Moins : vert. Plus : orange. Presque pareil : gris.
  const change = (part, x, y, size, long = false) => {
    const gap = gapOf(part);
    if (gap === null) return text(x, y, long ? '' : '–', size, soft, right);
    const calm = Math.abs(gap) < 3;
    const words = calm ? 'pareil' : `${Math.abs(gap)} % de ${gap < 0 ? 'moins' : 'plus'}`;
    const color = calm ? plain : gap < 0 ? g.hc : g.hp;
    return text(x, y, `${words}`, size, color, bold);
  };
  const top = 158;
  const step = Math.min(44, (H - top - 52) / rows.length);
  const size = Math.min(23, step * 0.62);
  const most = Math.max(...rows.map((r) => r.kwh), 0.001);
  const cost = money(total.cost, sign);
  const list = rows
    .map((r, i) => {
      const y = top + step * (i + 0.5);
      const at = y + size * 0.36;
      const color = r.grey ? '#8f9a9d' : g.rooms[r.slot % SLOTS];
      return `<rect x="36" y="${r1(y - 9)}" width="18" height="18" rx="5" fill="${color}"/>${text(66, at, r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name, r1(size), plain)}<rect x="316" y="${r1(y - 7)}" width="170" height="14" rx="7" fill="${g.track}"/><rect x="316" y="${r1(y - 7)}" width="${Math.max(6, Math.round((170 * r.kwh) / most))}" height="14" rx="7" fill="${color}"/>${text(610, at, `${amount(r)} kWh`, r1(size), strong, bold)}${text(716, at, money(r.cost, sign), r1(size), plain, right)}${change(r, W - 36, at, r1(size))}`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Bilan du mois"><rect width="${W}" height="${H}" fill="${g.panel}"/>${text(36, 46, title, 26, plain, { weight: 700 })}${text(36, 104, `${amount(total)} kWh${cost ? `, ${cost}` : ''}`, 46, strong, { weight: 700 })}${change(total, W - 36, 102, 38, true)}${gapOf(total) !== null ? text(W - 36, 46, sliding ? 'Face aux 30 jours d’avant, même froid' : `Face à ${spoken(before)}, autant de jours, même froid`, 20, soft, right) : ''}<path d="M36 128H${W - 36}" stroke="${g.track}" stroke-width="2"/>${list}${text(36, H - 20, monthNote(report), 20, soft)}</svg>`;
}

/** Une année mois par mois, ou plusieurs côte à côte. `years` : voir `yearsOf`, la plus récente d'abord. */
export function drawYears(years, { look: lookName, sign }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const bold = { weight: 700 };
  const colors = [g.rooms[0], g.rooms[1], '#8f9a9d', g.rooms[2]];
  const one = years.length === 1;
  const say = ({ kwh: value, cost, about }) =>
    `${about ? '≈ ' : ''}${kwh(value)} kWh${cost === null ? '' : `, ${money(cost, sign)}`}`;
  const partial = (y) => (y.months < 12 ? ` (${y.months} mois)` : '');
  const head = one
    ? text(36, 46, `Année ${years[0].year}${partial(years[0])}`, 26, plain, bold) +
      text(36, 104, say(years[0]), 46, strong, bold)
    : years
        .map((y, i) => {
          const at = 44 + i * 36;
          return `<rect x="36" y="${at - 18}" width="20" height="20" rx="5" fill="${colors[i]}"/>${text(68, at, `${y.year}${partial(y)}`, 26, plain, bold)}${text(W - 36, at, say(y), 28, strong, { ...bold, anchor: 'end' })}`;
        })
        .join('');
  const [top, bottom] = [one ? 176 : 60 + years.length * 36, H - 46];
  const most = Math.max(0.001, ...years.flatMap((y) => y.list.map((m) => m?.kwh ?? 0)));
  const step = (W - 72) / 12;
  // Dans une année, la plus ancienne à gauche.
  const order = years.map((_, i) => i).reverse();
  const wide = (step - 12) / order.length;
  let bars = '';
  for (let m = 0; m < 12; m += 1) {
    const x = 36 + step * m;
    order.forEach((i, n) => {
      const month = years[i].list[m];
      if (!month) return;
      const tall = Math.max(4, ((bottom - top - 26) * month.kwh) / most);
      bars += `<rect x="${r1(x + 6 + n * wide)}" y="${r1(bottom - tall)}" width="${r1(wide - 2)}" height="${r1(tall)}" rx="4" fill="${colors[i]}"/>`;
      if (one)
        bars += text(x + step / 2, bottom - tall - 9, kwh(month.kwh), 20, strong, {
          ...bold,
          anchor: 'middle',
        });
    });
    bars += text(
      x + step / 2,
      H - 16,
      MONTHS[m].length > 4 ? `${MONTHS[m].slice(0, m === 6 ? 5 : 3)}.` : MONTHS[m],
      19,
      soft,
      { anchor: 'middle' },
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Bilan par année"><rect width="${W}" height="${H}" fill="${g.panel}"/>${head}<path d="M36 ${bottom}H${W - 36}" stroke="${g.track}" stroke-width="2"/>${bars}</svg>`;
}

/**
 * Consommation en direct. `rows` : [{ name, slot, value, estimated }], `value` en W ou null si elle est
 * inconnue. Une puissance estimée est plus claire, avec « ≈ ».
 */
export function drawLive({ rows: all, look: lookName }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const most = 9;
  const rows = all.slice(0, all.length > most ? most - 1 : most);
  const rest = all.slice(rows.length);
  const sum = (list) => list.reduce((total, r) => total + (r.value ?? 0), 0);
  const rough = (list) => list.some((r) => r.estimated);
  if (rest.length)
    rows.push({
      name: `${rest.length} autres`,
      slot: null,
      value: sum(rest),
      estimated: rough(rest),
    });
  const say = (value, estimated) =>
    value === null ? '?' : `${estimated ? '≈ ' : ''}${Math.round(value).toLocaleString('fr-FR')} W`;
  const text = (x, y, value, size, color, more = '') =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${r1(size)}" fill="${color}" ${more}>${esc(value)}</text>`;
  const end = 'text-anchor="end" font-weight="700"';
  const top = 96;
  const step = Math.min(72, (H - top - 20) / rows.length);
  const size = Math.min(32, step * 0.5);
  const [from, to] = [370, W - 210];
  const scale = Math.max(1500, ...rows.map((r) => r.value ?? 0));
  const bars = rows
    .map((r, i) => {
      const y = top + step * i + step / 2;
      const color = r.slot === null ? '#8f9a9d' : g.rooms[r.slot % SLOTS];
      const thick = Math.min(30, step * 0.5);
      const bar = (width, fill, opacity = 1) =>
        `<rect x="${from}" y="${r1(y - thick / 2)}" width="${r1(width)}" height="${r1(thick)}" rx="${r1(Math.min(width, thick) / 2)}" fill="${fill}" opacity="${opacity}"/>`;
      const lines = wrap(r.name, Math.floor((from - 88) / (size * 0.58)));
      const small = lines.length > 1 ? size * 0.78 : size;
      const name = lines
        .map((line, n) =>
          text(74, y + size * 0.35 + (n - (lines.length - 1) / 2) * small, line, small, plain),
        )
        .join('');
      const heats = r.value >= 50;
      return `<rect x="34" y="${r1(y - 12)}" width="24" height="24" rx="6" fill="${color}"/>${name}${bar(to - from, g.track)}${heats ? bar(((to - from) * r.value) / scale, color, r.estimated ? 0.55 : 1) : ''}${text(W - 34, y + size * 0.35, say(r.value, r.estimated), size, heats ? strong : soft, end)}`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(HOUSE_GRAPHS.direct)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>${text(34, 60, 'En ce moment', 30, soft)}${text(W - 34, 62, say(sum(all), rough(all)), 42, strong, end)}${bars}</svg>`;
}

/** Ce que `drawHouseGraph` attend, à partir de l'état affiché. */
/**
 * « Autre consommation » : ce que voit le compteur général, moins les chauffages et chauffe-eau. Les mesures
 * n'arrivent pas toutes en même temps : jamais moins que zéro.
 */
function otherUse(whole, uses) {
  const rest = (get) => {
    const all = get(whole);
    const own = uses.map(get);
    const less = (k) => Math.max(0, all[k] - own.reduce((sum, u) => sum + u[k], 0));
    const [hc, hp] = [less('hc'), less('hp')];
    const known = all.cost != null && own.every((u) => u.cost != null || u.kwh < 0.001);
    const reading = all.reading || own.some((u) => u.reading);
    const about = own.some((u) => u.about && u.kwh >= 0.05);
    return {
      ...(about ? { about } : {}),
      reading,
      hc,
      hp,
      kwh: hc + hp,
      hours: 0,
      cost: known ? less('cost') : null,
    };
  };
  return {
    today: rest((u) => u.today),
    week: rest((u) => u.week),
    month: rest((u) => u.month),
    days: whole.days.map(({ day }, i) => ({ day, ...rest((u) => u.days[i]) })),
    watts: (whole.watts ?? []).map((w, i) =>
      Math.max(0, w - uses.reduce((sum, u) => sum + (u.watts?.[i] ?? 0), 0)),
    ),
    dial: [],
  };
}

/** Appareils mesurés seulement, montrés dans la consommation. Les autres restent dans « Autre consommation ». */
export const shownPlugs = (house) => (house.plugs ?? []).filter((p) => p.show !== false);

/**
 * Numéro de couleur de chacun, le même sur tous les graphiques : chauffe-eau, pièces qui consomment, autres chauffe-eau,
 * appareils mesurés, puis les pièces sans chauffage. Ainsi, deux lignes n'ont jamais la même couleur.
 */
export function slotsOf(house, use) {
  const ids = (list) => list.map((r) => r.id);
  const known = (list) => ids(list).filter((id) => use[id]);
  const extra = [...(house.tanks ?? []), ...shownPlugs(house)];
  const order = ['wh', ...known(house.rooms), ...known(extra), ...ids(house.rooms), ...ids(extra)];
  return Object.fromEntries([...new Set(order)].map((id, i) => [id, i]));
}

/** Une consommation presque nulle ne coûte rien, si les autres ont un prix. */
function priced(rows) {
  const free = (k, part) =>
    part?.cost === null &&
    !part.reading &&
    part.kwh < 0.001 &&
    rows.some((r) => r.use[k].cost != null)
      ? { ...part, cost: 0 }
      : part;
  return rows.map((r) => ({
    ...r,
    use: {
      ...r.use,
      ...Object.fromEntries(['today', 'week', 'month'].map((k) => [k, free(k, r.use[k])])),
    },
  }));
}

export function houseRows({ house, use, history, whole = null }) {
  const slots = slotsOf(house, use);
  const rooms = [...house.rooms]
    .sort((a, b) => Boolean(use[b.id]) - Boolean(use[a.id]))
    .map((r) => ({ id: r.id, name: r.name, slot: slots[r.id] }));
  const rows = [
    ...[{ id: 'wh', ...house.wh }, ...(house.tanks ?? [])]
      .filter((t) => use[t.id])
      .map((t) => ({
        id: t.id,
        name: t.name ?? 'Chauffe-eau',
        slot: slots[t.id],
        use: use[t.id],
      })),
    ...rooms.filter((r) => use[r.id]).map((r) => ({ ...r, use: use[r.id] })),
    // Appareils seulement mesurés.
    ...shownPlugs(house)
      .map((p) => ({
        id: p.id,
        name: p.name || 'Appareil mesuré',
        slot: slots[p.id],
        plug: true,
        use: use[p.id],
      }))
      .filter((p) => p.use),
  ];
  // Sans compteur général, ou pendant la lecture de son historique : les appareils suivis seulement.
  if (rows.length && whole && !whole.reading)
    rows.push({
      name: 'Autre consommation',
      other: true,
      grey: true,
      use: otherUse(
        whole,
        rows.map((r) => r.use),
      ),
    });
  return {
    rows: priced(rows),
    temps: rooms
      .filter((r) => (history[r.id] ?? []).length > 1)
      .map((r) => ({ ...r, points: history[r.id] })),
  };
}
