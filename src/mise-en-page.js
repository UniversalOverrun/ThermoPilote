// Dessine en SVG le HTML de la page web, sans navigateur : seulement les balises et les classes qu'elle utilise.
// Les tailles et les écarts sont ceux du style de web/index.html.
import { textWidth } from './police.js';
import { say as speak } from './traduction.js';

const DARK = {
  bg: '#0c1a1e',
  ink: '#e9f1f2',
  mut: '#a3b8bd',
  line: '#2d444b',
  soft: '#142a30',
  top: '#08252c',
  hot: '#ff8a55',
  hotbg: '#b83a0b',
  card: '#12252b',
  ok: '#6fd3a2',
  err: '#ff8b98',
};
const LIGHT = {
  bg: '#ffffff',
  ink: '#10262c',
  mut: '#4d636a',
  line: '#cbd6d9',
  soft: '#edf3f3',
  top: '#12414b',
  hot: '#c63d0a',
  hotbg: '#c63d0a',
  card: '#ffffff',
  ok: '#19704a',
  err: '#b3172b',
};
export const colorsOf = (theme) => (theme === 'clair' ? LIGHT : DARK);

const r1 = (v) => Math.round(v * 10) / 10;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const decode = (text) =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) =>
    code ? String.fromCodePoint(Number(code)) : (NAMED[name] ?? all),
  );
const encode = (text) =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\u202f]/g, '\u00a0');

const VOID = new Set(['br', 'input', 'img', 'hr']);
const TAG =
  /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>/g;

/** Arbre du HTML. Un <svg> reste tel quel, en une seule feuille. */
export function parse(html) {
  const root = { tag: 'root', kids: [], attrs: {}, cls: new Set(), style: {} };
  const open = [root];
  let at = 0;
  const say = (text) => {
    if (text) open.at(-1).kids.push({ text: speak(decode(text)) });
  };
  TAG.lastIndex = 0;
  for (let m = TAG.exec(html); m; m = TAG.exec(html)) {
    say(html.slice(at, m.index));
    at = TAG.lastIndex;
    const [, close, name, raw, self] = m;
    if (!name) continue;
    const tag = name.toLowerCase();
    if (close) {
      const k = open.findLastIndex((n) => n.tag === tag);
      if (k > 0) open.length = k;
      continue;
    }
    const attrs = {};
    for (const [, key, a, b, c] of raw.matchAll(
      /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
    ))
      attrs[key] = decode(a ?? b ?? c ?? '');
    const style = Object.fromEntries(
      (attrs.style ?? '')
        .split(';')
        .filter((s) => s.includes(':'))
        .map((s) => [s.slice(0, s.indexOf(':')).trim(), s.slice(s.indexOf(':') + 1).trim()]),
    );
    const cls = new Set((attrs.class ?? '').split(/\s+/).filter(Boolean));
    const node = { tag, attrs, style, cls, kids: [] };
    open.at(-1).kids.push(node);
    if (tag === 'svg') {
      const end = html.indexOf('</svg>', at);
      node.svg = html.slice(m.index, end + 6);
      at = end + 6;
      TAG.lastIndex = at;
    } else if (!self && !VOID.has(tag)) open.push(node);
  }
  say(html.slice(at));
  return root;
}

const INLINE = new Set(['b', 'small', 'span', 'output', 'a', 'em', 'i', 'br', 'legend']);
const ATOM = new Set(['button', 'input', 'select', 'progress']);
const isText = (n) => n.text !== undefined;
const has = (n, c) => Boolean(n.cls?.has(c));
const hidden = (n) =>
  'hidden' in (n.attrs ?? {}) || n.tag === 'template' || n.tag === 'script' || has(n, 'list');
/** Posé dans une ligne de texte : un texte, un bouton, un champ. */
const own0 = (n) => n.kids.filter((k) => !hidden(k));
const isInline = (n) =>
  isText(n) ||
  ATOM.has(n.tag) ||
  has(n, 'dot') ||
  (INLINE.has(n.tag) &&
    !['row', 'st', 'unit', 'combo', 'graph', 'note', 'track'].some((c) => has(n, c)) &&
    n.kids.every((k) => hidden(k) || isInline(k)));
const isRow = (n) =>
  ['row', 'sub', 'unit'].some((c) => has(n, c)) || (n.tag === 'label' && has(n, 'c'));

const move = (ops, dx, dy) => ops.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy }));
const empty = { w: 0, h: 0, ops: [] };

