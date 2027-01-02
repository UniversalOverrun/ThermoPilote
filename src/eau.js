// Dessins du chauffe-eau : la chauffe du jour en cadran, et les dernières 24 h sur une frise.
// Textes gros et peu nombreux : sur un téléphone, l'image est réduite trois fois.
import { lasting } from './graphes.js';
import { lookOf } from './styles.js';
import { say } from './traduction.js';
import { MIN, clock, inRanges } from './temps.js';

const [W, H] = [960, 540];
const HOUR = 60 * MIN;
const PAUSE = 20 * MIN; // en fin de chauffe, le ballon coupe et reprend : c'est la même chauffe

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r1 = (v) => Math.round(v * 10) / 10;
const cut = (value, max) => {
  const text = say(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};
const write = (x, y, value, size, color, { anchor = 'start', weight = 400 } = {}) =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
const open = (label, panel) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="${esc(label)}"><rect width="${W}" height="${H}" fill="${panel}"/>`;

/** Chauffes des dernières 24 h, sans les courtes pauses. */
export function heatings(spans, now) {
  const found = [];
  for (const [from, to] of spans) {
    if (to <= now - 24 * HOUR) continue;
    const last = found.at(-1);
    if (last && from - last[1] <= PAUSE) last[1] = Math.max(last[1], to);
    else found.push([Math.max(from, now - 24 * HOUR), to]);
  }
  return found.filter(([from, to]) => to - from >= 2 * MIN);
}

/** `since` : début de la chauffe en cours. `state` : { on, label }. `hours` : chauffe du jour. `plan` : heures prévues. `next` : [titre, texte]. */
export function drawTank({
  name,
  state,
  hours,
  plan,
  spans,
  since = null,
  next,
  now,
  look: lookName,
}) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const [cx, cy, R] = [262, 244, 206];
  const [START, SWEEP] = [0.625, 0.75];
  const at = (f) => {
    const a = (f - 0.25) * 2 * Math.PI;
    return `${r1(cx + R * Math.cos(a))} ${r1(cy + R * Math.sin(a))}`;
  };
  const arc = (part, color) =>
    part < 0.005
      ? ''
      : `<path d="M${at(START)}A${R} ${R} 0 ${part * SWEEP > 0.5 ? 1 : 0} 1 ${at(START + part * SWEEP)}" fill="none" stroke="${color}" stroke-width="40" stroke-linecap="round"/>`;
  const middle = (y, value, size, color, weight) =>
    write(cx, y, value, size, color, { anchor: 'middle', weight });
  const last = heatings(spans, now).at(-1);
  const facts = [
    ['Prévu au plus', lasting(plan)],
    since
      ? ['En cours depuis', clock(since)]
      : ['Dernière chauffe', last ? `${clock(last[0])} à ${clock(last[1])}` : 'aucune en 24 h'],
  ]
    .map(([label, value], i) => {
      const y = 170 + i * 160;
      return `${write(530, y, label, 34, soft)}${write(530, y + 54, cut(value, 18), 42, strong, { weight: 700 })}`;
    })
    .join('');
  return `${open(`Chauffe du jour : ${name}`, g.panel)}${arc(1, g.track)}${arc(Math.min(1, plan > 0 ? hours / plan : 0), g.hp)}${state.label ? middle(cy - 62, state.label, 44, state.on ? g.hp : plain, 700) : ''}${middle(cy + 32, lasting(hours), 78, strong, 700)}${middle(cy + 84, 'chauffé ce jour', 34, soft)}${next ? middle(458, next[0], 34, soft) + middle(512, next[1], 44, strong, 700) : ''}${facts}</svg>`;
}

/** Les dernières 24 h : une barre par chauffe avec ses heures, et les heures creuses en fond. */
export function drawDay({ name, spans, ranges, now, look: lookName }) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  const start = now - 24 * HOUR;
  const [left, right, high, low] = [36, W - 36, 214, 356];
  const X = (t) =>
    left + ((Math.max(start, Math.min(now, t)) - start) / (now - start)) * (right - left);
  const rect = (from, to, y, height, color, extra = '') =>
    `<rect x="${r1(X(from))}" y="${y}" width="${r1(Math.max(6, X(to) - X(from)))}" height="${height}" fill="${color}" ${extra}/>`;

  // Heures creuses : le fond de la frise change de couleur.
  let cheap = '';
  let from = null;
  for (let t = start; t <= now + 5 * MIN; t += 5 * MIN) {
    const off = t <= now && inRanges(ranges, t + 1);
    if (off) from ??= t;
    else if (from !== null) {
      cheap += rect(from, t, high, low - high, g.hc, 'opacity="0.38"');
      from = null;
    }
  }
  const list = heatings(spans, now);
  // Les heures de chaque chauffe, sauf si deux textes se toucheraient : la plus longue passe d'abord.
  const said = [];
  for (const [a, b] of [...list].sort((p, q) => q[1] - q[0] - (p[1] - p[0]))) {
    const label = `${clock(a)} à ${clock(b)}`;
    const wide = label.length * 18.5;
    const x = Math.min(right - wide / 2, Math.max(left + wide / 2, (X(a) + X(b)) / 2));
    if (said.every((s) => Math.abs(s.x - x) > (s.wide + wide) / 2 + 14))
      said.push({ label, x, wide });
  }
  const heats = list
    .map(([a, b]) => rect(a, b, high - 12, low - high + 24, g.hp, 'rx="4"'))
    .join('');
  const labels = said
    .map((s) => write(s.x, high - 30, s.label, 32, strong, { anchor: 'middle', weight: 700 }))
    .join('');
  const total = spans.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(start, a)), 0) / HOUR;

  let axis = '';
  const first = new Date(start);
  first.setHours(Math.ceil((first.getHours() + 1) / 6) * 6, 0, 0, 0);
  for (let t = first.getTime(); t < now; t += 6 * HOUR) {
    const h = new Date(t).getHours();
    axis += `<path d="M${r1(X(t))} ${low + 4}v14" stroke="${soft}" stroke-width="3"/>`;
    axis += write(
      Math.min(right - 30, Math.max(left + 30, X(t))),
      low + 54,
      h ? `${h} h` : 'minuit',
      32,
      soft,
      {
        anchor: 'middle',
      },
    );
  }
  const legend =
    `<rect x="${left}" y="462" width="34" height="30" rx="5" fill="${g.hp}"/>${write(left + 48, 489, 'Chauffe', 32, plain)}` +
    (ranges.length
      ? `<rect x="300" y="462" width="34" height="30" rx="5" fill="${g.hc}" opacity="0.5"/>${write(348, 489, 'Heures creuses', 32, plain)}`
      : '') +
    write(right, 489, 'maintenant ▲', 30, soft, { anchor: 'end' });
  return `${open(`Chauffe des dernières 24 h : ${name}`, g.panel)}${write(left, 76, list.length ? `${lasting(total)} de chauffe` : 'Aucune chauffe', 50, strong, { weight: 700 })}${write(left, 122, 'sur les dernières 24 h', 32, soft)}<rect x="${left}" y="${high}" width="${right - left}" height="${low - high}" rx="6" fill="${g.track}" opacity="0.6"/>${cheap}${heats}${labels}${axis}<path d="M${right} ${high - 12}V${low + 12}" stroke="${strong}" stroke-width="5"/>${legend}</svg>`;
}
