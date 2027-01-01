// Contrat d'électricité : prix du kWh à chaque instant, jours Tempo et EJP.
import { HOUR, MIN, inRanges, localDay } from './temps.js';

/**
 * Contrats connus. `prices` : réglages à remplir, et leur valeur si l'un d'eux manque. Seul leur rapport
 * compte pour choisir quand chauffer ; ce sont des ordres de grandeur des tarifs d'août 2026.
 * `hours` : heures creuses fixées par le contrat. `days` : jours annoncés la veille par internet.
 */
export const CONTRACTS = {
  hc: { name: 'Heures creuses', prices: { price_hp: 1, price_hc: 0.8 } },
  base: { name: 'Prix unique', prices: { price_base: 0.2 } },
  week: { name: 'Week-end', prices: { price_base: 0.226, price_we: 0.169 } },
  weekhc: {
    name: 'Week-end et heures creuses',
    prices: { price_hp: 0.231, price_hc: 0.173, price_we: 0.173 },
  },
  super: {
    name: 'Heures super creuses',
    prices: { price_hp: 0.22, price_hc: 0.17, price_sc: 0.12 },
  },
  tempo: {
    name: 'Tempo',
    hours: '22:00-06:00',
    days: 'tempo',
    prices: {
      price_blue_hp: 0.165,
      price_blue_hc: 0.136,
      price_white_hp: 0.192,
      price_white_hc: 0.154,
      price_red_hp: 0.73,
      price_red_hc: 0.162,
    },
  },
  ejp: {
    name: 'EJP',
    hours: '01:00-07:00',
    days: 'ejp',
    prices: { price_base: 0.17, price_peak: 1.5 },
  },
  // Lu dans Gladys par `contrat.js`. Pas trouvé : on compte avec les heures creuses saisies.
  gladys: { name: 'Contrat de Gladys', prices: {} },
};
export const PRICES = [...new Set(Object.values(CONTRACTS).flatMap((c) => Object.keys(c.prices)))];

/**
 * Prochains prix : « 2030-02-01 0.21 0.16 », la date puis les prix dans l'ordre du contrat.
 * Rend { from, prices } ou null si c'est illisible ou prévu pour un autre contrat.
 */
