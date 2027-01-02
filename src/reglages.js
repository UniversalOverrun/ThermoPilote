// Réglages : ceux de la page Configuration de Gladys (config) et ceux de l'interface (house).
import { CONTRACTS, PRICES } from './tarif.js';
import { formatRanges, parseRanges } from './temps.js';

import { givePlaces } from './cartes.js';
import { isShape, shapeOf } from './formes.js';
import { SUN_USES } from './soleil.js';
import { LOOKS } from './styles.js';
import { KINDS as HEATER_TYPES, STOVE } from './types.js';
import { ACTIVITIES, DAYS, ROOM_TYPES, SLOT_MODES } from './usages.js';

export const MODES = ['Confort', 'Nuit', 'Éco', 'Absence', 'Hors-gel'];
export const FIXED = ['', 'Confort', 'Nuit', 'Éco', 'Hors-gel'];
export const DEFAULT_TARGETS = [19, 17, 17, 16, 7];
/** Températures d'été d'une pièce avec une clim : Confort, Nuit, Éco. */
export const COOL_TARGETS = [26, 26, 28];
export const COOL_RANGE = [18, 32];

const WATER_NAME = 'Chauffe-eau';

export const DEFAULT_CONFIG = {
  control: false,
  auto: true,
  summer: false,
  season: 'auto', // clims réversibles : 'auto' d'après la température dehors, 'winter' ou 'summer'
  alerts: true,
  look: 'maquette',
  floors: 'superposes',
  max_power: 6000,
  margin: 200,
  reserve_mode: 'auto',
  reserve: 1500,
  meter_delay_mode: 'auto',
  meter_delay: 5,
  min_on: 5,
  min_off: 5,
  max_on: 30,
  hysteresis: 0.2,
  off_peak: '22:00-06:00',
  off_peak_boost: true,
  contract: 'hc',
  ...Object.fromEntries(PRICES.map((key) => [key, 0])),
  super_peak: '02:00-06:00',
  week_day: 'none',
  days_mode: 'auto', // couleur du jour : 'auto' sur internet, 'man' d'après un appareil de Gladys
  price_mode: 'man', // prix saisis à la main, ou 'dev' : donnés par des appareils de Gladys
  currency: 'EUR',
  next_prices: '',
  dear_drop: 1,
  night: '22:30-06:30',
  back_mode: 'eco', // température visée par la relance avant un retour : 'eco' ou 'comfort'
  away_delay: 10,
  sensor_hours: 12,
  window_delay: 5,
  window_drop_mode: 'auto',
  window_drop: 1,
  window_pause: 30,
  door_mode: 'eco', // porte ouverte vers une pièce moins chauffée : 'eco' ou 'warn' (prévenir seulement)
  sun_use: 'off', // à quoi sert le courant en trop des panneaux solaires : voir SUN_USES
  wh_mode: 'smart',
  wh_time: 'auto',
  wh_max_hours: 3,
  wh_use: 'auto',
  wh_power_mode: 'auto',
  wh_power: 2300,
  wh_empty_hours: 24,
};

export const MONEYS = { EUR: '€', GBP: '£', USD: '$', CAD: '$', CHF: 'CHF' };

const LIMITS = {
  max_power: [500, 36000],
  margin: [0, 5000],
  reserve: [0, 20000],
  meter_delay: [1, 30],
  min_on: [1, 120],
  min_off: [1, 120],
  max_on: [5, 480],
  hysteresis: [0, 1],
  dear_drop: [0, 5],
  ...Object.fromEntries(PRICES.map((key) => [key, [0, 10]])),
  away_delay: [0, 120],
  sensor_hours: [1, 72],
  window_delay: [2, 120],
  window_drop: [0, 5],
  window_pause: [5, 240],
  wh_max_hours: [0.5, 24],
  wh_power: [100, 9000],
  wh_empty_hours: [6, 168],
};

