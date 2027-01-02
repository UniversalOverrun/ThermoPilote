// Exporter et importer : les réglages avec tout ce qui est appris, ou un dossier complet pour un problème.
// Un fichier importé vient peut-être de n'importe qui : il est relu valeur par valeur, jamais exécuté.
import { createHash } from 'node:crypto';
import { KEPT } from './copie.js';
import { pastOf } from './historiques.js';
import { FACTORS } from './montees.js';
import { inRoom } from './formes.js';
import { DEFAULT_CONFIG, configChange, normalizeHouse } from './reglages.js';
import { readSuite, suiteOf } from './suite.js';
import { CONTRACTS } from './tarif.js';
import { localDay } from './temps.js';
import { guessTypes } from './usages.js';
import { bool, list, map, num, orNull, plain, shape, text } from './valeurs.js';

const KIND = 'thermopilote';
const refuse = (text, status = 400) => Object.assign(new Error(text), { status });

/** Réglages à partager. */
export const sharedConfig = (config) =>
  Object.fromEntries(Object.keys(DEFAULT_CONFIG).map((k) => [k, config[k]]));
export const learnedOf = (memory) => Object.fromEntries(KEPT.map((k) => [k, memory[k]]));

/** Empreintes des appareils choisis, d'après leur numéro dans Gladys : elles disent si c'est la même maison. */
const markOf = (d) =>
  createHash('sha256').update(`thermopilote ${d.id}`).digest('hex').slice(0, 12);
export const allMarks = (devices) => new Set(devices.filter((d) => d.id).map(markOf));
const marksOf = (house, devices = []) => {
  const used = new Set(refsOf(house));
  return devices
    .filter((d) => d.id && d.features?.some((f) => used.has(f.selector)))
    .map(markOf)
    .slice(0, 200);
};
/** La même maison : même installation, ou les mêmes appareils de Gladys. Un fichier masqué ne le dit jamais. */
function sameHome(raw, { home, known, marks }) {
  if (raw.masked === true) return false;
  if (typeof raw.home === 'string' && [home].flat().includes(raw.home)) return true;
  if (Array.isArray(raw.marks))
    return (
      raw.marks.length > 1 && raw.marks.filter((m) => marks.has(m)).length * 2 > raw.marks.length
    );
  // Fichier de la 0.1.46, sans empreintes : tous ses appareils sont ici.
  if (!plain(raw.house)) return false;
  const refs = new Set(refsOf(normalizeHouse(raw.house)));
  return refs.size >= 5 && [...refs].every((r) => known.has(r));
}

export const makeExport = ({ at, version, home, house, config, memory, devices }) => ({
  kind: KIND,
  v: 1,
  use: 'reglages',
  at,
  version,
  home,
  marks: marksOf(house, devices),
  house,
  config: sharedConfig(config),
  learned: learnedOf(memory),
  past: pastOf(memory),
  state: suiteOf(memory),
});

// ---------------------------------------------------------------- relire

