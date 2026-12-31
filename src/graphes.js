// Graphiques de consommation, en SVG 16:9 : cadran de 24 h, anneaux et barres.
import { lookOf } from './styles.js';
import { inRanges } from './temps.js';

export const GRAPHS = {
  cadran: 'Cadran 24 h',
  anneau: 'Anneau heures creuses et pleines',
  anneaux: 'Trois anneaux du jour',
  barres: 'Barres sur 14 jours',
};
const [W, H] = [960, 540];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r1 = (v) => Math.round(v * 10) / 10;
export const kwh = (v) => (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',');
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
export function drawGraph(kind, { use, name, ranges, now, look: lookName }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const text = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(GRAPHS[kind])} : ${esc(name)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>`;
  const middle = { anchor: 'middle' };
  const bold = { anchor: 'middle', weight: 700 };
  const [cx, cy] = [270, 270];
  /** Colonne de droite : trois chiffres, avec leur couleur. */
  const facts = (list) =>
    list
      .map(([label, value, color], i) => {
        const y = 118 + i * 140;
        return `${color ? `<rect x="560" y="${y - 28}" width="10" height="82" rx="5" fill="${color}"/>` : ''}${text(590, y, label, 28, plain)}${text(590, y + 50, value, 46, strong, { weight: 700 })}`;
      })
      .join('');

  if (kind === 'cadran') {
    const R = 186;
    let ring = arc(cx, cy, R, 0, 1, g.track, 46);
    let cheap = '';
    for (let i = 0; i < 48; i += 1) {
      const middleOf = new Date(now).setHours(Math.floor(i / 2), (i % 2) * 30 + 15, 0, 0);
      const inside = inRanges(ranges, middleOf);
      if (inside) cheap += arc(cx, cy, R + 38, i / 48 - 0.0005, (i + 1) / 48 + 0.0005, g.hc, 9);
      const minutes = use.dial[i];
      if (minutes >= 1)
        ring += arc(
          cx,
          cy,
          R,
          i / 48 + 0.001,
          (i + 1) / 48 - 0.001,
          inside ? g.hc : g.hp,
          46,
          `opacity="${r1(0.35 + 0.65 * Math.min(1, minutes / 30))}"`,
        );
    }
    const hours = [0, 3, 6, 9, 12, 15, 18, 21]
      .map((h) => {
        const a = (h / 24 - 0.25) * 2 * Math.PI;
        return text(cx + 142 * Math.cos(a), cy + 142 * Math.sin(a) + 8, h, 22, soft, middle);
      })
      .join('');
    const date = new Date(now);
    const a = ((date.getHours() + date.getMinutes() / 60) / 24 - 0.25) * 2 * Math.PI;
    const hand = `<path d="M${r1(cx + 160 * Math.cos(a))} ${r1(cy + 160 * Math.sin(a))}L${r1(cx + 232 * Math.cos(a))} ${r1(cy + 232 * Math.sin(a))}" stroke="${g.hand}" stroke-width="5" stroke-linecap="round"/>`;
    return `${open}${ring}${cheap}${hours}${hand}${text(cx, cy + 6, kwh(use.today.kwh), 58, strong, bold)}${text(cx, cy + 40, 'kWh aujourd’hui', 20, soft, middle)}${facts(
      [
        ['Chauffe aujourd’hui', lasting(use.today.hours)],
        ['Heures creuses', `${kwh(use.today.hc)} kWh`, g.hc],
        ['Heures pleines', `${kwh(use.today.hp)} kWh`, g.hp],
      ],
    )}</svg>`;
  }

  if (kind === 'anneau') {
    const { hc, hp, kwh: all } = use.week;
    const share = all > 0 ? hc / all : 0;
    return `${open}${arc(cx, cy, 180, 0, 1, g.track, 62)}${arc(cx, cy, 180, 0, share, g.hc, 62)}${arc(cx, cy, 180, share, all > 0 ? 1 : 0, g.hp, 62)}${text(cx, cy + 6, kwh(all), 64, strong, bold)}${text(cx, cy + 42, 'kWh sur 7 jours', 22, soft, middle)}${facts(
      [
        [`Heures creuses, ${percent(hc, all)} %`, `${kwh(hc)} kWh`, g.hc],
        [`Heures pleines, ${percent(hp, all)} %`, `${kwh(hp)} kWh`, g.hp],
        ['Sur 30 jours', `${kwh(use.month.kwh)} kWh`],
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
        `${kwh(use.today.kwh)} kWh`,
        g.hp,
      ],
      ['Temps de chauffe', lasting(use.today.hours), g.hand],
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
  return `${open}<rect x="50" y="34" width="22" height="22" rx="5" fill="${g.hc}"/>${text(82, 53, 'Heures creuses', 24, plain)}<rect x="300" y="34" width="22" height="22" rx="5" fill="${g.hp}"/>${text(332, 53, 'Heures pleines', 24, plain)}${text(W - 50, 53, `${kwh(days.reduce((s, d) => s + d.kwh, 0))} kWh`, 32, strong, { anchor: 'end', weight: 700 })}${bars}</svg>`;
}