export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    if (raw[key] !== undefined && raw[key] !== null) config[key] = raw[key];
  }
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const value = Number(config[key]);
    config[key] = Number.isFinite(value)
      ? Math.min(max, Math.max(min, value))
      : DEFAULT_CONFIG[key];
  }
  // Avant la 0.1.28 il n'y avait pas de mode : un seuil changé à la main reste choisi à la main.
  if (raw.window_drop_mode == null && config.window_drop !== DEFAULT_CONFIG.window_drop)
    config.window_drop_mode = 'man';
  if (!CONTRACTS[config.contract]) config.contract = 'hc';
  config.week_day = ['1', '2', '3', '4', '5'].includes(String(config.week_day))
    ? String(config.week_day)
    : 'none';
  if (!CHOICES.season.includes(config.season)) config.season = 'auto';
  if (!MONEYS[config.currency]) config.currency = 'EUR';
  config.next_prices = String(config.next_prices).trim();
  // Tempo et EJP imposent leurs heures ; celles saisies restent gardées dans Gladys.
  config.ranges = parseRanges(CONTRACTS[config.contract].hours ?? config.off_peak);
  config.superRanges = parseRanges(config.super_peak);
  config.super_peak = formatRanges(config.superRanges);
  // L'eau chauffe aux heures les moins chères de tous les jours.
  const best = config.contract === 'super' && config.superRanges.length;
  config.waterRanges = best ? config.superRanges : config.ranges;
  config.nightRanges = parseRanges(config.night);
  // Une seule écriture : l'interface affiche ces plages dans des champs d'heure.
  config.off_peak = formatRanges(parseRanges(config.off_peak));
  config.night = formatRanges(config.nightRanges);
  return config;
}

const SAYS = ['blue', 'white', 'red', 'peak', 'normal'];
const NEXT = /^\d{4}-\d\d-\d\d( \d{1,2}(\.\d{1,5})?)+$/;
const CHOICES = {
  contract: Object.keys(CONTRACTS),
  week_day: ['none', '1', '2', '3', '4', '5'],
  days_mode: ['auto', 'man'],
  price_mode: ['man', 'dev'],
  currency: Object.keys(MONEYS),
  season: ['auto', 'winter', 'summer'],
  look: Object.keys(LOOKS),
  back_mode: ['eco', 'comfort'],
  door_mode: ['eco', 'warn'],
  sun_use: SUN_USES,
  floors: ['superposes', 'decales'],
  meter_delay_mode: ['auto', 'man'],
  reserve_mode: ['auto', 'man'],
  wh_mode: ['smart', 'auto', 'hc', 'force', 'off'],
  wh_time: ['auto', 'man', 'free'],
  wh_use: ['auto', 'morning', 'evening', 'both'],
  wh_power_mode: ['auto', 'man'],
  window_drop_mode: ['auto', 'man'],
};

/** Réglages envoyés par l'interface : clés connues, bonnes valeurs, dans les limites de Gladys. */
export function configChange(raw) {
  const change = {};
  for (const [key, value] of Object.entries(raw)) {
    const range = LIMITS[key];
    const ok =
      Object.hasOwn(DEFAULT_CONFIG, key) &&
      typeof value === typeof DEFAULT_CONFIG[key] &&
      (!range || (value >= range[0] && value <= range[1])) &&
      (!CHOICES[key] || CHOICES[key].includes(value));
    const slots = ['off_peak', 'night', 'super_peak'].includes(key);
    const dated = key === 'next_prices' && value !== '';
    const readable = !dated || (value.length < 200 && NEXT.test(value));
    if (!ok || !readable || (slots && value !== formatRanges(parseRanges(value))))
      throw Object.assign(new Error(`Réglage refusé : ${key.slice(0, 40)}`), { status: 400 });
    change[key] = value;
  }
  return change;
}

/**
 * Plages choisies à la main d'une activité. Vide : rien de choisi, l'estimation s'applique.
 * Avant la 0.1.9 il n'y en avait qu'une (a, b), remplie par défaut même sans rien choisir.
 */
function slots({ h, a, b, how }) {
  const all = Array.isArray(h)
    ? h
    : how === 'man' || a !== '18:00' || b !== '22:00'
      ? [[a, b]]
      : [];
  return (
    all
      .slice(0, 6)
      // Le mode de la plage, s'il est choisi. Sans lui, celui de l'activité.
      .map((slot) => [
        hour(slot?.[0], null),
        hour(slot?.[1], null),
        ...(SLOT_MODES.includes(slot?.[2]) ? [slot[2]] : []),
      ])
      .filter(([from, to]) => from && to)
  );
}

export const emptyHouse = () => ({
  version: 1,
  levels: ['Rez-de-chaussée'],
  rooms: [],
  words: {},
  cards: {},
  items: [],
  people: [],
  manual: 'Confort',
  habit: 'auto',
  adv: 'auto',
  advMin: 5,
  probM: 'auto',
  prob: 60,
  abs: { on: false, d1: '', h1: '10:00', d2: '', h2: '18:00', how: 'auto' },
  wh: { dev: '', name: WATER_NAME },
  tanks: [],
  gauges: {},
  plugs: [],
  colors: { today: '', tomorrow: '' }, // appareils qui donnent la couleur Tempo ou le jour EJP
  stops: {},
  meter: '',
  sun: '', // mesure du courant envoyé au réseau ; vide : trouvée toute seule
});

