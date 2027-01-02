// Carte « Toute l'interface » : les onglets de la page web, un par un, en images. Gladys n'affiche pas de page web
// dans une carte. Le contenu vient du code de web/index.html, lancé ici : il reste donc le même des deux côtés.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { graphSvg, viewSvg } from './dessins.js';
import { toPng } from './image.js';
import { colorsOf, cuts, layout, parse, visible } from './mise-en-page.js';
import { textWidth } from './police.js';
import { lookFor } from './styles.js';

const PAGE = new URL('../web/index.html', import.meta.url);
const SIZES = {
  // Largeur et hauteur de l'écran imité, hauteur de l'en-tête.
  normal: { width: 1280, height: 720, edge: 38, top: 116 },
  // Gros texte : presque deux fois plus grand, sans rien retirer. Le titre de la page passe dans l'en-tête.
  grand: { width: 720, height: 405, edge: 14, top: 30, big: true },
  // Un morceau de la page par carte, les cartes l'une sous l'autre : aucun en-tête à répéter.
  suite: { width: 560, height: 315, edge: 14, top: 0, big: true },
};
const MAX_BYTES = 290e3; // Gladys refuse une image de plus de 300 Ko

let page = null;
/** Le code de la page, prêt à donner le contenu d'un onglet. Il ne voit ni le réseau ni le disque. */
function load() {
  const html = readFileSync(PAGE, 'utf8');
  const code = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  const places = {};
  const element = () => ({ dataset: {}, style: {}, classList: { add() {}, remove() {} } });
  const context = vm.createContext({
    document: {
      querySelector: (name) => (places[name] ??= element()),
      getElementById: () => null,
      addEventListener() {},
      body: element(),
    },
    setTimeout() {},
    clearTimeout() {},
    setInterval() {},
    clearInterval() {},
    innerWidth: 1280,
    input: {},
  });
  const end = code.lastIndexOf('start();');
  vm.runInContext(
    `${code.slice(0, end)}
    globalThis.show = () => {
      D = JSON.parse(input.state);
      S = D.house;
      rev = D.rev;
      const pictures = (of) => new Proxy({}, { get: (_, id) => of(id) || '<p>Pas encore assez de mesures.</p>' });
      V = { still: true, level: 0, tool: 'select', sel: null, ...input.view };
      V.graphs = pictures((id) => input.graph(id, { all: V.all, programme: V.day }[id] ?? V.graph));
      V.looks = pictures(input.look);
      head();
      return { html: content(), state: $('#state').textContent, badge: $('#obs').textContent, faults: D.live?.faults.length };
    };
    globalThis.lists = { TABS, ALL, GRAPHS };`,
    context,
    { filename: 'web/index.html', timeout: 5000 },
  );
  // Copiées : des listes ordinaires, pas celles du monde à part où tourne la page.
  context.lists = JSON.parse(JSON.stringify(context.lists));
  return context;
}
const web = () => (page ??= load());

/** Onglets et graphiques de la page : [[clé, nom]]. */
export const tabs = () => web().lists.TABS;
export const graphs = () => ({ all: web().lists.ALL, one: web().lists.GRAPHS });

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const write = (x, y, text, size, fill, { bold = false, max = Infinity } = {}) => {
  let shown = text;
  while (shown.length > 1 && textWidth(shown, size, bold) > max)
    shown = `${shown.replace(/…$/, '').slice(0, -1)}…`;
  return `<text x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ''} fill="${fill}">${escape(shown)}</text>`;
};

/** L'en-tête, toujours visible : titre, état de la maison et onglets. */
function header({ state, badge, faults, title }, tab, size, C) {
  const { width, edge, top } = size;
  if (!top) return '';
  const parts = [`<rect width="${width}" height="${top}" fill="${C.top}"/>`];
  const flag = textWidth(badge, 13, true) + 22;
  if (size.big) {
    const k = tabs().findIndex(([key]) => key === tab);
    const own = tabs()[k][1];
    const name = title || own;
    const more = name.startsWith(own) ? `onglet ${k + 1} sur ${tabs().length}` : own;
    const room = width - 2 * edge - 60 - textWidth(more, 12) - 12;
    return `${parts[0]}${write(edge, 21, name, 16, '#ffffff', { bold: true, max: room })}${write(
      edge + Math.min(room, textWidth(name, 16, true)) + 12,
      21,
      more,
      12,
      '#c6dadd',
    )}`;
  }
  parts.push(
    write(edge, 36, 'Thermopilote', 23, '#ffffff', { bold: true }),
    write(edge, 58, state, 13, '#c6dadd', { max: width - 2 * edge - flag - 20 }),
    `<rect x="${width - edge - flag}" y="24" width="${flag}" height="28" rx="14" fill="${C.ok}"/>`,
    write(width - edge - flag + 11, 43, badge, 13, C.bg, { bold: true }),
  );
  const size1 = 14;
  const names = tabs().map(([key, name]) => {
    const text = key === 'journal' && faults ? `${name} (${faults})` : name;
    const on = key === tab;
    return { on, text, w: textWidth(text, size1, on) + 24 };
  });
  const full = names.reduce((t, n) => t + n.w + 2, 0);
  const room = width - 2 * edge;
  const before = names
    .slice(
      0,
      names.findIndex((n) => n.on),
    )
    .reduce((t, n) => t + n.w + 2, 0);
  const own = names.find((n) => n.on);
  // Trop d'onglets pour la largeur : la ligne glisse, l'onglet ouvert au milieu.
  const slide = Math.max(0, Math.min(full - room, before + own.w / 2 - room / 2));
  let x = edge - slide;
  const row = [];
  for (const { on, text, w } of names) {
    if (on)
      row.push(
        `<path d="M${x} ${top}v-34a8 8 0 0 1 8-8h${w - 16}a8 8 0 0 1 8 8v34z" fill="${C.bg}"/>`,
      );
    row.push(write(x + 12, top - 16, text, size1, on ? C.ink : '#d5e5e7', { bold: on }));
    x += w + 2;
  }
  return parts.join('') + row.join('');
}

