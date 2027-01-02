// Traduit ce que Thermopilote montre : cartes, images, messages. Le moteur et sa règle sont dans src/langues.js.
import { readFileSync } from 'node:fs';
import { LANGUAGES, createTranslator, languageOf, namesOf } from './langues.js';

export { LANGUAGES, languageOf, namesOf };
const OTHERS = Object.keys(LANGUAGES).filter((lang) => lang !== 'fr');
const folder = new URL('../web/langues/', import.meta.url);

const texts = {};
/** Le fichier d'une langue, tel quel : la page web le lit aussi. */
export const dictionary = (lang) =>
  OTHERS.includes(lang)
    ? (texts[lang] ??= readFileSync(new URL(`${lang}.json`, folder), 'utf8'))
    : '{}';

let miss = null;
/** Pour les essais : `see(langue, texte)` reçoit chaque texte montré qui n'a pas de traduction. */
export const watchMissing = (see) => {
  miss = see;
};
const ready = {};
const translator = (lang) =>
  (ready[lang] ??= createTranslator(lang, JSON.parse(dictionary(lang)), (text, out) =>
    miss?.(lang, text, out),
  ));
export const translate = (lang, text, names) => translator(lang)(text, names);

let now = { lang: 'fr', names: [] };
/** Tout ce que `make` écrit est pour quelqu'un qui lit cette langue. `make` doit répondre tout de suite, sans attente. */
export function speaking(lang, names, make) {
  const before = now;
  now = { lang, names };
  try {
    return make();
  } finally {
    now = before;
  }
}
/** Le texte dans la langue du moment. */
export const say = (text) => (now.lang === 'fr' ? text : translate(now.lang, text, now.names));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const decode = (text) =>
  text.replace(/&(?:#(\d+)|(\w+));/g, (all, code, name) =>
    code ? String.fromCodePoint(Number(code)) : (NAMED[name] ?? all),
  );
const encode = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const swap = (text) => {
  const from = decode(text);
  const to = say(from);
  return to === from ? text : encode(to);
};
/** La marque d'une image déjà dans la bonne langue. */
export const mark = () => (now.lang === 'fr' ? '' : ` data-langue="${now.lang}"`);
/** Une image dans la langue du moment. Déjà faite : elle porte sa marque. */
export function saySvg(svg) {
  if (now.lang === 'fr' || !svg || svg.includes(' data-langue="')) return svg;
  return svg
    .replace(
      /<(text|tspan|title|desc)\b([^>]*)>([^<]+)/g,
      (_, tag, attrs, text) => `<${tag}${attrs}>${swap(text)}`,
    )
    .replace(/<\/tspan>([^<]+)</g, (_, text) => `</tspan>${swap(text)}<`)
    .replace(/aria-label="([^"]*)"/g, (_, text) => `aria-label="${swap(text)}"`)
    .replace('<svg', `<svg${mark()}`);
}

// Ce que Gladys compare, et ce qu'elle ne montre pas.
const KEYS = new Set([
  'key',
  'type',
  'variant',
  'style',
  'color',
  'icon',
  'params',
  'url',
  'fit',
  'default',
  'device_feature',
]);
const isPair = (o) => typeof o.fr === 'string' && typeof o.en === 'string';
/** Contenu d'une carte, tous ses textes dans la langue du moment. */
export function sayAll(content) {
  if (now.lang === 'fr') return content;
  const walk = (value, key, parent) => {
    if (typeof value === 'string') return key === 'value' && parent.choice ? value : say(value);
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((v) => walk(v, key, { choice: key === 'options' }));
    if (isPair(value)) {
      const text = pairIn(now.lang, value, now.names);
      return now.lang === 'en' ? { ...value, en: text } : { ...value, [now.lang]: text };
    }
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, KEYS.has(k) ? v : walk(v, k, parent ?? {})]),
    );
  };
  return walk(content, '', {});
}
/** Sans traduction du français, l'anglais écrit à la main reste le meilleur texte. */
function pairIn(lang, { fr, en }, names) {
  const heard = miss;
  let bad = false;
  miss = () => (bad = true);
  let text;
  try {
    text = translate(lang, fr, names);
    if (bad) text = translate(lang, en, names);
  } finally {
    miss = heard;
  }
  if (bad && fr !== en) heard?.(lang, fr, text);
  return text;
}
/** Un message pour Gladys dans toutes les langues, quand on ne sait pas qui le lit. */
export function inAll(message, names = [], max = Infinity) {
  if (!message) return message;
  const pair = typeof message === 'string' ? { fr: message, en: message } : message;
  if (!isPair(pair)) return message;
  const cut = (text) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  return {
    ...pair,
    ...Object.fromEntries(OTHERS.map((lang) => [lang, cut(pairIn(lang, pair, names))])),
  };
}