const text = (value, max = 80) => String(value ?? '').slice(0, max);
const number = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);
const id = (value, fallback) => (/^[a-z0-9_-]{1,40}$/i.test(value ?? '') ? value : fallback);
const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? value : '');
const hour = (value, fallback) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '') ? value : fallback;

const KINDS = ['door', 'open', 'window', 'stairs', 'sensor', 'heater'];

const roomTypes = (value) =>
  Object.keys(ROOM_TYPES).filter((type) => Array.isArray(value) && value.includes(type));

/** Chauffe-eau en plus du premier, qui s'appelle « wh ». */
export const TANKS = ['wh2', 'wh3', 'wh4'];
const WATER_KEYS = Object.keys(DEFAULT_CONFIG).filter((key) => key.startsWith('wh_'));

function waterSettings(raw) {
  return Object.fromEntries(
    WATER_KEYS.map((key) => {
      const base = DEFAULT_CONFIG[key];
      return [
        key,
        LIMITS[key]
          ? number(raw?.[key] ?? base, ...LIMITS[key], base)
          : oneOf(raw?.[key], CHOICES[key], base),
      ];
    }),
  );
}

/**
 * Tous les chauffe-eau, par ordre de priorité, chacun avec la configuration complète et ses propres
 * réglages `wh_…`. Le premier est toujours là, même sans contacteur.
 */
export function tanksOf(house, config) {
  const used = new Set([house.wh.dev]);
  const more = (house.tanks ?? []).filter((t) => t.dev && !used.has(t.dev) && used.add(t.dev));
  const ranges = config.waterRanges ?? config.ranges;
  return [
    {
      id: 'wh',
      name: house.wh.name ?? WATER_NAME,
      dev: house.wh.dev,
      config: { ...config, ranges },
    },
    ...more.map(({ id: key, name, dev, ...own }) => ({
      id: key,
      name,
      dev,
      config: { ...config, ...own, ranges },
    })),
  ];
}

const WALLED = ['door', 'open', 'window', 'heater'];
/** Contour libre d'une pièce. Impossible à utiliser : la pièce reste le rectangle qui l'entoure. */
function shape(raw) {
  const pts = list(raw, 24).map((p) => [number(p?.[0], 0, 28, NaN), number(p?.[1], 0, 18, NaN)]);
  if (pts.flat().some(Number.isNaN) || !isShape(pts)) return {};
  const { pts: free, ...box } = shapeOf(pts);
  return free ? { ...box, pts: free } : box;
}

/** Mesures choisies à la main, sans le compteur général ni deux fois la même. */
const ownGauges = (raw) => {
  const used = new Set([raw.meter].filter(Boolean));
  return Object.fromEntries(
    Object.entries(raw.gauges ?? {})
      .filter(([dev, gauge]) => {
        if (!dev || dev.length > 200 || typeof gauge !== 'string' || !gauge || gauge.length > 200)
          return false;
        if (gauge === 'none') return true;
        if (used.has(gauge)) return false;
        used.add(gauge);
        return true;
      })
      .slice(0, 100),
  );
};

