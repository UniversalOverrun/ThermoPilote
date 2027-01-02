// Cherche tous les textes montrés, dans le code et la page : ce que doivent contenir les fichiers de web/langues/.
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'acorn';

const ROOT = new URL('../', import.meta.url);
const read = (name) => readFileSync(new URL(name, ROOT), 'utf8');
const LOGS = /^(log|console|logger|observer\.log|trace)\b/;
const MOST = 24; // variantes gardées d'un même texte

/** Les morceaux d'un texte : chaînes, et { code } pour ce qui change. Une liste par variante ; null si ce n'en est pas un. */
function variants(node, src) {
  const hole = (n) => [[{ code: src.slice(n.start, n.end), node: n }]];
  const both = (a, b) => a.flatMap((x) => b.map((y) => [...x, ...y])).slice(0, MOST);
  if (node.type === 'Literal') return typeof node.value === 'string' ? [[node.value]] : null;
  if (node.type === 'TemplateLiteral')
    return node.quasis.reduce(
      (all, quasi, i) => {
        const next = both(all, [[quasi.value.cooked]]);
        const inside = node.expressions[i];
        return inside ? both(next, variants(inside, src) ?? hole(inside)) : next;
      },
      [[]],
    );
  const pair = (x, y) => {
    const [a, b] = [variants(x, src), variants(y, src)];
    return a || b ? [a ?? hole(x), b ?? hole(y)] : null;
  };
  if (node.type === 'ConditionalExpression') return pair(node.consequent, node.alternate)?.flat();
  if (node.type === 'LogicalExpression')
    return node.operator === '&&' ? variants(node.right, src) : pair(node.left, node.right)?.flat();
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const found = pair(node.left, node.right);
    return found && both(...found);
  }
  return null;
}

/** Le modèle d'un texte : « Repos encore {0} min ». */
function modelOf(parts) {
  let n = 0;
  return parts.map((p) => (typeof p === 'string' ? p : `{${n++}}`)).join('');
}
const tidy = (text) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[’ʼ]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
const renumber = (text) => {
  const order = [];
  return text.replace(/\{(\d+)\}/g, (_, n) => {
    if (!order.includes(n)) order.push(n);
    return `{${order.indexOf(n)}}`;
  });
};
/** Un texte pour des gens, et pas une clé, une couleur ou un tracé. */
function isText(text) {
  const bare = text.replace(/\{\d+\}/g, ' ').trim();
  if (!/\p{L}{2}/u.test(bare)) return false;
  if (
    /^[\w:.\-/#?=&%,]+$/.test(bare.replace(/\s/g, '')) &&
    !/^\p{Lu}?\p{Ll}+( \p{L}|$)/u.test(bare)
  )
    return false;
  if (/^[a-z][\w-]*$/.test(bare)) return 'maybe'; // un mot seul : souvent une clé
  return !/^(rgba?|url|translate|rotate|scale|matrix)\(|^[a-z-]+ [a-z-]+: |!important|^data-|^\[data|=>|^#/.test(
    bare,
  );
}

const KEYS = new Set(['type', 'parent', 'start', 'end', 'loc', 'raw', 'regex']);
export function collect() {
  const found = new Map(); // modèle français → où
  const pairs = new Map(); // modèle français → anglais déjà écrit dans le code
  const add = (raw, where, sure = false) => {
    const text = renumber(tidy(raw));
    const kind = isText(text);
    if (!kind || (kind === 'maybe' && !sure) || found.has(text)) return;
    found.set(text, where);
  };
  const addHtml = (model, where) => {
    for (const [, , value] of model.matchAll(/\b(title|placeholder|aria-label|alt)="([^"]*)"/g))
      add(value, where, true);
    for (const piece of model.replace(/<[^<>]*>/g, '\u0001').split('\u0001'))
      add(piece.replace(/^[^<]*>|<[^>]*$/g, ''), where, true);
  };
  const visit = (node, src, where, off = false) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach((n) => visit(n, src, where, off));
    if (!node.type) return;
    if (/^(Import|ExportAll)/.test(node.type)) return;
    const at = `${where}:${node.loc?.start.line}`;
    if (node.type === 'CallExpression') {
      const name = src.slice(node.callee.start, node.callee.end);
      if (LOGS.test(name)) return;
      if (name === 'T' && node.arguments.length === 2) {
        const [fr, en] = node.arguments;
        const [a, b] = [fr, en].map((n) =>
          variants(n.type === 'CallExpression' && n.arguments[0] ? n.arguments[0] : n, src),
        );
        for (const v of a ?? []) add(modelOf(v), at, true);
        if (a && b && a.length === b.length)
          a.forEach((v, i) => {
            const codes = v.filter((p) => p.code).map((p) => p.code.replace(/\.fr\b/, ''));
            const used = b[i].map((p) =>
              typeof p === 'string' ? p : codes.indexOf(p.code.replace(/\.en\b/, '')),
            );
            if (!used.includes(-1))
              pairs.set(
                tidy(modelOf(v)),
                used
                  .map((u) => (typeof u === 'string' ? u : `{${u}}`))
                  .join('')
                  .trim(),
              );
          });
        const inner = fr.type === 'CallExpression' ? fr.arguments[0] : fr;
        for (const v of a ?? []) v.filter((p) => p.node).forEach((p) => visit(p.node, src, where));
        if (!a) visit(inner, src, where);
        return;
      }
    }
    // Une comparaison n'est pas un affichage.
    if (node.type === 'BinaryExpression' && /^(===?|!==?|in)$/.test(node.operator)) return;
    if (node.type === 'SwitchCase') return visit(node.consequent, src, where);
    if (node.type === 'Property' && node.value.type === 'ObjectExpression') {
      const own = Object.fromEntries(node.value.properties.map((p) => [p.key?.name, p.value]));
      if (own.fr && own.en) return visit(own.fr, src, where);
    }
    if (node.type === 'Property' && node.key.name === 'en') return;
    const list = variants(node, src);
    if (list) {
      const seen = new Set();
      for (const parts of list) {
        const model = modelOf(parts);
        if (/<[a-z/]|="/i.test(model)) addHtml(model, at);
        else add(model, at);
        for (const { node: inner } of parts.filter((p) => p.node))
          if (!seen.has(inner)) {
            seen.add(inner);
            visit(inner, src, where);
          }
      }
      return;
    }
    for (const [key, value] of Object.entries(node)) if (!KEYS.has(key)) visit(value, src, where);
  };
  for (const file of readdirSync(new URL('src', ROOT)).filter(
    (f) => f.endsWith('.js') && f !== 'langues.js',
  )) {
    const src = read(`src/${file}`);
    visit(parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true }), src, file);
  }
  const page = read('web/index.html');
  for (const [, src] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))
    visit(parse(src, { ecmaVersion: 'latest', locations: true }), src, 'page');
  addHtml(
    page.replace(/<(script|style)>[\s\S]*?<\/\1>/g, '').replace(/<!--[\s\S]*?-->/g, ''),
    'page',
  );
  return { found, pairs };
}
