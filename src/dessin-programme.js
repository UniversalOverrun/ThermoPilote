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
  const left = narrow ? edge : 212;
  const right = W - edge;
  const top = narrow ? 84 : 86;
  const step = narrow ? 66 : Math.min(72, 372 / Math.max(1, lines.length));
  const bar = narrow ? 32 : step - Math.min(14, step * 0.2);
  const bottom = top + step * lines.length;
  const size = narrow ? 17 : Math.min(27, bar * 0.6);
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
    text(edge, 38, `${day ? 'Demain' : 'Aujourd’hui'}, ${date}`, narrow ? 20 : 30, strong, {
      bold: true,
    }),
  ];
  // Un trait toutes les 3 h (6 h sur téléphone), à la vraie heure même un jour de changement d'heure.
  const gap = narrow ? 6 : 3;
  for (let h = 0; h <= 24; h += gap) {
    const t = h === 24 ? end : new Date(from).setHours(h);
    out.push(
      text(x(t), top - 14, `${h} h`, narrow ? 15 : 22, soft, {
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
    let nameSize = narrow ? 17 : Math.min(25, bar * 0.6);
    // Un nom un peu long est écrit plus petit avant d'être coupé.
    while (!narrow && nameSize > 19 && textWidth(line.name, nameSize, true) > left - edge - 12)
      nameSize -= 1;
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
    const half = narrow ? 34 : 46;
    const middle = Math.max(left + half, Math.min(right - half, at));
    out.push(
      `<path d="M${r1(at)} ${top - 6}V${r1(bottom + 6)}" stroke="${g.panel}" stroke-width="7"/><path d="M${r1(at)} ${top - 6}V${r1(bottom + 6)}" stroke="${strong}" stroke-width="3"/><rect x="${r1(middle - half)}" y="${r1(bottom + 4)}" width="${2 * half}" height="${narrow ? 25 : 32}" rx="${narrow ? 12.5 : 16}" fill="${strong}"/>`,
      text(middle, bottom + (narrow ? 22 : 28), clock(now), narrow ? 16 : 22, g.panel, {
        anchor: 'middle',
        bold: true,
      }),
    );
  }
  // Légende : seulement les couleurs de ce jour.
  const legend = ORDER.filter((m) => used.has(m)).map((m) => [
    m === 'eau' ? 'L’eau chauffe' : m,
    COLORS[m][0],
  ]);
  if (ahead) legend.push(['Préchauffe', COLORS.Confort[0], true]);
  // En large, la légende tient sur une ligne, aussi grande que possible.
  const wide = (v) => legend.reduce((w, [name]) => w + v * 1.5 + textWidth(name, v) + 18, -18);
  const px = narrow ? 15 : Math.min(20, 20 * ((right - edge) / Math.max(1, wide(20))));
  const mark = narrow ? 16 : px;
  let lx = edge;
  let ly = bottom + (narrow ? 58 : 66);
  for (const [name, color, hatched] of legend) {
    const w = narrow ? 24 + textWidth(name, 15) + 20 : px * 1.5 + textWidth(name, px) + 18;
    if (narrow && lx + w - 20 > right) {
      lx = edge;
      ly += 26;
    }
    const box = (fill) =>
      `<rect x="${r1(lx)}" y="${r1(ly - mark * 0.82)}" width="${r1(mark)}" height="${r1(mark)}" rx="4" fill="${fill}"/>`;
    out.push(
      box(color) + (hatched ? box('url(#avance)') : ''),
      text(lx + (narrow ? 23 : px * 1.4), ly, name, px, plain),
    );
    lx += w;
  }
  const H = narrow ? Math.round(ly + 18) : 540;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Programme du jour"><defs>${STRIPES}</defs><rect width="${W}" height="${H}" fill="${g.panel}"/>${out.join('')}</svg>`;
}