/** Ne garde que des valeurs connues et bornées : ce contenu vient du navigateur. */
export function normalizeHouse(raw = {}) {
  const base = emptyHouse();
  const levels = list(raw.levels, 12).map((name) => text(name, 40));
  const top = Math.max(0, (levels.length || 1) - 1);
  const ids = new Set(list(raw.people, 20).map((person, i) => id(person?.id, `personne${i}`)));
  const words = Object.fromEntries(
    Object.entries(raw.words ?? {})
      .filter(([word]) => /^[a-z0-9]{2,24}$/.test(word))
      .slice(-100)
      .map(([word, types]) => [word, roomTypes(types)]),
  );
  return {
    version: 1,
    levels: levels.length ? levels : base.levels,
    rooms: givePlaces(
      list(raw.rooms, 60).map((room, i) => ({
        id: id(room?.id, `piece${i}`),
        l: number(room?.l, 0, top, 0),
        name: text(room?.name, 24) || 'Sans nom',
        place: text(room?.place, 12),
        x: number(room?.x, 0, 28, 0),
        y: number(room?.y, 0, 18, 0),
        w: number(room?.w, 0.5, 28, 3),
        h: number(room?.h, 0.5, 18, 3),
        ...shape(room?.pts),
        // Verrouillée : ni déplacée ni redimensionnée par accident sur le plan.
        ...(room?.lock ? { lock: true } : {}),
        t: DEFAULT_TARGETS.map((fallback, k) => number(room?.t?.[k], 5, 25, fallback)),
        // En été, avec une clim : Confort, Nuit, Éco.
        ...(Array.isArray(room?.c)
          ? { c: COOL_TARGETS.map((fallback, k) => number(room.c[k], ...COOL_RANGE, fallback)) }
          : {}),
        // Vitesse de chauffe : apprise, ou choisie à la main (°C par heure).
        rm: oneOf(room?.rm, ['auto', 'man'], 'auto'),
        rv: number(room?.rv, 0.1, 6, 1),
        rk: number(room?.rk, 0, 99, i + 1),
        // Bouche de VMC dans la pièce : elle refroidit un peu, ce qui compte quand la pièce est estimée.
        vmc: Boolean(room?.vmc),
        // Mode fixe quand quelqu'un est là : '' suit les activités.
        fix: oneOf(room?.fix, FIXED, ''),
        // null : pas encore choisi, deviné d'après le nom.
        types: Array.isArray(room?.types) ? roomTypes(room.types) : null,
        uses: list(room?.uses, 8)
          .filter((use) => Object.hasOwn(ACTIVITIES, use?.act ?? ''))
          .map((use) => ({
            act: use.act,
            who: list(use.who, 20).filter((who) => ids.has(who)),
            how: oneOf(use.how, ['auto', 'man'], 'auto'),
            h: slots(use),
            days: oneOf(use.days, DAYS, 'all'),
            // null : la température du mode s'applique.
            t: use.t == null || use.t === '' ? null : number(use.t, 5, 25, null),
          })),
      })),
      words,
    ),
    words,
    // Pièce affichée par chaque carte « Une pièce » du tableau de bord : { numéro: pièce }.
    cards: Object.fromEntries(
      Object.entries(raw.cards ?? {})
        .filter(([card, room]) => /^\d{1,2}$/.test(card) && id(room, ''))
        .slice(0, 20),
    ),
    items: list(raw.items, 300)
      .filter((item) => KINDS.includes(item?.k))
      .map((item, i) => ({
        id: id(item.id, `objet${i}`),
        k: item.k,
        l: number(item.l, 0, top, 0),
        x: number(item.x, 0, 28, 0),
        y: number(item.y, 0, 18, 0),
        v: item.v ? 1 : 0,
        // Angle du mur, en degrés, quand il est incliné.
        ...(WALLED.includes(item.k) && Number.isFinite(item.a)
          ? { a: (((Math.round(item.a * 10) / 10) % 360) + 360) % 360 }
          : {}),
        ...(item.k === 'sensor' || item.k === 'heater' ? { dev: text(item.dev, 200) } : {}),
        // Jamais ouverte : une chute de température ne la fera pas croire ouverte.
        ...((item.k === 'window' || item.k === 'door') && item.shut ? { shut: true } : {}),
        ...(item.k === 'window' || (item.k === 'door' && item.dev)
          ? { dev: text(item.dev, 200), inv: Boolean(item.inv) }
          : {}),
        ...(item.k === 'stairs' ? { to: id(item.to, '') } : {}),
        ...(item.k === 'heater'
          ? {
              pm: oneOf(item.pm, ['auto', 'man'], 'auto'),
              w: number(item.w, 0, 9000, 1000),
              // Radiateur qui se met en défaut : couper puis remettre le courant, tant de minutes, tant d'essais.
              rs: Boolean(item.rs),
              rsm: number(item.rsm, 1, 15, 1),
              rsn: number(item.rsn, 1, 5, 3),
              // Fil pilote : qui règle la température (Thermopilote ou le radiateur), et l'ordre quand il ne chauffe pas.
              by: oneOf(item.by, ['tp', 'rad'], 'tp'),
              lo: oneOf(item.lo, ['off', 'frost', 'eco'], 'off'),
              // Type de chauffage ; '' : inconnu. `dry` : le contacteur est sur l'entrée thermostat du poêle, pas sur son courant.
              ty: oneOf(item.ty, HEATER_TYPES, ''),
              ...(item.ty === 'poele'
                ? {
                    dry: Boolean(item.dry),
                    stove: Object.fromEntries(
                      Object.entries(STOVE).map(([key, [min, max, base]]) => [
                        key,
                        number(item.stove?.[key], min, max, base),
                      ]),
                    ),
                    // Pièces que sa chaleur réchauffe aussi.
                    also: list(item.also, 20).filter((one) => id(one, '')),
                  }
                : {}),
            }
          : {}),
      })),
    people: list(raw.people, 20).map((person, i) => ({
      id: id(person?.id, `personne${i}`),
      name: text(person?.name, 24) || 'Sans nom',
      how: oneOf(person?.how, ['user', 'device', 'button', 'hours'], 'button'),
      ref: text(person?.ref, 200),
      a: hour(person?.a, '17:00'),
      b: hour(person?.b, '08:00'),
      in: Boolean(person?.in),
    })),
    manual: oneOf(raw.manual, ['Confort', 'Éco', 'Absence', 'Arrêt'], base.manual),
    habit: oneOf(raw.habit, ['auto', 'fix'], base.habit),
    adv: oneOf(raw.adv, ['auto', 'fix'], base.adv),
    advMin: number(raw.advMin, 5, 240, base.advMin),
    probM: oneOf(raw.probM, ['auto', 'man'], base.probM),
    prob: number(raw.prob, 20, 95, base.prob),
    abs: {
      on: Boolean(raw.abs?.on),
      d1: day(raw.abs?.d1),
      h1: hour(raw.abs?.h1, base.abs.h1),
      d2: day(raw.abs?.d2),
      h2: hour(raw.abs?.h2, base.abs.h2),
      how: oneOf(raw.abs?.how, ['auto', 'frost', 'abs'], 'auto'),
    },
    wh: { dev: text(raw.wh?.dev, 200), name: text(raw.wh?.name, 24) || WATER_NAME },
    // Chauffe-eau en plus. Le premier garde ses réglages dans la page Configuration de Gladys.
    tanks: list(raw.tanks, TANKS.length)
      .filter(
        (tank, i, all) => TANKS.includes(tank?.id) && all.findIndex((o) => o?.id === tank.id) === i,
      )
      .map((tank) => ({
        id: tank.id,
        name: text(tank.name, 24) || `${WATER_NAME} ${tank.id.slice(2)}`,
        dev: text(tank.dev, 200),
        ...waterSettings(tank),
      })),
    // Mesure de puissance donnée par un autre appareil : { [contacteur]: mesure, ou 'none' }. Une mesure ne sert qu'une
    // fois : partagée, elle compterait la même puissance pour deux appareils.
    gauges: ownGauges(raw),
    // Appareils seulement mesurés, jamais commandés : un ordinateur, un frigo.
    plugs: list(raw.plugs, 20)
      .map((plug, i) => ({
        id: /^pl\d{1,3}$/.test(plug?.id) ? plug.id : `pl${i + 1}`,
        name: text(plug?.name, 24),
        dev: text(plug?.dev, 200),
        // Décoché : mesuré comme avant, mais compté dans « Autre consommation ».
        show: plug?.show !== false,
      }))
      .filter((plug, i, all) => all.findIndex((o) => o.id === plug.id) === i),
    // Arrêts forcés (maintenance) : { [contacteur]: depuis quand }.
    stops: Object.fromEntries(
      Object.entries(raw.stops ?? {})
        .filter(([dev, at]) => dev && dev.length <= 200 && Number.isFinite(at))
        .slice(0, 100),
    ),
    colors: { today: text(raw.colors?.today, 200), tomorrow: text(raw.colors?.tomorrow, 200) },
    // Compteur dont on suit le contrat dans Gladys, s'il y en a plusieurs.
    deal: text(raw.deal, 200),
    // Appareils qui donnent le prix du kWh : { [réglage de prix]: mesure }.
    rates: Object.fromEntries(
      PRICES.map((k) => [k, text(raw.rates?.[k], 200)]).filter((r) => r[1]),
    ),
    // Mots d'un appareil reliés à un jour par la personne : { [mot]: 'red' }.
    says: Object.fromEntries(
      Object.entries(raw.says ?? {})
        .filter(([w, d]) => w && w.length <= 60 && SAYS.includes(d))
        .slice(0, 30),
    ),
    meter: text(raw.meter, 200),
    sun: text(raw.sun, 200),
  };
}