export function parseNext(text, contract) {
  const [from, ...list] = String(text ?? '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .split(/[\s:;]+/)
    .filter(Boolean);
  const keys = Object.keys(CONTRACTS[contract].prices);
  const values = list.map(Number);
  if (!keys.length) return null;
  const day = /^\d{4}-\d\d-\d\d$/.test(from ?? '') && Number.isFinite(Date.parse(from));
  if (!day || values.length !== keys.length || !values.every((v) => v > 0 && v <= 10)) return null;
  return { from, prices: Object.fromEntries(keys.map((key, i) => [key, values[i]])) };
}

/** Prix du contrat à ce moment : ceux saisis s'ils y sont tous, sinon ceux de départ. */
export function pricesOf(config, time) {
  const next = parseNext(config.next_prices, config.contract);
  if (next && localDay(time) >= next.from) return { typed: true, prices: next.prices };
  const { prices } = CONTRACTS[config.contract];
  const keys = Object.keys(prices);
  // `live` : prix donnés par des appareils de Gladys.
  const own = (key) => config.live?.[key] ?? config[key];
  const typed = keys.every((key) => own(key) > 0);
  return { typed, prices: typed ? Object.fromEntries(keys.map((k) => [k, own(k)])) : prices };
}

/** Dimanche de Pâques (calcul de Meeus). */
function easter(year) {
  const [a, b, c] = [year % 19, Math.floor(year / 100), year % 100];
  const d =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return new Date(year, Math.floor(f / 31) - 1, (f % 31) + 1);
}
const offs = new Map();
/** Jours fériés français : au prix du week-end dans ces contrats. */
export function holiday(time) {
  const year = new Date(time).getFullYear();
  if (!offs.has(year)) {
    const from = easter(year);
    const moved = [1, 39, 50].map((n) =>
      localDay(new Date(year, from.getMonth(), from.getDate() + n)),
    );
    const fixed = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'];
    offs.set(year, new Set([...moved, ...fixed.map((day) => `${year}-${day}`)]));
  }
  return offs.get(year).has(localDay(time));
}

const COLORS = { blue: 'bleu', white: 'blanc', red: 'rouge' };

/**
 * Prix à cet instant : { key, name, price, low, dear }. `days` : { [jour]: couleur Tempo, ou
 * 'peak' / 'normal' en EJP }. Une couleur pas encore connue compte comme un jour bleu, le plus fréquent.
 * `low` : heures avantageuses ; `dear` : heures très chères, où l'on peut baisser le chauffage.
 */
export function rateAt(config, days, time) {
  if (config.contract === 'gladys')
    return config.deal?.at(time) ?? rateAt({ ...config, contract: 'hc', live: null }, days, time);
  const { prices } = pricesOf(config, time);
  const give = (key, name, more = {}) => ({
    key,
    name,
    price: prices[key],
    low: false,
    dear: false,
    ...more,
  });
  const cheap = inRanges(config.ranges, time);
  const low = { low: true };
  switch (config.contract) {
    case 'base':
      return give('price_base', 'Prix unique');
    case 'week':
    case 'weekhc': {
      const day = new Date(time).getDay();
      if (day === 0 || day === 6 || day === Number(config.week_day) || holiday(time))
        return give('price_we', 'Prix week-end', low);
      if (config.contract === 'week') return give('price_base', 'Prix semaine');
      break;
    }
    case 'super':
      if (inRanges(config.superRanges, time)) return give('price_sc', 'Heures super creuses', low);
      break;
    case 'tempo': {
      // Un jour Tempo va de 6 h à 6 h le lendemain.
      const known = days?.[localDay(time - 6 * HOUR)];
      const color = COLORS[known] ? known : 'blue';
      const name = `Jour ${known === color ? COLORS[color] : 'de couleur inconnue'}, heures`;
      return cheap
        ? give(`price_${color}_hc`, `${name} creuses`, low)
        : give(`price_${color}_hp`, `${name} pleines`, { dear: color === 'red' });
    }
    case 'ejp': {
      // La pointe va de 7 h à 1 h le lendemain.
      const peak = !cheap && days?.[localDay(time - HOUR)] === 'peak';
      return peak
        ? give('price_peak', 'Pointe EJP', { dear: true })
        : give('price_base', 'Heures normales', low);
    }
  }
  return cheap ? give('price_hc', 'Heures creuses', low) : give('price_hp', 'Heures pleines');
}

/** Heures creuses à montrer et à compter : aucune si le contrat n'en a pas. */
export const cheapHoursOf = (config) =>
  ['base', 'week'].includes(config.contract) ? [] : (config.shownRanges ?? config.ranges);

/** Tarif en ce moment et instant du prochain changement, dans les 24 heures. */
export function rateNow(config, days, now) {
  const rate = rateAt(config, days, now);
  const minute = Math.floor(now / MIN) * MIN;
  const found = { ...rate, off: rate.low, typed: pricesOf(config, now).typed, until: null };
  if (config.contract === 'hc' && !config.ranges.length) return null;
  for (let m = 1; m <= 1440; m += 1)
    if (rateAt(config, days, minute + m * MIN).name !== rate.name)
      return { ...found, until: minute + m * MIN };
  return found;
}

const SOURCES = {
  tempo: 'https://selectra.info/energie/api/tempo',
  ejp: 'https://selectra.info/energie/api/ejp',
};
const colorOf = (kind, day) =>
  kind === 'tempo'
    ? COLORS[day.color] && day.color
    : typeof day.is_ejp === 'boolean'
      ? day.is_ejp
        ? 'peak'
        : 'normal'
      : null;

/** Lit la couleur du jour et du lendemain. Rien d'autre que cette adresse n'est demandé ni envoyé. */
export async function fetchDays(kind, fetcher = fetch) {
  const reply = await fetcher(SOURCES[kind], { signal: AbortSignal.timeout(15e3) });
  if (!reply.ok) throw new Error(`réponse ${reply.status}`);
  const body = await reply.json();
  const days = {};
  for (const day of [body?.today, body?.tomorrow]) {
    const color = day && /^\d{4}-\d\d-\d\d$/.test(day.date) && colorOf(kind, day);
    if (color) days[day.date] = color;
  }
  return days;
}

/** Ce que dit l'appareil, tel quel. Un mot inconnu est relié à un jour par la personne (`house.says`). */
export const sayOf = ({ value, text } = {}) =>
  String(text || (value ?? ''))
    .trim()
    .toLowerCase()
    .slice(0, 60);

/**
 * Couleur donnée par un appareil de Gladys, d'après son texte (« Rouge », « Jour EJP ») ou, pour EJP, 0 ou 1.
 * null si elle n'est pas encore connue.
 */
export function dayFrom(kind, { value, text } = {}, words = {}) {
  const word = String(text ?? '').toLowerCase();
  const own = words[sayOf({ value, text })];
  if (own && (kind === 'tempo' ? COLORS[own] : ['peak', 'normal'].includes(own))) return own;
  if (/inconnu|unknown|pas encore|attente/.test(word)) return null;
  if (kind === 'tempo')
    return /rouge|red/.test(word)
      ? 'red'
      : /blanc|white/.test(word)
        ? 'white'
        : /bleu|blue/.test(word)
          ? 'blue'
          : null;
  if (/normal|pas de|\bnon\b|hors/.test(word)) return 'normal';
  if (/ejp|pointe|peak/.test(word)) return 'peak';
  if (word || value === null || value === undefined) return null;
  return Number(value) === 1 ? 'peak' : Number(value) === 0 ? 'normal' : null;
}

const SILENT = 12 * HOUR; // un appareil muet depuis plus longtemps peut montrer une vieille couleur

/**
 * La même chose pour aujourd'hui et demain. Avant 6 h, certaines intégrations ont déjà changé de jour et
 * d'autres pas : on garde alors ce qui a été lu la veille.
 */
export function daysFrom(kind, { today, tomorrow }, now, words) {
  const clock = new Date(now);
  if (clock.getHours() * 60 + clock.getMinutes() < 6 * 60 + 5) return {};
  const fresh = (f) => f && now - (f.alive ?? f.at) <= SILENT;
  const read = { [localDay(now)]: today, [localDay(now + 24 * HOUR)]: tomorrow };
  return Object.fromEntries(
    Object.entries(read)
      .map(([day, f]) => [day, fresh(f) ? dayFrom(kind, f, words) : null])
      .filter(([, color]) => color),
  );
}

/** Calendrier Tempo ou EJP déjà tenu par Gladys, s'il y en a un : [{ starts_at, value }] → jours. */
export const daysOfCalendar = (kind, entries) =>
  Object.fromEntries(
    entries
      .map(({ starts_at: at, value }) => [
        // Le début d'un jour dans le fuseau du calendrier : midi évite l'heure d'été.
        localDay(new Date(at).getTime() + 12 * HOUR),
        dayFrom(kind, { text: value }),
      ])
      .filter(([, color]) => color),
  );

/** Garde les jours utiles : de la veille au lendemain. */
export const keepDays = (days, now) =>
  Object.fromEntries(Object.entries(days).filter(([day]) => day >= localDay(now - 36 * HOUR)));