/**
 * Un écran de l'interface : { svg, page, pages }. `view` : onglet, pièce, graphiques, partie ouverte.
 * Une page longue est découpée en écrans, sans couper un texte ni un dessin. Sans `page` : le premier écran, ou celui
 * de la partie ouverte (`part`). `skip` : écrans passés en plus, pour une suite de cartes ; svg est null après la fin.
 */
export function screen(state, { view, page: wanted = null, part, skip = 0, size: name, theme }) {
  const size = SIZES[name] ?? SIZES.normal;
  const { big } = size;
  const C = colorsOf(theme);
  // Un style clair dans une carte sombre, ou l'inverse : les dessins prennent le style qui va avec la carte.
  const own = {
    ...state,
    config: { ...state.config, look: lookFor(state.config.look, theme !== 'clair') },
  };
  const context = web();
  context.innerWidth = size.width;
  context.input = {
    state: JSON.stringify(state),
    view: {
      ...view,
      svg:
        view.tab === 'vue'
          ? viewSvg(own, { turns: view.turns, level: view.floor ?? null, big })
          : undefined,
    },
    graph: (id, kind) => graphSvg(own, id, kind, big ? 'big' : false),
    look: (look) => viewSvg(state, { look }),
  };
  const shown = context.show();
  const gap = big ? 7 : 24;
  const tall = size.height - size.top - gap - (big ? 2 : 20);
  // Le titre est dans l'en-tête : il n'est pas écrit deux fois.
  if (big && size.top)
    shown.html = shown.html.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/, (_, inner) => {
      shown.title = inner
        .replace(/<[^>]+>/g, '')
        .replace(/&#(\d+);/g, (__, c) => String.fromCharCode(c))
        .trim();
      return '';
    });
  const made = layout(parse(shown.html), size.width - 2 * size.edge, {
    theme,
    small: Boolean(big),
    tall: tall - (big ? 1 : 160),
    // Le plan reste sous ses boutons, dans le même écran.
    ...(big ? {} : { plan: tall - 292 }),
  });
  const placeOf = (id) => (id ? (made.ops.find((o) => o.id === id)?.y ?? null) : null);
  /** Les écrans à partir d'une hauteur. */
  const cutsFrom = (y0) =>
    cuts({ h: made.h - y0, ops: made.ops.map((o) => ({ ...o, y: o.y - y0 })) }, tall).map((t) => ({
      top: t.top + y0,
      end: t.end + y0,
      next: t.next + y0,
    }));
  // Gros texte : au-dessus du dessin, il n'y a que des boutons, déjà sous l'image. Il vient donc en premier.
  let tops = cutsFrom((big && placeOf({ vue: 'view', temp: 'programme' }[view.tab])) || 0);
  const y0 = placeOf(part);
  let first = 0;
  if (y0 !== null) {
    // La partie ouverte commence en haut d'un écran.
    const before = tops.filter(({ top }) => top < y0 - 1);
    first = before.length;
    tops = [
      ...before.slice(0, -1),
      ...before.slice(-1).map((t) => ({ ...t, next: y0 })),
      ...cutsFrom(y0),
    ];
  }
  const at = Math.max(0, Math.min(tops.length - 1, wanted ?? first)) + skip;
  if (at >= tops.length) return { svg: null, page: at, pages: tops.length };
  const { top: start, end } = tops[at];
  // Comptées depuis le haut de l'écran : un texte ajouté plus haut dans la page ne change pas cette image.
  const body = visible(made, tops[at], tall)
    .map((o) => o.draw(o.x, o.y - start))
    .join('');
  const y = size.top + gap;
  const mark =
    tops.length > 1 && size.top
      ? write(
          size.width - size.edge - 30,
          big ? 21 : size.height - 6,
          `${at + 1}/${tops.length}`,
          12,
          big ? '#c6dadd' : C.mut,
        )
      : '';
  // Ce qui dépasse en haut et en bas est recouvert : une zone découpée (clipPath) faisait échouer certaines images.
  const low = Math.round((y + end - start + 1) * 10) / 10;
  const cover = (top, h) =>
    h > 0 ? `<rect y="${top}" width="${size.width}" height="${h}" fill="${C.bg}"/>` : '';
  const covers = cover(0, y - 1) + cover(low, size.height - low);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${size.height}" width="${size.width}" height="${size.height}" font-family="DejaVu Sans"><rect width="100%" height="100%" fill="${C.bg}"/><g transform="translate(${size.edge} ${y})">${body}</g>${covers}${header(shown, view.tab, size, C)}${mark}</svg>`;
  return { svg, page: at, pages: tops.length };
}

/** L'image, aussi nette que Gladys l'accepte. */
export async function sharp(svg) {
  // Mêmes nombres de points, quelle que soit la largeur imitée.
  const k = 1280 / Number(/viewBox="0 0 (\d+)/.exec(svg)[1]);
  const zooms = [1.75, 1.5, 1.25, 1].map((zoom) => zoom * k);
  for (const zoom of zooms) {
    const png = await toPng(svg, zoom);
    if (png.length <= MAX_BYTES || zoom === zooms.at(-1)) return png;
  }
}
