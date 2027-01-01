// Exporter et importer : les réglages avec tout ce qui est appris, ou un dossier complet pour un problème.
// Un fichier importé vient peut-être de n'importe qui : il est relu valeur par valeur, jamais exécuté.
import { KEPT } from './copie.js';
import { FACTORS } from './montees.js';
import { DEFAULT_CONFIG, configChange, normalizeHouse } from './reglages.js';
import { guessTypes } from './usages.js';

const KIND = 'thermopilote';
const refuse = (text, status = 400) => Object.assign(new Error(text), { status });

/** Réglages à partager : jamais le mot de passe de l'interface. */
export const sharedConfig = (config) =>
  Object.fromEntries(
    Object.keys(DEFAULT_CONFIG)
      .filter((k) => k !== 'ui_password')
      .map((k) => [k, config[k]]),
  );
export const learnedOf = (memory) => Object.fromEntries(KEPT.map((k) => [k, memory[k]]));

export const makeExport = ({ at, version, home, house, config, memory }) => ({
  kind: KIND,
  v: 1,
  use: 'reglages',
  at,
  version,
  home,
  house,
  config: sharedConfig(config),
  learned: learnedOf(memory),
});

// ---------------------------------------------------------------- relire

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const bool = (x) => (typeof x === 'boolean' ? x : undefined);
const orNull = (read) => (x) => (x === null ? null : read(x));
const list = (read, size, exact) => (x) => {
  if (!Array.isArray(x) || (exact && x.length !== size)) return undefined;
  const all = x.slice(-size).map(read);
  return exact && all.includes(undefined) ? undefined : all.filter((v) => v !== undefined);
};
const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const map =
  (read, most = 400) =>
  (x) => {
    if (!plain(x)) return undefined;
    const good = Object.entries(x)
      .filter(([k]) => k.length <= 80 && k !== '__proto__')
      .slice(0, most)
      .map(([k, v]) => [k, read(v)])
      .filter(([, v]) => v !== undefined);
    return Object.fromEntries(good);
  };
/** `must` : sans ces valeurs, tout l'objet est ignoré. */
const shape =
  (fields, must = []) =>
  (x) => {
    if (!plain(x)) return undefined;
    const good = Object.entries(fields)
      .filter(([k]) => Object.hasOwn(x, k))
      .map(([k, read]) => [k, read(x[k])])
      .filter(([, v]) => v !== undefined);
    const own = Object.fromEntries(good);
    return must.every((k) => Object.hasOwn(own, k)) ? own : undefined;
  };

const climb = (x) => {
  const row = list(orNull(num), 3 + Object.keys(FACTORS).length, true)(x);
  return row?.slice(0, 3).includes(null) ? undefined : row;
};
const pair = shape(
  { v: num, n: num, m: num, k: num, s: list(num, 4, true), b: list(num, 8, true) },
  ['v', 'n'],
);
// La journée en cours n'est pas reprise : elle n'a pas de sens sur une autre journée.
const water = shape({
  hours: num,
  hot: bool,
  hotAt: num,
  outside: num,
  fullAt: num,
  short: num,
  full: list(shape({ h: num, need: orNull(num), p: orNull(num) }, ['h']), 366),
});
const habits = shape({
  since: num,
  last: num,
  slots: map(shape({ p: num, n: num }, ['p', 'n']), 700),
});
const LEARNED = {
  power: map(num),
  rates: map(num),
  cooling: map(num),
  climbs: map(list(climb, 500)),
  offsets: shape({ at: num, v: map(pair, 2000) }),
  air: shape({ at: num, t: num }, ['at', 't']),
  water,
  waters: map(water, 5),
  habits,
  people: map(habits, 20),
  calendar: shape({
    days: map(
      shape({ in: num, out: num, top: num, a: num, b: num, trip: bool }, ['in', 'out']),
      810,
    ),
  }),
  delay: shape({ samples: list(num, 10) }),
};
const NONE = { air: null };

/** Ce qui est appris dans un fichier, valeur par valeur. Ce qui manque repart de zéro. */
export const readLearned = (raw) =>
  Object.fromEntries(
    Object.entries(LEARNED).map(([k, read]) => [k, read(raw?.[k]) ?? (k in NONE ? NONE[k] : {})]),
  );

const KINDS = { sensor: 'Capteur', heater: 'Chauffage', window: 'Capteur de fenêtre' };
const roomAt = (house, item) =>
  house.rooms.find(
    (r) =>
      r.l === item.l &&
      item.x >= r.x &&
      item.x <= r.x + r.w &&
      item.y >= r.y &&
      item.y <= r.y + r.h,
  );

/** Retire chaque appareil que Gladys ne connaît pas ici, et dit lesquels : rien ne vise un appareil inconnu. */
export function keepKnown(house, known) {
  const gone = [];
  const check = (ref, name) => {
    if (!ref || known.has(ref)) return ref;
    gone.push(name);
    return '';
  };
  const pick = (refs, name) =>
    Object.fromEntries(Object.entries(refs).map(([k, ref]) => [k, check(ref, name)]));
  const clean = {
    ...house,
    items: house.items.map((i) => {
      if (!i.dev) return i;
      const room = roomAt(house, i)?.name;
      return { ...i, dev: check(i.dev, `${KINDS[i.k] ?? 'Appareil'}${room ? ` (${room})` : ''}`) };
    }),
    wh: { ...house.wh, dev: check(house.wh.dev, house.wh.name) },
    tanks: house.tanks.map((t) => ({ ...t, dev: check(t.dev, t.name) })),
    people: house.people.map((p) => ({ ...p, ref: check(p.ref, `Présence de ${p.name}`) })),
    meter: check(house.meter, 'Compteur général'),
    colors: pick(house.colors, 'Couleur du jour'),
    rates: pick(house.rates, 'Prix du kWh'),
  };
  return { house: normalizeHouse(clean), gone: [...new Set(gone)] };
}