/** Mesure et place tout. Rend { w, h, ops } : chaque op a sa place, sa hauteur et son dessin. */
export function layout(
  tree,
  width,
  { theme, scale = 0.92, tall = Infinity, plan = tall, small = false } = {},
) {
  const C = colorsOf(theme);
  // Sur un petit écran : boutons, champs et vides moins hauts, pour garder de la place au texte.
  const H = small ? 30 : 44;
  const INK = (H - 24) / 2;
  const SIDE = small ? 10 : 18;
  const tight = (v) => (small ? Math.round(v * 0.4) : v);
  const base = { size: 16, bold: false, color: C.ink, in: null };
  const box = (x, y, w, h, { fill = 'none', line = null, round = 8, solid = true, id } = {}) => ({
    x,
    y,
    h,
    solid,
    id,
    draw: (X, Y) =>
      `<rect x="${r1(X)}" y="${r1(Y)}" width="${r1(Math.max(0, w))}" height="${r1(h)}" rx="${round}" fill="${fill}"${line ? ` stroke="${line}"` : ''}/>`,
  });
  const word = (text, css) => {
    const size = css.size * scale;
    return {
      w: textWidth(text, size, css.bold),
      css,
      h: css.size * 1.5,
      gap: textWidth(' ', size, css.bold),
      ops: [
        {
          x: 0,
          y: 0,
          h: css.size * 1.5,
          solid: true,
          text,
          draw: (X, Y) =>
            `<text x="${r1(X)}" y="${r1(Y + css.size * 1.08)}" font-size="${r1(size)}"${css.bold ? ' font-weight="700"' : ''} fill="${css.color}">${encode(text)}</text>`,
        },
      ],
    };
  };
  const inherit = (n, css) => {
    const next = { ...css, in: n };
    if (n.tag === 'b' || n.tag === 'th') next.bold = true;
    if (n.tag === 'th' && small) next.size = 11;
    if (n.tag === 'h2') Object.assign(next, { size: small ? 20 : 28, bold: true });
    if (n.tag === 'h3') Object.assign(next, { size: small ? 16 : 18, bold: true });
    if (n.tag === 'small') Object.assign(next, { size: 14, color: C.mut });
    if (has(n, 'mut')) Object.assign(next, { size: 14, color: C.mut });
    if (has(n, 'err')) Object.assign(next, { color: C.err, bold: true });
    if (has(n, 'hm')) next.size = 13;
    return next;
  };

  /** Un champ : son cadre et sa valeur, coupée si elle dépasse. */
  const field = (text, w, css, { chevron = false } = {}) => {
    const size = 16;
    let shown = text;
    const edge = small ? 5 : 10;
    const room = w - 2 * edge - (chevron ? 24 : 0);
    while (shown.length > 1 && textWidth(shown, size * scale) > room)
      shown = `${shown.replace(/…$/, '').slice(0, -1)}…`;
    const label = word(shown, { ...css, size, bold: false, color: C.ink });
    return {
      w,
      h: H,
      ops: [
        box(0, 0, w, H, { fill: C.card, line: C.line }),
        ...move(label.ops, edge, INK),
        ...(chevron
          ? [
              {
                x: w - 22,
                y: H / 2 - 3,
                h: 8,
                draw: (X, Y) =>
                  `<path d="M${r1(X)} ${r1(Y)}l5 5 5-5" fill="none" stroke="${C.ink}" stroke-width="2"/>`,
              },
            ]
          : []),
      ],
    };
  };
  const plainText = (n) => (isText(n) ? n.text : n.kids.map(plainText).join(''));
  const atom = (n, css, max) => whole(control(n, css, max));
  const control = (n, css, max) => {
    const { attrs } = n;
    if (n.tag === 'button') {
      const on = attrs['aria-pressed'] === 'true';
      const hot = has(n, 'hot');
      const color = on || hot ? '#ffffff' : C.ink;
      const label = word(plainText(n).trim(), { ...css, size: 16, bold: false, color });
      const fill = hot ? C.hotbg : on ? C.top : C.card;
      const w = label.w + (small ? 18 : 30);
      return {
        w,
        h: H,
        ops: [
          box(0, 0, w, H, { fill, line: hot ? fill : on ? C.top : C.line }),
          ...move(label.ops, small ? 9 : 15, INK),
        ],
      };
    }
    if (n.tag === 'select') {
      const all = n.kids.flatMap((k) => (k.tag === 'optgroup' ? k.kids : [k]));
      const list = all.filter((k) => k.tag === 'option');
      const chosen = list.find((o) => 'selected' in o.attrs) ?? list[0];
      const wide = Math.max(60, ...list.map((o) => textWidth(plainText(o), 16 * scale)));
      const full = css.in?.tag === 'label';
      const w = Math.min(max, full && Number.isFinite(max) ? max : wide + 46);
      return field(chosen ? plainText(chosen).trim() : '', w, css, { chevron: true });
    }
    if (n.tag === 'progress') {
      const share = Number(attrs.value ?? 0) / Number(attrs.max ?? 1);
      const w = Math.min(max, 200);
      return {
        w,
        h: 12,
        ops: [
          box(0, 1, w, 10, { fill: C.line, round: 5 }),
          box(0, 1, w * share, 10, { fill: C.ok, round: 5 }),
        ],
      };
    }
    if (attrs.type === 'checkbox') {
      const on = 'checked' in attrs;
      return {
        w: 22,
        h: 22,
        ops: [
          box(0, 0, 22, 22, { fill: on ? C.hot : C.card, line: on ? C.hot : C.mut, round: 4 }),
          ...(on
            ? [
                {
                  x: 5,
                  y: 5,
                  h: 12,
                  draw: (X, Y) =>
                    `<path d="M${r1(X)} ${r1(Y + 6)}l4 5 8-10" fill="none" stroke="${C.bg}" stroke-width="3"/>`,
                },
              ]
            : []),
        ],
      };
    }
    if (attrs.type === 'range') {
      const share =
        (Number(attrs.value) - Number(attrs.min)) / (Number(attrs.max) - Number(attrs.min));
      const w = Number.isFinite(max) ? max : 200;
      return {
        w,
        h: 32,
        ops: [
          box(0, 13, w, 6, { fill: C.line, round: 3 }),
          box(0, 13, w * share, 6, { fill: C.hot, round: 3 }),
          box((w - 18) * share, 7, 18, 18, { fill: C.hot, round: 9 }),
        ],
      };
    }
    if (attrs.type === 'submit') return empty;
    if (attrs.type === 'file') return field('Choisir un fichier', Math.min(max, 260), css);
    let text = attrs.value ?? '';
    if (attrs.type === 'date') text = text.split('-').reverse().join('/');
    if (attrs.type === 'number') text = text.replace('.', ',');
    const inCell = css.in?.tag === 'td';
    const wide = { date: 150, time: 100, number: inCell ? 84 : 200 }[attrs.type] ?? 260;
    const own = parseFloat(n.style.width) || (attrs.type === 'number' && !inCell ? wide : 0);
    const full = ['combo', 'unit'].some((c) => has(css.in ?? {}, c)) || css.in?.tag === 'label';
    const w = Math.min(max, full && Number.isFinite(max) ? max : own || wide);
    return text || !attrs.placeholder
      ? field(text, w, css)
      : field(attrs.placeholder, w, { ...css, color: C.mut });
  };

  /** Une suite de mots, de boutons et de champs, à la ligne quand il le faut. */
  const tint = (color) => C[/^var\(--(\w+)\)$/.exec(color)?.[1]] ?? color;
  /** Une case de couleur, plus ou moins pâle. */
  const dab = (x, y, w, h, round, fill, opacity) => ({
    ...box(x, y, w, h, { fill, round }),
    draw: (X, Y) =>
      `<rect x="${r1(X)}" y="${r1(Y)}" width="${r1(w)}" height="${h}" rx="${round}" fill="${fill}" opacity="${opacity}"/>`,
  });
  const inline = (nodes, css, max) => {
    const items = [];
    let space = false;
    const walk = (n, now) => {
      if (isText(n)) {
        for (const part of n.text.split(/([ \n\t\r]+)/)) {
          if (!part) continue;
          if (/^[ \n\t\r]+$/.test(part)) space = true;
          else {
            items.push({ ...word(part, now), space });
            space = false;
          }
        }
      } else if (hidden(n)) return;
      else if (n.tag === 'br') {
        items.push({ br: true, h: now.size * 1.5 });
        space = false;
      } else if (has(n, 'dot')) {
        const fill = has(n, 'on') ? C.hot : has(n, 'good') ? C.ok : has(n, 'bad') ? C.err : C.mut;
        const { background, opacity = 1 } = n.style;
        const own = tint(background);
        const ops = own
          ? [dab(0, 0, 10, 10, 5, own, opacity)]
          : [box(0, 0, 10, 10, { fill, round: 5 })];
        items.push({ w: 18, h: 10, ops, space });
        space = false;
      } else if (ATOM.has(n.tag)) {
        items.push({ ...atom(n, now, max), space, gap: 5 });
        space = false;
      } else n.kids.forEach((k) => walk(k, inherit(n, now)));
    };
    nodes.forEach((n) => walk(n, css));
    const lines = [[]];
    let x = 0;
    for (const item of items) {
      if (item.br) {
        lines.at(-1).tall = item.h;
        lines.push([]);
        x = 0;
        continue;
      }
      const gap = x && item.space ? (item.gap ?? 5) : 0;
      if (x && x + gap + item.w > max + 0.5 && item.space) {
        lines.push([]);
        x = 0;
      }
      const at = x ? x + gap : 0;
      lines.at(-1).push({ ...item, x: at });
      x = at + item.w;
    }
    let y = 0;
    let wide = 0;
    const ops = [];
    for (const line of lines) {
      const h = Math.max(line.tall ?? 0, ...line.map((i) => i.h));
      if (!Number.isFinite(h)) continue;
      // Les mots d'un même style se suivent dans un seul texte : plus léger, et mieux espacé.
      for (let k = 0; k < line.length; k += 1) {
        const i = line[k];
        let ops1 = i.ops;
        if (i.css) {
          let text = i.ops[0].text;
          while (line[k + 1]?.css === i.css) {
            k += 1;
            text += `${line[k].space ? ' ' : ''}${line[k].ops[0].text}`;
          }
          ops1 = word(text, i.css).ops;
        }
        ops.push(...move(ops1, i.x, y + (h - i.h) / 2));
      }
      const last = line.at(-1);
      if (last) wide = Math.max(wide, last.x + last.w);
      y += h;
    }
    return { w: wide, h: y, ops };
  };

  const pieces = (n) => {
    const groups = [];
    for (const kid of n.kids) {
      if (!isText(kid) && hidden(kid)) continue;
      if (isInline(kid)) {
        // Le nom d'un champ est au-dessus de son champ.
        const field = n.tag === 'label' && ATOM.has(kid.tag);
        if (!field && Array.isArray(groups.at(-1))) groups.at(-1).push(kid);
        else groups.push([kid]);
      } else groups.push(kid);
    }
    return groups.filter(
      (g) => !Array.isArray(g) || g.some((k) => !isText(k) || /[^ \n\t\r]/.test(k.text)),
    );
  };
  const place = (part, css, max) =>
    Array.isArray(part) ? inline(part, css, max) : block(part, css, max);

  const stack = (parts, css, max, gap) => {
    let y = 0;
    let wide = 0;
    const ops = [];
    for (const part of parts) {
      const b = place(part, css, max);
      if (!b.h) continue;
      if (y) y += gap;
      ops.push(...move(b.ops, 0, y));
      y += b.h;
      wide = Math.max(wide, b.w);
    }
    return { w: wide, h: y, ops };
  };

  const columns = (parts, css, max, count, gap, shares = null, rowGap = gap) => {
    const total = shares?.reduce((a, b) => a + b, 0) ?? count;
    const wide = (k) => ((max - gap * (count - 1)) * (shares?.[k] ?? 1)) / total;
    let y = 0;
    const ops = [];
    for (let i = 0; i < parts.length; i += count) {
      let x = 0;
      let h = 0;
      parts.slice(i, i + count).forEach((part, k) => {
        const b = place(part, css, wide(k));
        ops.push(...move(b.ops, x, y));
        x += wide(k) + gap;
        h = Math.max(h, b.h);
      });
      y += h + rowGap;
    }
    return { w: max, h: Math.max(0, y - rowGap), ops };
  };

  /** Part de chaque élément d'une ligne : { grow, shrink, basis }. */
  const flexOf = (part, css, n, k, count) => {
    const one = Array.isArray(part) && part.filter((p) => !isText(p) || p.text.trim()).length === 1;
    const el = Array.isArray(part) ? (one ? part.find((p) => !isText(p)) : null) : part;
    const natural = () => place(part, css, Infinity).w;
    const [g, s, b] = (el?.style?.flex ?? '').split(/\s+/);
    if (b) return { grow: Number(g), shrink: Number(s), basis: parseFloat(b) || natural() };
    if (has(n, 'unit') && el?.tag === 'input') return { grow: 1, shrink: 1, basis: 80 };
    if (n.in === 'calc' && k === count - 1)
      return { grow: 0, shrink: 0, basis: natural(), most: 0.5 };
    if (n.in === 'now' && k === count - 1) return { grow: 0, shrink: 0, basis: null, most: 0.34 };
    if (n.in === 'key' && el?.tag === 'span') return { grow: 1, shrink: 1, basis: natural() };
    if (n.in === 'fold' && el?.tag === 'span') return { grow: 1, shrink: 1, basis: 0 };
    if (el && has(el, 'combo')) return { grow: 1, shrink: 1, basis: 260 };
    return { grow: 0, shrink: el && ATOM.has(el.tag) ? 0 : 1, basis: natural() };
  };
  const row = (n, css, max, { gap = 12, wrap = true, spread = false, top = false } = {}) => {
    // Dans une ligne, chaque élément est une case à part ; un texte seul aussi.
    const parts = n.kids
      .filter((k) => (isText(k) ? /[^ \n\t\r]/.test(k.text) : !hidden(k)))
      .map((k) => (isInline(k) && !(n.in === 'now' && k.tag === 'span') ? [k] : k));
    const sized = parts.map((part, k) => {
      const f = flexOf(part, css, n, k, parts.length);
      const most = (f.most ?? 1) * max;
      return { part, ...f, basis: Math.min(f.basis ?? most, most) };
    });
    const lines = [[]];
    let used = 0;
    for (const item of sized) {
      const basis = Math.min(item.basis, max);
      if (wrap && lines.at(-1).length && used + gap + basis > max + 0.5) {
        lines.push([]);
        used = 0;
      }
      used += (lines.at(-1).length ? gap : 0) + basis;
      lines.at(-1).push(item);
    }
    let y = 0;
    let wide = 0;
    const ops = [];
    for (const line of lines) {
      const space = gap * (line.length - 1);
      const sum = line.reduce((t, i) => t + i.basis, 0);
      const free = max - space - sum;
      const grow = line.reduce((t, i) => t + i.grow, 0);
      const give = line.reduce((t, i) => t + i.shrink * i.basis, 0);
      const boxes = line.map((i) => {
        let w = i.basis;
        if (free < 0 && give) w += (free * i.shrink * i.basis) / give;
        else if (free > 0 && grow && Number.isFinite(free)) w += (free * i.grow) / grow;
        const b = place(i.part, css, Math.max(20, w + 0.5));
        return { ...b, room: i.grow || i.most === 0.34 ? w : Math.min(w, Math.max(b.w, 0)), i };
      });
      const h = Math.max(0, ...boxes.map((b) => b.h));
      const full = boxes.reduce((t, b) => t + b.room, 0) + space;
      const extra =
        spread && line.length > 1 && Number.isFinite(max) ? (max - full) / (line.length - 1) : 0;
      let x = 0;
      boxes.forEach((b, k) => {
        const right = (n.in === 'calc' || n.in === 'now') && k === boxes.length - 1;
        const shift = right ? b.room - b.w : 0;
        ops.push(...move(b.ops, x + Math.max(0, shift), y + (top ? 0 : (h - b.h) / 2)));
        x += b.room + gap + Math.max(0, extra);
      });
      wide = Math.max(wide, x - gap - Math.max(0, extra));
      y += h + gap;
    }
    return { w: wide, h: Math.max(0, y - gap), ops };
  };

  const pad = (b, [top, side, bottom = top], max, paint = {}) => {
    const w = Number.isFinite(max) ? max : b.w + 2 * side;
    const h = b.h + top + bottom;
    return {
      w,
      h,
      ops: [
        ...(paint.fill || paint.line ? [box(0, 0, w, h, { ...paint, solid: false })] : []),
        ...move(b.ops, side, top),
      ],
    };
  };
  const under = (b, max, y = b.h) => ({
    ...b,
    ops: [
      ...b.ops,
      {
        x: 0,
        y,
        h: 0,
        draw: (X, Y) =>
          `<path d="M${r1(X)} ${r1(Y)}h${r1(Number.isFinite(max) ? max : b.w)}" stroke="${C.line}"/>`,
      },
    ],
  });

  /** Éléments qui restent ensemble dans un écran, s'ils y tiennent. */
  const whole = (b, h = b.h) =>
    h >= tall / 2
      ? b
      : { ...b, ops: b.ops.map((o) => ({ ...o, solid: true, group: h, within: o.y })) };

  /** Un dessin déjà fait : la maison, un graphique, le plan. */
  let drawn = 0;
  const picture = (svg, max) => {
    const room = Number.isFinite(max) ? max : 600;
    const [, , vw, vh] = (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '0 0 16 9')
      .split(/[\s,]+/)
      .map(Number);
    // Toujours entier dans un écran, quitte à être moins large.
    const h = Math.min((room * vh) / vw, /^<svg id="plan"/.test(svg) ? plan : tall);
    const w = (h * vw) / vh;
    drawn += 1;
    const own = `d${drawn}-`;
    const inner = svg
      .replace(/^<svg[^>]*>/, '')
      .replace(/<\/svg>$/, '')
      .replace(/ data-open(?= )/g, '')
      .replace(/\bid="/g, `id="${own}`)
      .replace(/url\(#/g, `url(#${own}`)
      .replace(/href="#/g, `href="#${own}`)
      .replace(/var\(--(\w+)\)/g, (all, name) => C[name] ?? C.ink);
    return {
      w: room,
      h,
      ops: [
        {
          x: (room - w) / 2,
          y: 0,
          w,
          h,
          solid: true,
          draw: (X, Y) =>
            `<svg x="${r1(X)}" y="${r1(Y)}" width="${r1(w)}" height="${r1(h)}" viewBox="0 0 ${vw} ${vh}">${inner}</svg>`,
        },
      ],
    };
  };

  const table = (n, css, max) => {
    const rows = n.kids
      .flatMap((k) => (k.tag === 'tr' ? [k] : (k.kids ?? [])))
      .filter((k) => k.tag);
    const count = Math.max(1, ...rows.map((r) => r.kids.filter((k) => k.tag).length));
    // Petit écran : les noms gardent assez de place, à côté de colonnes de chiffres étroites.
    const first = small ? Math.max(80, max / count) : max / count;
    const wide = (k) => (k ? (max - first) / (count - 1) : first);
    const left = (k) => (k ? first + (k - 1) * wide(k) : 0);
    let y = 0;
    const ops = [];
    for (const line of rows) {
      const cells = line.kids.filter((k) => k.tag);
      const made = cells.map((c) =>
        stack(
          pieces(c),
          inherit(c, { ...css, in: c, size: small ? 13 : css.size }),
          wide(cells.indexOf(c)) - 12,
          0,
        ),
      );
      const h = Math.max(...made.map((b) => b.h)) + 16;
      made.forEach((b, k) => ops.push(...move(b.ops, left(k) + 6, y + (h - b.h) / 2)));
      y += h;
      ops.push(...under({ h: 0, ops: [] }, max, y).ops);
    }
    return { w: max, h: y, ops };
  };

  /** Habitudes : une case par heure et par jour. */
  const heat = (n, css, max) => {
    const wide = (max - 36 - 48) / 24;
    const ops = [];
    let y = 0;
    const cells = n.kids.filter((k) => k.tag);
    for (let i = 0; i < cells.length; i += 25) {
      const h = i ? 26 : 20;
      cells.slice(i, i + 25).forEach((cell, k) => {
        const x = k ? 38 + (k - 1) * (wide + 2) : 0;
        if (cell.tag === 'i')
          ops.push(
            dab(x, y, wide, h, 3, tint(cell.style.background) ?? C.hotbg, cell.style.opacity),
          );
        else ops.push(...move(inline(cell.kids, css, Infinity).ops, x, y));
      });
      y += h + 2;
    }
    return { w: max, h: y, ops };
  };

  const bar = (n, css, max) => {
    let x = 0;
    const ops = [box(0, 0, max, 52, { fill: C.soft, line: C.line })];
    for (const part of n.kids.filter((k) => k.tag)) {
      const w = (max * parseFloat(part.style.width || 0)) / 100;
      if (w > 1) {
        ops.push(box(x, 1, w - 2, 50, { fill: part.style.background, round: 3 }));
        const label = word(plainText(part), { ...css, size: 13, bold: true, color: '#08161a' });
        if (label.w + 12 < w) ops.push(...move(label.ops, x + (w - label.w) / 2, 16));
      }
      x += w;
    }
    return { w: max, h: 52, ops };
  };

  const fold = (n, css, max) => {
    const [head, body] = n.kids.filter((k) => k.tag);
    const open = head.attrs['aria-expanded'] === 'true';
    const title = block(
      head.kids.find((k) => k.tag === 'span'),
      css,
      max - 70,
    );
    const ops = [
      ...move(title.ops, 18, 14),
      {
        x: max - 32,
        y: 14 + title.h / 2 - 3,
        h: 8,
        draw: (X, Y) =>
          `<path d="M${r1(X)} ${r1(Y + (open ? 6 : 0))}l6 ${open ? -6 : 6} 6 ${open ? 6 : -6}" fill="none" stroke="${C.ink}" stroke-width="2"/>`,
      },
    ];
    let h = title.h + 28;
    if (body) {
      const inside = block(body, { ...css, fold: true }, max - 36);
      ops.push(...move(inside.ops, 18, h + 4));
      h += inside.h + 22;
    }
    return {
      w: max,
      h,
      ops: [
        { ...box(0, 0, max, h, { fill: C.soft, round: 10, solid: false }), id: head.attrs.id },
        ...ops,
      ],
    };
  };

  function block(n, from, max) {
    const b = draw(n, from, max);
    // Repère pour ouvrir l'écran à cet endroit.
    return ['view', 'sheet', 'programme'].includes(n.attrs.id)
      ? { ...b, ops: [{ x: 0, y: 0, h: b.h, id: n.attrs.id, draw: () => '' }, ...b.ops] }
      : b;
  }
  function draw(n, from, max) {
    if (hidden(n)) return empty;
    if (n.svg) {
      const b = picture(n.svg, max);
      if (n.attrs.id !== 'plan') return b;
      return {
        ...b,
        ops: [box(0, 0, max, b.h, { fill: C.soft, round: 10, solid: false }), ...b.ops],
      };
    }
    const css = inherit(n, from);
    const narrow = max < 760;
    if (ATOM.has(n.tag)) return atom(n, from, max);
    if (has(n, 'hm')) return heat(n, css, max);
    if (has(n, 'bar')) return bar(n, css, max);
    if (n.tag === 'table') return table(n, css, max);
    if (has(n, 'fold')) return fold(n, css, max);
    if (has(n, 'track')) {
      const share = parseFloat(n.kids.find((k) => k.tag)?.style.width) || 0;
      return {
        w: max,
        h: 10,
        ops: [
          box(0, 0, max, 10, { fill: C.line, round: 5 }),
          box(0, 0, (max * share) / 100, 10, { fill: C.ok, round: 5 }),
        ],
      };
    }
    if (has(n, 'combo'))
      return atom(
        n.kids.find((k) => k.tag === 'input'),
        css,
        max,
      );
    const parts = pieces(n);
    if (has(n, 'two')) {
      return narrow ? stack(parts, css, max, 28) : columns(parts, css, max, 2, 28, [1.9, 1]);
    }
    // Un titre reste avec le début de ce qu'il annonce ; un paragraphe ne se coupe pas.
    if (/^(h2|h3|p)$/.test(n.tag)) {
      const b = stack(parts, css, n.tag === 'p' ? Math.min(max, 640) : max, 0);
      return whole(b, n.tag === 'p' ? b.h : b.h + (small ? 44 : 90));
    }
    // Ce que fait chaque appareil : l'explication va à la ligne.
    if (n.tag === 'span' && from.now)
      return stack(
        [
          own0(n).filter((k) => k.tag !== 'small'),
          ...own0(n)
            .filter((k) => k.tag === 'small')
            .map((k) => [k]),
        ],
        css,
        max,
        0,
      );
    const auto = (min, gap) => Math.max(1, Math.floor((max + gap) / (min + gap)));
    const own = n.kids.filter((k) => k.tag && !hidden(k));
    if (has(n, 'half')) return columns(own, css, max, Math.min(own.length, auto(320, 28)), 28);
    if (has(n, 'looks')) return columns(own, css, max, Math.min(own.length, auto(220, 14)), 14);
    if (has(n, 'lessons')) return columns(own, css, max, auto(330, 16), 16);
    if (has(n, 'key'))
      return columns(
        own.map((k) => ({ ...k, in: 'key' })),
        css,
        max,
        auto(280, 28),
        28,
        null,
        4,
      );
    if (has(n, 'calc') || has(n, 'now')) {
      const where = has(n, 'calc') ? 'calc' : 'now';
      return stack(
        own.map((k) => ({ ...k, in: where })),
        css,
        max,
        0,
      );
    }
    if (n.in === 'key') {
      const [dot, ...rest] = own;
      const line = row({ ...n, kids: rest, in: 'key' }, css, max - 24, { gap: 10, wrap: false });
      return {
        w: max,
        h: line.h,
        ops: [
          box(0, line.h / 2 - 7, 14, 14, { fill: dot.style.background, round: 4 }),
          ...move(line.ops, 24, 0),
        ],
      };
    }
    if (n.in === 'calc') {
      const line = row(n, css, max, { wrap: false, spread: true, top: true });
      return under({ ...pad(line, [tight(8), 0], max) }, max, 0);
    }
    if (n.tag === 'li' && has(n, 'l')) {
      const top = n.style['align-items'] === 'start';
      const line = row(n, { ...css, now: n.in === 'now' }, max, {
        spread: true,
        top,
        wrap: n.in !== 'now',
      });
      return whole(under(pad(line, [tight(10), 0], max), max));
    }
    if (n.tag === 'button' || isRow(n)) {
      const b = row(n, css, max, {
        gap: has(n, 'sub') ? 6 : has(n, 'unit') ? 8 : n.tag === 'label' ? 10 : small ? 6 : 12,
        wrap: !has(n, 'unit') && n.tag !== 'label' && n.style['flex-wrap'] !== 'nowrap',
        spread: has(n, 'sp'),
      });
      const tall = n.tag === 'label' ? Math.max(H, b.h) : b.h;
      return { ...b, h: tall, ops: move(b.ops, 0, (tall - b.h) / 2) };
    }
    const gap = tight(
      has(n, 'st') || n.tag === 'form'
        ? has(n, 't')
          ? 6
          : 14
        : n.tag === 'root'
          ? 24
          : n.tag === 'label'
            ? 4
            : has(n, 'folds')
              ? 10
              : 0,
    );
    // Dans un `.st`, chaque élément a sa ligne ; ailleurs, le texte se suit.
    const each =
      gap && n.tag !== 'root' ? own.length && n.kids.every((k) => k.tag || !k.text.trim()) : false;
    const list = each ? own.map((k) => (isInline(k) ? [k] : k)) : parts;
    if (has(n, 'side') && !from.fold)
      return pad(stack(list, css, max - 2 * SIDE, gap), [SIDE, SIDE], max, {
        fill: C.soft,
        round: 10,
      });
    if (has(n, 'note'))
      return pad(stack(list, css, max - 2 * SIDE, gap), [tight(14), SIDE], max, {
        fill: C.soft,
        round: 10,
      });
    if (has(n, 'graph')) {
      const wide = Math.min(max, parseFloat(n.style['max-width']) || max);
      const b = stack(list, css, wide, 0);
      // Dessin réduit pour tenir dans l'écran : le fond garde sa largeur à lui, et reste avec le dessin.
      const [only] = b.ops.length === 1 ? b.ops : [];
      const own = only?.w ? Math.min(wide, only.w) : wide;
      return whole({
        w: own,
        h: b.h,
        ops: [
          box(0, 0, own, b.h, { fill: C.soft, round: 10, solid: false }),
          ...(only?.w ? [{ ...only, x: 0 }] : b.ops),
        ],
      });
    }
    if (n.attrs.id === 'view') {
      const b = stack(list, css, max, 0);
      return {
        ...b,
        ops: [box(0, 0, max, b.h, { fill: C.soft, round: 10, solid: false }), ...b.ops],
      };
    }
    if (n.style.padding === '12px 0')
      return under(pad(stack(list, css, max, gap), [12, 0], max), max);
    if (/^1px/.test(n.style['border-top'] ?? ''))
      return under(pad(stack(list, css, max, gap), [12, 0, 0], max), max, 0);
    if (/^1px/.test(n.style['border-bottom'] ?? ''))
      return under(pad(stack(list, css, max, gap), [0, 0, 12], max), max);
    const b = stack(list, css, max, gap);
    return n.tag === 'label' ? whole(b) : b;
  }

  return block(tree, base, width);
}

// Place d'un élément, ou du groupe dont on ne le sépare pas.
const spanOf = (o) => (o.group ? { y: o.y - o.within, h: o.group } : o);

/**
 * La page en écrans d'au plus `tall` : [{ top, end }]. Un élément qui ne tient pas en entier attend l'écran suivant,
 * qui commence à sa hauteur : rien n'est tranché ni perdu.
 */
export function cuts({ h, ops }, tall) {
  const spans = ops.filter((o) => o.solid && o.h > 0).map(spanOf);
  const list = [];
  for (let top = 0; ;) {
    const end = top + tall;
    const part = { top, end, next: Infinity };
    list.push(part);
    if (h <= end + 1) return list;
    const late = spans.filter(
      (o) => o.h <= tall && o.y > top && o.y < end && o.y + o.h > end + 0.5,
    );
    top = Math.max(top + 40, Math.min(end, ...late.map((o) => o.y)));
    part.next = top;
  }
}
/** Ce qui se voit dans un écran : les éléments entiers, et le morceau des fonds. La suite d'un titre l'attend. */
export const visible = ({ ops }, { top, end, next }, tall) =>
  ops.filter((o) => {
    const { y, h } = spanOf(o);
    return o.solid && h <= tall
      ? y >= top - 0.5 && y < next - 0.5 && y + h <= end + 0.5
      : o.y < end && o.y + Math.max(o.h, 1) > top;
  });