const climb = (x) => {
  const row = list(orNull(num), 3 + Object.keys(FACTORS).length, true)(x);
  return row?.slice(0, 3).includes(null) ? undefined : row;
};
const pair = shape(
  { v: num, n: num, m: num, k: num, s: list(num, 4, true), b: list(num, 8, true) },
  ['v', 'n'],
);
// La journée en cours et les dernières chauffes ne valent que pour ce ballon : reprises dans la même maison seulement.
const NOWISH = ['day', 'heatAt', 'heatBefore', 'heatRange', 'restAt', 'run', 'surprise'];
const water = shape({
  day: shape(
    {
      key: num,
      used: num,
      hot: bool,
      odd: bool,
      before: orNull(num),
      people: num,
      part: shape({ slot: num, h: num }, ['slot', 'h']),
      big: num,
      heat: num,
      range: num,
    },
    ['key', 'used', 'hot'],
  ),
  heatAt: num,
  heatBefore: num,
  heatRange: orNull(num),
  restAt: num,
  run: orNull(num),
  surprise: shape(
    { kind: text(10), at: num, from: num, until: num, night: num, cheap: bool, ready: bool },
    ['kind', 'at', 'from', 'until'],
  ),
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
  coasts: map(shape({ v: num, n: num }, ['v', 'n'])),
  coolRates: map(num),
  season: shape({ at: num, t: num, cool: bool }),
  climbs: map(list(climb, 500)),
  offsets: shape({ at: num, v: map(pair, 2000) }),
  air: shape({ at: num, t: num }, ['at', 't']),
  water,
  waters: map(water, 5),
  habits,
  people: map(habits, 20),
  delay: shape({ samples: list(num, 10), quick: list(num, 10) }),
};
const NONE = { air: null };

/** Ce qui est appris dans un fichier, valeur par valeur. Ce qui manque repart de zéro. */
export const readLearned = (raw) =>
  Object.fromEntries(
    Object.entries(LEARNED).map(([k, read]) => [k, read(raw?.[k]) ?? (k in NONE ? NONE[k] : {})]),
  );

const KINDS = {
  sensor: 'Capteur',
  heater: 'Chauffage',
  window: 'Capteur de fenêtre',
  door: 'Capteur de porte',
};
const roomAt = (house, item) => house.rooms.find((r) => inRoom(r, item));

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
    sun: check(house.sun, 'Panneaux solaires'),
    plugs: house.plugs.map((p) => ({ ...p, dev: check(p.dev, p.name) })),
    gauges: Object.fromEntries(
      Object.entries(house.gauges).flatMap(([dev, gauge]) => {
        if (!known.has(dev)) return [];
        if (gauge === 'none') return [[dev, gauge]];
        const found = check(gauge, 'Mesure de puissance');
        return found ? [[dev, found]] : [];
      }),
    ),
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

const YEAR = 366 * 24 * 3600e3;
const dated = (now) => (t) => Number.isFinite(t) && t > now - YEAR && t <= now;
const row = shape(
  {
    t: num,
    mode: text(40),
    out: orNull(num),
    home: num,
    meter: orNull(num),
    rooms: map(list(orNull(num), 3, true), 100),
    doors: list(text(40), 100),
    on: list(text(40), 200),
  },
  ['t', 'rooms'],
);
const detail = map((x) => (x === null || typeof x === 'number' ? x : text(200)(x)), 12);

/** Journal et relevés d'un fichier, relus valeur par valeur : un an au plus, jamais dans le futur. */
export function readLines(raw, now) {
  const good = dated(now);
  return {
    rows: (Array.isArray(raw.year) ? raw.year.slice(-40e3) : [])
      .map(row)
      .filter((r) => r && good(r.t)),
    events: (Array.isArray(raw.journal) ? raw.journal.slice(-100e3) : [])
      .filter((e) => Array.isArray(e) && good(e[0]) && typeof e[1] === 'string')
      .map(([t, words, more]) => [t, words.slice(0, 500), detail(more) ?? {}]),
  };
}

const plus = (x) => (num(x) >= 0 ? x : undefined);
const split = shape({ hc: plus, hp: plus }, ['hc', 'hp']);
const dayUse = shape(
  {
    hc: plus,
    hp: plus,
    min: plus,
    slots: map(plus, 48),
    wh: map(plus, 48),
    paid: split,
    cost: split,
  },
  ['hc', 'hp', 'min', 'slots'],
);
const useRead = (now) => {
  const past = (t) => (num(t) > 0 && t <= now ? t : undefined);
  const days = map(map(dayUse, 60), 60);
  return shape(
    {
      last: past,
      days: (x) =>
        Object.fromEntries(
          Object.entries(days(x) ?? {}).filter(
            ([d]) => /^\d{4}-\d\d-\d\d$/.test(d) && d <= localDay(new Date(now)),
          ),
        ),
      past: map(
        shape(
          {
            since: past,
            left: plus,
            from: past,
            at: past,
            value: num,
            step: plus,
            next: past,
            no: bool,
          },
          ['since', 'left'],
        ),
        60,
      ),
      spans: map(list(list(past, 2, true), 300), 60),
    },
    ['last', 'days', 'past'],
  );
};

/** Consommations, coûts et courbes d'un fichier. Avant la 0.1.48, seul le fichier « pour un problème » les avait. */
export function readPastOf(raw, now) {
  const from = plain(raw.past) ? raw.past : raw.state;
  if (!plain(from)) return null;
  const at = (x) => num(x) > now - 2 * 24 * 3600e3 && x <= now;
  const rows = (size) => (x) => list(list(orNull(num), size, true), 300)(x)?.filter(([t]) => at(t));
  const found = shape({
    use: useRead(now),
    whole: useRead(now),
    history: map(rows(2), 100),
    marks: map(rows(3), 100),
    former: shape({ until: text(10), contract: text(20), prices: map(num, 20) }, [
      'until',
      'contract',
      'prices',
    ]),
  })(from);
  if (found.former) {
    const prices = CONTRACTS[found.former.contract]?.prices ?? {};
    for (const k of Object.keys(found.former.prices))
      if (!Object.hasOwn(prices, k)) delete found.former.prices[k];
  }
  return found.use || found.whole || found.history ? found : null;
}

/**
 * Lit un fichier exporté. Une partie absente du fichier ne change rien ici. `control` : la personne a accepté que ce fichier
 * rallume la commande, seulement dans la même maison. Rend ce qui sera mis, et ce que cela change.
 */
export function readExport(
  raw,
  { known, home, house, config, marks = new Set(), labels = {}, control = false, now = Date.now() },
) {
  if (raw?.kind !== KIND) throw refuse('Ce fichier ne vient pas de Thermopilote');
  if (raw.v !== 1) throw refuse('Ce fichier vient d’une version plus récente de Thermopilote');
  const has = { house: plain(raw.house), config: plain(raw.config), learned: plain(raw.learned) };
  let wanted = house;
  if (has.house) {
    try {
      wanted = normalizeHouse(raw.house);
    } catch {
      throw refuse('Le plan de ce fichier est abîmé');
    }
    if (!wanted.rooms.length) throw refuse('Ce fichier ne contient aucune pièce');
  }
  const same = sameHome(raw, { home, known, marks });
  if (!has.house && !same)
    throw refuse('Ce fichier est sans le plan : il ne sert que dans la maison d’où il vient');
  // Un journal masqué ne se mélange pas à un journal qui garde les vrais noms.
  for (const key of ['journal', 'year'])
    has[key] = Array.isArray(raw[key]) && raw[key].length > 0 && !raw.masked;
  // Les consommations sont rangées par appareil : elles ne valent que dans la même maison.
  const past = same ? readPastOf(raw, now) : null;
  has.past = Boolean(past);
  if (!Object.values(has).some(Boolean)) throw refuse('Ce fichier ne contient rien à importer');
  const ask = same && raw.config?.control === true && !config.control;
  const { house: next, gone } = has.house ? keepKnown(wanted, known) : { house, gone: [] };
  const change = {};
  let skipped = 0;
  for (const key of Object.keys(sharedConfig(config))) {
    // « Commander les appareils » ne s'allume jamais sans un accord.
    if (key === 'control' || !has.config || !Object.hasOwn(raw.config, key)) continue;
    try {
      Object.assign(change, configChange({ [key]: raw.config[key] }));
    } catch {
      skipped += 1;
    }
  }
  // Autre maison : deux appareils peuvent y porter le même nom. Rien n'est commandé avant vérification.
  if (!same) change.control = false;
  else if (ask && control) change.control = true;
  const learned = has.learned ? readLearned(raw.learned) : null;
  if (learned && !same)
    for (const tank of [learned.water, ...Object.values(learned.waters)])
      for (const key of NOWISH) delete tank[key];
  const settings = Object.keys(change)
    .filter((k) => k !== 'control' && change[k] !== config[k])
    .map((k) => {
      const { label = k, options = {} } = labels[k] ?? {};
      const name = (v) => options[v] ?? say(v);
      return `${label} : ${name(config[k])} → ${name(change[k])}`;
    });
  return {
    house: next,
    config: change,
    learned,
    past,
    suite: same && has.learned ? readSuite(raw.state, now) : null,
    same,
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
      // Le fichier vient d'une installation qui commandait : proposé, jamais fait seul.
      ask,
      parts: Object.keys(has).filter((k) => has[k]),
      days: past && Object.keys((past.use ?? past.whole)?.days ?? {}).length,
      learned: learned && {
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
    house.sun,
    house.deal,
    house.wh.dev,
    ...house.tanks.map((t) => t.dev),
    ...house.items.map((i) => i.dev),
    ...house.people.map((p) => p.ref),
    ...Object.values(house.colors),
    ...Object.values(house.rates),
    ...Object.keys(house.stops),
    ...Object.keys(house.gauges),
    ...Object.values(house.gauges).filter((gauge) => gauge !== 'none'),
    ...house.plugs.map((p) => p.dev),
  ].filter(Boolean);

/** Noms donnés par la personne, avec ce qui les remplace. */
export function namesIn(house, users = []) {
  const names = {};
  const add = (name, text) => {
    if (name?.trim().length > 1 && /\p{L}/u.test(name)) names[name.trim()] ??= text;
  };
  house.rooms.forEach((r, i) => add(r.name, `Pièce ${i + 1}`));
  house.people.forEach((p, i) => add(p.name, `Personne ${i + 1}`));
  house.plugs.forEach((p, i) => add(p.name, `Appareil mesuré ${i + 1}`));
  users.forEach((u) => add(u.name, 'Une personne'));
  house.levels.forEach((l, i) => add(l, `Niveau ${i + 1}`));
  [house.wh, ...house.tanks].forEach((t, i) => add(t.name, `Chauffe-eau${i ? ` ${i + 1}` : ''}`));
  return names;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WORDS = new Set(['category', 'type', 'unit', 'kind', 'use', 'mode']); // mots de Gladys, jamais un nom
const REFS = new Set(['ref', 'dev', 'selector', 'measure', 'meter', 'sun']);

/**
 * Remplace les noms. `names` : mots → ce qui les remplace, aussi à l'intérieur d'un texte. `refs` : identifiants
 * d'appareils, remplacés seulement quand la valeur entière est cet identifiant : « switch » est aussi un mot
 * courant. Un identifiant long, lui, est cherché partout. Le libellé d'un appareil est remplacé en entier.
 */
export function masker(names, refs = {}, kinds = {}) {
  const words = new Map();
  const long = Object.entries(refs).filter(([k]) => k.length >= 12 && /[-_]/.test(k));
  for (const [k, v] of [...long, ...Object.entries(names)]) words.set(k.toLowerCase(), v);
  const exact = new Map(Object.entries(refs));
  const found = [...words.keys()].sort((a, b) => b.length - a.length);
  const pattern =
    found.length &&
    new RegExp(`(?<![\\p{L}\\p{N}])(?:${found.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const text = (s) =>
    (pattern ? s.replace(pattern, (m) => words.get(m.toLowerCase()) ?? 'masqué') : s)
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '[adresse]')
      .replace(/[^\s@<>"]+@[^\s@<>"]+\.\w+/g, '[e-mail]');
  const word = (s, key) => {
    if (WORDS.has(key)) return s;
    if (exact.has(s) && (REFS.has(key) || !Object.hasOwn(names, s))) return exact.get(s);
    return text(s);
  };
  const deep = (x, key) => {
    if (typeof x === 'string') return word(x, key);
    if (Array.isArray(x)) return x.map((v) => deep(v, key));
    if (!plain(x)) return x;
    const out = Object.fromEntries(
      Object.entries(x)
        .filter(([k]) => !HIDDEN.has(k))
        .map(([k, v]) => [word(k), deep(v, k)]),
    );
    const own = [x.dev, x.ref, x.measure].find((r) => exact.has(r));
    if (typeof x.label === 'string' && own)
      out.label = [exact.get(own), kinds[own]].filter(Boolean).join(', ');
    return out;
  };
  return Object.assign(deep, { key: (k) => word(k), hidden: (k) => HIDDEN.has(k) });
}
const HIDDEN = new Set(['rise', 'set']); // le lever du soleil donne la position

/**
 * Ce qui change avant de masquer : les mots appris viennent des noms des pièces, leur type suffit pour
 * comprendre. Le numéro de la maison permettrait de relier ce fichier à un autre qui garde les vrais noms.
 */
export const unnamed = (file) => ({
  ...file,
  home: null,
  marks: [],
  masked: true,
  ...(file.house
    ? {
        house: {
          ...file.house,
          rooms: file.house.rooms.map((r) => ({
            ...r,
            types: r.types ?? guessTypes(r.name, file.house.words),
          })),
          words: {},
        },
      }
    : {}),
});

/** Le fichier sans les noms, les appareils, les adresses, les e-mails ni la position. */
export function mask(file, names, refs, kinds) {
  const { config, ...rest } = unnamed(file);
  return { ...masker(names, refs, kinds)(rest), config };
}