const say = (v) => (v === true ? 'oui' : v === false ? 'non' : v === '' ? 'aucun' : String(v));
const some = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const sizeOf = (house) =>
  [
    some(house.rooms.length, 'pièce', 'pièces'),
    some(house.items.filter((i) => i.k === 'heater').length, 'chauffage', 'chauffages'),
    some(house.people.length, 'personne', 'personnes'),
  ].join(', ');

/** Lit un fichier exporté. `now` : ce qui est en place ici. Rend ce qui sera mis, et ce que cela change. */
export function readExport(raw, { known, home, house, config, labels = {} }) {
  if (raw?.kind !== KIND || !plain(raw.house) || !plain(raw.config))
    throw refuse('Ce fichier ne vient pas de Thermopilote');
  if (raw.v !== 1) throw refuse('Ce fichier vient d’une version plus récente de Thermopilote');
  let wanted;
  try {
    wanted = normalizeHouse(raw.house);
  } catch {
    throw refuse('Le plan de ce fichier est abîmé');
  }
  if (!wanted.rooms.length) throw refuse('Ce fichier ne contient aucune pièce');
  const same = typeof raw.home === 'string' && raw.home === home;
  const { house: next, gone } = keepKnown(wanted, known);
  const change = {};
  let skipped = 0;
  for (const key of Object.keys(sharedConfig(config))) {
    // « Commander les appareils » ne s'allume jamais par un fichier.
    if (key === 'control' || !Object.hasOwn(raw.config, key)) continue;
    try {
      Object.assign(change, configChange({ [key]: raw.config[key] }));
    } catch {
      skipped += 1;
    }
  }
  // Autre maison : deux appareils peuvent y porter le même nom. Rien n'est commandé avant vérification.
  if (!same) change.control = false;
  const learned = readLearned(raw.learned);
  const settings = Object.keys(change)
    .filter((k) => change[k] !== config[k])
    .map((k) => {
      const { label = k, options = {} } = labels[k] ?? {};
      const name = (v) => options[v] ?? say(v);
      return `${label} : ${name(config[k])} → ${name(change[k])}`;
    });
  return {
    house: next,
    config: change,
    learned,
    shown: {
      at: num(raw.at) ?? null,
      version: typeof raw.version === 'string' ? raw.version.slice(0, 20) : '',
      same,
      masked: raw.masked === true,
      from: sizeOf(house),
      to: sizeOf(next),
      rooms: next.rooms.map((r) => r.name),
      gone,
      settings,
      skipped,
      control: config.control && change.control === false,
      learned: {
        climbs: Object.values(learned.climbs).reduce((s, l) => s + l.length, 0),
        rates: Object.keys(learned.rates).length,
        water: learned.water.full?.length ?? 0,
        since: learned.habits.since ?? null,
      },
    },
  };
}

// ---------------------------------------------------------------- masquer

/** Toutes les mesures d'appareils choisies dans un plan. */
export const refsOf = (house) =>
  [
    house.meter,
    house.deal,
    house.wh.dev,
    ...house.tanks.map((t) => t.dev),
    ...house.items.map((i) => i.dev),
    ...house.people.map((p) => p.ref),
    ...Object.values(house.colors),
    ...Object.values(house.rates),
    ...Object.keys(house.stops),
  ].filter(Boolean);

/** Noms donnés par la personne, avec ce qui les remplace. */
export function namesIn(house, users = []) {
  const names = {};
  const add = (name, text) => {
    if (name?.trim().length > 1 && /\p{L}/u.test(name)) names[name.trim()] ??= text;
  };
  house.rooms.forEach((r, i) => add(r.name, `Pièce ${i + 1}`));
  house.people.forEach((p, i) => add(p.name, `Personne ${i + 1}`));
  users.forEach((u) => add(u.name, 'Une personne'));
  house.levels.forEach((l, i) => add(l, `Niveau ${i + 1}`));
  [house.wh, ...house.tanks].forEach((t, i) => add(t.name, `Chauffe-eau${i ? ` ${i + 1}` : ''}`));
  return names;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Remplace partout les noms et les appareils, et enlève adresses, e-mails et heures du soleil (position). */
export function mask(file, names) {
  const words = Object.fromEntries(Object.entries(names).map(([k, v]) => [k.toLowerCase(), v]));
  const found = Object.keys(words).sort((a, b) => b.length - a.length);
  const pattern =
    found.length &&
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${found.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const text = (s) =>
    (pattern ? s.replace(pattern, (m) => words[m.toLowerCase()] ?? 'masqué') : s)
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '[adresse]')
      .replace(/[^\s@<>"]+@[^\s@<>"]+\.\w+/g, '[e-mail]');
  const deep = (x) => {
    if (typeof x === 'string') return text(x);
    if (Array.isArray(x)) return x.map(deep);
    if (!plain(x)) return x;
    return Object.fromEntries(
      Object.entries(x)
        .filter(([k]) => k !== 'rise' && k !== 'set')
        .map(([k, v]) => [text(k), deep(v)]),
    );
  };
  // Les mots appris viennent des noms des pièces ; leur type suffit pour comprendre.
  const rooms = file.house.rooms.map((r) => ({
    ...r,
    types: r.types ?? guessTypes(r.name, file.house.words),
  }));
  const { config, ...rest } = { ...file, house: { ...file.house, rooms, words: {} } };
  return { ...deep(rest), config, masked: true };
}
