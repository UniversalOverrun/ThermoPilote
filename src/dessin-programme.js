// Image « Programme du jour » : une ligne par pièce, une couleur par mode, minuit à minuit.
import { textWidth } from './police.js';
import { clock } from './temps.js';
import { lookOf } from './styles.js';

const COLORS = {
  Confort: ['#ff8a55', '#1a0d05'],
  Nuit: ['#4c6fb5', '#ffffff'],
  Éco: ['#317f7a', '#ffffff'],
  Absence: ['#52646a', '#ffffff'],
  'Hors-gel': ['#a9c7d6', '#0c1a1e'],
  Arrêt: ['#8b4a55', '#ffffff'],
  eau: ['#2f80d8', '#ffffff'],
};
const ORDER = Object.keys(COLORS);
const STRIPES =
  '<pattern id="avance" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="10" fill="#7a2f0c" opacity="0.55"/></pattern>';
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const MINI = 3; // pièces par image, en gros texte
export const miniPages = ({ days }) => Math.max(1, Math.ceil(days[0].lines.length / MINI));

/**
 * Image pour un téléphone, à la forme des cartes de Gladys : trois pièces, le nom au-dessus de la ligne.
 * `page` : les trois premières, les trois suivantes…
 */
export function drawMini({ now, days }, { day = 0, page = 0, look: lookName } = {}) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const { from, end, lines } = days[day];
  const [W, H, edge, top, step, bar] = [380, 214, 12, 42, 50, 25];
  const rows = lines.slice(page * MINI, (page + 1) * MINI);
  const x = (t) => edge + ((W - 2 * edge) * (t - from)) / (end - from);
  const text = (at, y, value, px, color, more = '') =>
    `<text x="${r1(at)}" y="${r1(y)}" font-size="${r1(px)}" fill="${color}"${more}>${esc(value)}</text>`;
  const bold = ' font-weight="700"';
  const inside = now >= from && now < end;
  const date = new Date(from).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
  const out = [
    text(edge, 18, `${day ? 'Demain' : 'Aujourd’hui'}, ${date}`, 15, strong, bold),
    ...(inside ? [text(W - edge, 18, clock(now), 15, strong, `${bold} text-anchor="end"`)] : []),
  ];
  const foot = top + step * rows.length - 2;
  for (const h of [0, 6, 12, 18, 24]) {
    const t = h === 24 ? end : new Date(from).setHours(h);
    const anchor = { 0: 'start', 24: 'end' }[h] ?? 'middle';
    out.push(
      text(x(t), 35, `${h} h`, 11.5, soft, ` text-anchor="${anchor}"`),
      `<path d="M${r1(x(t))} ${top - 3}V${foot}" stroke="${g.track}"/>`,
    );
  }
  const used = new Set();
  let early = false;
  rows.forEach((line, i) => {
    const y = top + step * i;
    let name = line.name;
    while (name.length > 1 && textWidth(name, 14, true) > W - 2 * edge)
      name = `${name.replace(/…$/, '').slice(0, -1)}…`;
    out.push(
      text(edge, y + 13, name, 14, plain, bold),
      `<rect x="${edge}" y="${y + 19}" width="${W - 2 * edge}" height="${bar}" rx="4" fill="${g.track}" opacity="0.45"/>`,
    );
    for (const part of line.parts) {
      const [fill, ink] = COLORS[part.mode] ?? COLORS.Absence;
      const [a, b] = [x(part.from), x(part.end)];
      const shape = (paint) =>
        `<rect x="${r1(a + 0.5)}" y="${y + 19}" width="${r1(Math.max(1.5, b - a - 1))}" height="${bar}" rx="${Math.min(4, (b - a) / 3).toFixed(1)}" fill="${paint}"/>`;
      used.add(part.mode);
      early ||= part.early;
      out.push(shape(fill), part.early ? shape('url(#avance)') : '');
      if (part.target === null || part.early) continue;
      const label = `${String(part.target).replace('.', ',')}°`;
      const at = inside ? x(now) : -1;
      const spot = (
        at > a && at < b
          ? [
              [at + 2, b],
              [a, at - 2],
            ]
          : [[a, b]]
      ).find(([p, q]) => q - p >= textWidth(label, 14, true) + 4);
      if (spot)
        out.push(
          text((spot[0] + spot[1]) / 2, y + 37, label, 14, ink, `${bold} text-anchor="middle"`),
        );
    }
  });
  if (inside)
    out.push(
      `<path d="M${r1(x(now))} ${top - 3}V${foot}" stroke="${g.panel}" stroke-width="5"/><path d="M${r1(x(now))} ${top - 3}V${foot}" stroke="${strong}" stroke-width="2"/>`,
    );
  const legend = ORDER.filter((m) => used.has(m)).map((m) => [
    m === 'eau' ? 'Eau' : m,
    COLORS[m][0],
  ]);
  if (early) legend.push(['Préchauffe', COLORS.Confort[0], true]);
  const wide = (px) => legend.reduce((w, [name]) => w + 16 + textWidth(name, px) + 9, -9);
  const size = Math.min(12, 12 * ((W - 2 * edge) / Math.max(1, wide(12))));
  let lx = edge;
  for (const [name, color, hatched] of legend) {
    const box = (fill) =>
      `<rect x="${r1(lx)}" y="${H - 18}" width="11" height="11" rx="3" fill="${fill}"/>`;
    out.push(
      box(color) + (hatched ? box('url(#avance)') : ''),
      text(lx + 15, H - 8, name, size, plain),
    );
    lx += 16 + textWidth(name, size) + 9;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Programme du jour"><defs>${STRIPES}</defs><rect width="${W}" height="${H}" fill="${g.panel}"/>${out.join('')}</svg>`;
}

