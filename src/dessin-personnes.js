// Images de la carte « Personnes présentes », à la forme des cartes de Gladys et lisibles sur un téléphone : un portrait
// par personne, ou sa journée de minuit à minuit.
import { textWidth } from './police.js';
import { say } from './traduction.js';
import { lookOf, LOOKS } from './styles.js';
import { clock, localDay } from './temps.js';

const [W, H, EDGE] = [380, 214, 12];
const DAYS = 3; // personnes par image, en vue journée
const FACES = 4;
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const bold = ' font-weight="700"';
const middle = ' text-anchor="middle"';
const text = (x, y, value, size, color, more = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" fill="${color}"${more}>${esc(value)}</text>`;
const fit = (value, size, max) => {
  let shown = say(value);
  while (shown.length > 1 && textWidth(shown, size, true) > max)
    shown = `${shown.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  return shown;
};
const colors = (name) => {
  const look = lookOf(name);
  const light = look === LOOKS.epure;
  return {
    panel: look.graph.panel,
    track: look.graph.track,
    ink: look.ink,
    home: light ? '#1f8f5c' : '#3cc98a',
    face: light ? '#cfeadb' : '#1d6b4a',
    away: light ? '#68767b' : '#9fb0b5',
    gone: light ? '#a9b3b5' : '#51656d',
  };
};
const svg = (C, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Personnes présentes">${defs}<rect width="${W}" height="${H}" fill="${C.panel}"/>${body}</svg>`;
/** « 09h12 », « hier 22h10 » ou « le 28 déc. » : court, pour tenir sous un portrait. */
function moment(at, now) {
  if (localDay(at) === localDay(now)) return clock(at);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (localDay(at) === localDay(yesterday)) return `hier ${clock(at)}`;
  return `le ${new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
}
/** La photo de profil, ronde, rognée au centre. En gris pâle quand la personne est absente. */
const photo = (id, href, x, y, r, home) =>
  `<clipPath id="${id}"><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"/></clipPath><image href="${esc(href)}" x="${r1(x - r)}" y="${r1(y - r)}" width="${r1(2 * r)}" height="${r1(2 * r)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"${home ? '' : ' opacity="0.45"'}/>`;
const since = (at, now) => (at ? `depuis ${moment(at, now)}` : '');

export const facePages = (people) => Math.max(1, Math.ceil(people.length / FACES));
export const dayPages = (people) => Math.max(1, Math.ceil(people.length / DAYS));

/** Ce que dit la maison, en une phrase. */
export function homeTitle(people) {
  const home = people.filter((p) => p.in).length;
  if (!home) return 'Personne à la maison';
  if (home === people.length && home > 1) return 'Tout le monde est à la maison';
  return `${home} ${home > 1 ? 'personnes' : 'personne'} à la maison`;
}

/** `people` : [{ name, in, at, photo }]. Sans photo : la première lettre du nom. Présent : rond vert plein. Absent : rond gris en pointillés. */
export function drawFaces({ people, now }, { page = 0, look } = {}) {
  const C = colors(look);
  const [strong, , soft] = C.ink;
  const list = people.slice(page * FACES, (page + 1) * FACES);
  const wide = (W - 2 * EDGE) / list.length;
  const r = Math.min(40, wide / 2 - 9);
  const size = list.length > 3 ? 14 : 17;
  const body = list.map((p, i) => {
    const x = EDGE + wide * (i + 0.5);
    const y = 86;
    const at = since(p.at, now);
    // À quatre, « depuis 09h12 » ne tient pas sur une ligne.
    const lines =
      textWidth(at, 12, true) <= wide - 2 ? [at] : at.replace(/^depuis /, 'depuis\n').split('\n');
    return [
      p.photo ? photo(`p${i}`, p.photo, x, y, r, p.in) : '',
      `<circle cx="${r1(x)}" cy="${y}" r="${r1(r)}" fill="${p.in && !p.photo ? C.face : 'none'}" stroke="${p.in ? C.home : C.gone}" stroke-width="5"${p.in ? '' : ' stroke-dasharray="7 6"'}/>`,
      p.photo
        ? ''
        : text(
            x,
            y + r * 0.33,
            [...p.name.trim()][0]?.toUpperCase() ?? '?',
            r1(r * 0.9),
            p.in ? strong : C.away,
            bold + middle,
          ),
      p.in
        ? `<circle cx="${r1(x + r * 0.75)}" cy="${r1(y + r * 0.75)}" r="12" fill="${C.home}" stroke="${C.panel}" stroke-width="3"/><path d="M${r1(x + r * 0.75 - 6)} ${r1(y + r * 0.75)}l4 4 8-8" fill="none" stroke="${C.panel}" stroke-width="3"/>`
        : '',
      text(x, 151, fit(p.name, size, wide - 6), size, strong, bold + middle),
      text(x, 171, p.in ? 'Présent' : 'Absent', 14.5, p.in ? C.home : C.away, bold + middle),
      ...lines.map((l, k) => text(x, 189 + k * 15, fit(l, 12, wide - 2), 12, soft, middle)),
    ].join('');
  });
  return svg(C, text(EDGE, 24, homeTitle(people), 16, strong, bold) + body.join(''));
}

/**
 * La journée : `log` garde les changements vus ([[heure, présent]]), `next` ce qui est prévu ensuite. Vide quand
 * ce n'est pas connu.
 */
export function drawPeopleDay({ people, now, next = {} }, { page = 0, look } = {}) {
  const C = colors(look);
  const [strong, plain, soft] = C.ink;
  const from = new Date(now).setHours(0, 0, 0, 0);
  const end = new Date(from).setHours(24);
  const x = (t) => EDGE + ((W - 2 * EDGE) * (t - from)) / (end - from);
  const date = new Date(now).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
  const right = ' text-anchor="end"';
  const out = [
    text(EDGE, 18, `Aujourd’hui, ${date}`, 15, strong, bold),
    text(W - EDGE, 18, clock(now), 15, strong, bold + right),
  ];
  for (const h of [0, 6, 12, 18, 24])
    out.push(
      text(
        x(new Date(from).setHours(h)),
        35,
        `${h} h`,
        11.5,
        soft,
        ` text-anchor="${{ 0: 'start', 24: 'end' }[h] ?? 'middle'}"`,
      ),
    );
  const list = people.slice(page * DAYS, (page + 1) * DAYS);
  // À une ou deux personnes, les barres prennent la place libre.
  const step = Math.min(70, Math.floor(150 / list.length));
  const tall = step - 26;
  let planned = false;
  list.forEach((p, i) => {
    const y = 42 + i * step;
    const bar = (a, b, fill) => {
      const [p0, p1] = [x(Math.max(a, from)), x(Math.min(b, end))];
      return p1 - p0 < 0.3
        ? ''
        : `<rect x="${r1(p0)}" y="${y + 20}" width="${r1(Math.max(1.5, p1 - p0))}" height="${tall}" rx="${r1(Math.min(4, (p1 - p0) / 3))}" fill="${fill}"/>`;
    };
    const state = `${p.in ? 'Présent' : 'Absent'} ${since(p.at, now)}`.trim();
    const left = p.photo ? 27 : 18;
    out.push(
      p.photo
        ? photo(`p${i}`, p.photo, EDGE + 10, y + 8, 9, p.in) +
            `<circle cx="${EDGE + 10}" cy="${y + 8}" r="9" fill="none" stroke="${p.in ? C.home : C.gone}" stroke-width="2"/>`
        : `<circle cx="${EDGE + 6}" cy="${y + 8}" r="5" fill="${p.in ? C.home : 'none'}" stroke="${p.in ? C.home : C.away}" stroke-width="2"/>`,
      text(
        EDGE + left,
        y + 13,
        fit(p.name, 15, W - 2 * EDGE - 10 - left - textWidth(state, 12.5, true)),
        15,
        strong,
        bold,
      ),
      text(W - EDGE, y + 13, state, 12.5, p.in ? C.home : C.away, bold + right),
      `<rect x="${EDGE}" y="${y + 20}" width="${W - 2 * EDGE}" height="${tall}" rx="4" fill="${C.track}" opacity="0.5"/>`,
    );
    const log = p.log ?? [];
    log.forEach(([t, home], k) => {
      const until = Math.min(log[k + 1]?.[0] ?? now, now);
      if (until > from && home !== null) out.push(bar(t, until, home ? C.home : C.gone));
    });
    for (const part of next[p.id] ?? []) {
      if (part.from >= end || part.end <= now) continue;
      planned = true;
      const a = Math.max(part.from, now);
      out.push(
        bar(a, part.end, part.mode === 'oui' ? C.home : C.gone),
        bar(a, part.end, 'url(#prevu)'),
      );
    }
    const at = r1(x(now));
    out.push(
      `<path d="M${at} ${y + 17}v${tall + 6}" stroke="${C.panel}" stroke-width="5"/><path d="M${at} ${y + 17}v${tall + 6}" stroke="${strong}" stroke-width="2"/>`,
    );
  });
  let lx = EDGE;
  for (const [name, fill, hatched] of [
    ['Présent', C.home],
    ['Absent', C.gone],
    ...(planned ? [['Prévu', C.home, true]] : []),
  ]) {
    const box = (f) =>
      `<rect x="${r1(lx)}" y="${H - 17}" width="11" height="11" rx="3" fill="${f}"/>`;
    out.push(
      box(fill) + (hatched ? box('url(#prevu)') : ''),
      text(lx + 16, H - 7, name, 12, plain),
    );
    lx += 16 + textWidth(name, 12) + 16;
  }
  return svg(
    C,
    out.join(''),
    `<defs><pattern id="prevu" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="9" fill="${C.panel}" opacity="0.6"/></pattern></defs>`,
  );
}