/**
 * `programme` : voir src/programme.js. `day` : 0 aujourd'hui, 1 demain. `narrow` : pour un téléphone, le nom de la
 * pièce est au-dessus de sa ligne.
 */
export function drawProgramme({ now, days }, { day = 0, narrow = false, look: lookName } = {}) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const { from, end, lines } = days[day];
  const W = narrow ? 480 : 960;
  const edge = narrow ? 14 : 20;
  const left = narrow ? edge : 176;
  const right = W - edge;
  const top = narrow ? 84 : 92;
  const step = narrow ? 66 : Math.min(72, 372 / Math.max(1, lines.length));
  const bar = narrow ? 32 : step - Math.min(14, step * 0.2);
  const bottom = top + step * lines.length;
  const size = narrow ? 17 : Math.min(19, bar * 0.62);
  const x = (t) => left + ((right - left) * (t - from)) / (end - from);
  const text = (at, y, value, px, color, { anchor = 'start', bold = false } = {}) =>
    `<text x="${r1(at)}" y="${r1(y)}" font-size="${r1(px)}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ''} fill="${color}">${esc(value)}</text>`;
  const fit = (value, px, max) => {
    let shown = value;
    while (shown.length > 1 && textWidth(shown, px, true) > max)
      shown = `${shown.replace(/…$/, '').slice(0, -1)}…`;
    return shown;
  };

  const date = new Date(from).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const out = [
    text(edge, 38, `${day ? 'Demain' : 'Aujourd’hui'}, ${date}`, narrow ? 20 : 26, strong, {
      bold: true,
    }),
  ];
  // Un trait toutes les 3 h (6 h sur téléphone), à la vraie heure même un jour de changement d'heure.
  const gap = narrow ? 6 : 3;
  for (let h = 0; h <= 24; h += gap) {
    const t = h === 24 ? end : new Date(from).setHours(h);
    out.push(
      text(x(t), top - 14, `${h} h`, narrow ? 15 : 16, soft, {
        anchor: h === 0 ? 'start' : h === 24 ? 'end' : 'middle',
      }),
      `<path d="M${r1(x(t))} ${top - 6}V${r1(bottom)}" stroke="${g.track}"/>`,
    );
  }
  const used = new Set();
  let ahead = false;
  const inside = now >= from && now < end;
  lines.forEach((line, i) => {
    const y = top + step * i + (narrow ? 24 : (step - bar) / 2);
    const nameSize = narrow ? 17 : Math.min(19, bar * 0.62);
    out.push(
      narrow
        ? text(edge, y - 7, fit(line.name, 17, W - 2 * edge), 17, plain, { bold: true })
        : text(
            edge,
            y + bar / 2 + nameSize * 0.36,
            fit(line.name, nameSize, left - edge - 12),
            nameSize,
            plain,
            { bold: true },
          ),
      `<rect x="${left}" y="${r1(y)}" width="${right - left}" height="${r1(bar)}" rx="5" fill="${g.track}" opacity="0.45"/>`,
    );
    for (const part of line.parts) {
      const [fill, ink] = COLORS[part.mode] ?? COLORS.Absence;
      const [a, b] = [x(part.from), x(part.end)];
      used.add(part.mode);
      ahead ||= part.early;
      out.push(
        `<rect x="${r1(a + 0.75)}" y="${r1(y)}" width="${r1(Math.max(1.5, b - a - 1.5))}" height="${r1(bar)}" rx="${Math.min(5, (b - a) / 3).toFixed(1)}" fill="${fill}"/>`,
      );
      if (part.early)
        out.push(
          `<rect x="${r1(a + 0.75)}" y="${r1(y)}" width="${r1(Math.max(1.5, b - a - 1.5))}" height="${r1(bar)}" fill="url(#avance)"/>`,
        );
      if (part.target === null || part.early) continue;
      // La température, à côté de la ligne de l'heure qu'il est et jamais dessous.
      const label = `${String(part.target).replace('.', ',')}°`;
      const w = textWidth(label, size, true) + 8;
      const spots =
        inside && x(now) > a && x(now) < b
          ? [
              [x(now) + 3, b],
              [a, x(now) - 3],
            ]
          : [[a, b]];
      const spot = spots.find(([p, q]) => q - p >= w);
      if (spot)
        out.push(
          text((spot[0] + spot[1]) / 2, y + bar / 2 + size * 0.36, label, size, ink, {
            anchor: 'middle',
            bold: true,
          }),
        );
    }
  });
  if (inside) {
    const at = x(now);
    const middle = Math.max(left + 32, Math.min(right - 32, at));
    out.push(
      `<path d="M${r1(at)} ${top - 6}V${r1(bottom + 6)}" stroke="${g.panel}" stroke-width="7"/><path d="M${r1(at)} ${top - 6}V${r1(bottom + 6)}" stroke="${strong}" stroke-width="3"/><rect x="${r1(middle - 34)}" y="${r1(bottom + 4)}" width="68" height="25" rx="12.5" fill="${strong}"/>`,
      text(middle, bottom + 22, clock(now), 16, g.panel, { anchor: 'middle', bold: true }),
    );
  }
  // Légende : seulement les couleurs de ce jour.
  const legend = ORDER.filter((m) => used.has(m)).map((m) => [
    m === 'eau' ? 'L’eau chauffe' : m,
    COLORS[m][0],
  ]);
  if (ahead) legend.push(['Préchauffe', COLORS.Confort[0], true]);
  let lx = edge;
  let ly = bottom + (narrow ? 58 : 56);
  for (const [name, color, hatched] of legend) {
    const w = 24 + textWidth(name, 15) + 20;
    if (lx + w - 20 > right) {
      lx = edge;
      ly += 26;
    }
    const box = (fill) =>
      `<rect x="${r1(lx)}" y="${r1(ly - 13)}" width="16" height="16" rx="4" fill="${fill}"/>`;
    out.push(box(color) + (hatched ? box('url(#avance)') : ''), text(lx + 23, ly, name, 15, plain));
    lx += w;
  }
  const H = narrow ? Math.round(ly + 18) : 540;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Programme du jour"><defs>${STRIPES}</defs><rect width="${W}" height="${H}" fill="${g.panel}"/>${out.join('')}</svg>`;
}
