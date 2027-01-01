// Contrat d'électricité déjà connu de Gladys : lu dans son format commun, quelle que soit l'intégration.
import { HOUR, MIN, formatRanges } from './temps.js';

const SLOT = 15 * MIN;
const DAY = 24 * HOUR;
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const KINDS = ['consumption', 'fixed', 'tax', 'demand'];
const WHENS = [
  'time',
  'weekdays',
  'months',
  'season',
  'dates',
  'calendar',
  'not_calendar',
  'tier',
  'power_threshold',
];

/** Horloge d'un autre fuseau : { date, md, month, week, min }. */
function clockIn(zone) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (time) => {
    const p = Object.fromEntries(format.formatToParts(time).map((x) => [x.type, x.value]));
    const date = `${p.year}-${p.month}-${p.day}`;
    return {
      date,
      md: `${p.month}-${p.day}`,
      month: +p.month,
      week: WEEK[new Date(`${date}T12:00Z`).getUTCDay()],
      min: +p.hour * 60 + +p.minute,
    };
  };
}
const minutes = (text) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};
const before = (date) => new Date(Date.parse(`${date}T12:00Z`) - DAY).toISOString().slice(0, 10);
const has = (wanted, value) =>
  value !== undefined && [wanted].flat().some((v) => String(v) === String(value));
// Une fin avant le début passe minuit, une fin égale au début couvre tout le jour.
const inside = ([a, b], m) => (b > a ? m >= a && m < b : m >= a || m < b);

/** Ce que Thermopilote ne sait pas lire dans ce contrat, ou null s'il sait tout lire. */
function problem(contract) {
  if (contract.pricing_mode === 'delegated')
    return 'son prix est calculé par l’intégration, heure par heure';
  const parts = contract.tariff?.components;
  if (contract.tariff?.tariff_version !== 1 || !Array.isArray(parts)) return 'format inconnu';
  const use = parts.filter((p) => p.kind === 'consumption');
  if (!use.length) return 'aucun prix du kWh';
  const rules = use.flatMap((p) => p.rules ?? []);
  if (
    parts.some((p) => !KINDS.includes(p.kind)) ||
    rules.some((r) => Object.keys(r.when ?? {}).some((k) => !WHENS.includes(k)))
  )
    return 'format inconnu';
  return null;
}

/** Valeurs d'un calendrier (couleur du jour, jour férié, prix du marché) à un instant. */
function calendarReader(
  { granularity = 'day', timezone, day_starts_at: starts, entries = [] },
  zone,
) {
  const local = clockIn(timezone || zone);
  const daily = granularity === 'day';
  const size = granularity === 'fifteen_minutes' ? SLOT : 2 * SLOT;
  const values = new Map(
    entries.map(({ starts_at: at, value }) => {
      const time = Date.parse(at);
      return [daily ? local(time).date : time, value];
    }),
  );
  const first = starts ? minutes(starts) : 0;
  return (time) => {
    if (!daily) return values.get(Math.floor(time / size) * size);
    const { date, min } = local(time);
    return values.get(min < first ? before(date) : date);
  };
}

/** Prix du kWh d'un contrat : (instant) → { price, label }, price null si le marché n'est pas connu. */
function pricer(contract, calendars) {
  const local = clockIn(contract.timezone);
  const read = Object.fromEntries(
    Object.entries(calendars ?? {}).map(([k, c]) => [k, calendarReader(c, contract.timezone)]),
  );
  const match = (when = {}, t, now) =>
    (!when.time || when.time.some((slot) => inside(slot.map(minutes), now.min))) &&
    (!when.weekdays || when.weekdays.includes(now.week)) &&
    (!when.months || when.months.includes(now.month)) &&
    (!when.season ||
      (when.season.from <= when.season.to
        ? now.md >= when.season.from && now.md <= when.season.to
        : now.md >= when.season.from || now.md <= when.season.to)) &&
    (!when.dates ||
      (now.date >= when.dates.from && (!when.dates.to || now.date <= when.dates.to))) &&
    Object.entries(when.calendar ?? {}).every(([k, v]) => has(v, read[k]?.(t))) &&
    Object.entries(when.not_calendar ?? {}).every(([k, v]) => !has(v, read[k]?.(t))) &&
    // Prix par paliers : on compte avec le premier. La puissance de pointe n'est pas connue d'avance.
    !(when.tier && (when.tier.from_kwh ?? when.tier.from_kwh_per_day) > 0) &&
    !when.power_threshold;
  const priceOf = (spec, t) => {
    if (!spec?.price_from_calendar) return spec?.price;
    const value = read[spec.price_from_calendar]?.(t);
    return typeof value === 'number'
      ? value * (spec.multiplier ?? 1) + (spec.offset ?? 0)
      : undefined;
  };
  return (t) => {
    const now = local(t);
    const parts = {};
    let [price, label] = [0, null];
    for (const part of contract.tariff.components) {
      if (part.kind === 'consumption') {
        const rule = part.rules?.find((r) => match(r.when, t, now)) ?? part.fallback;
        const own = priceOf(rule, t);
        const spec = own === undefined ? part.fallback : rule;
        const value = own ?? priceOf(part.fallback, t);
        if (value === undefined) return { price: null, label: null };
        parts[part.key] = value;
        label ??= spec?.label ?? null;
        price += value;
      } else if (part.kind === 'tax') {
        const base = (part.applies_to ?? Object.keys(parts)).reduce(
          (s, k) => s + (parts[k] ?? 0),
          0,
        );
        parts[part.key] = (base * part.rate) / 100;
        price += parts[part.key];
      }
    }
    return { price, label };
  };
}

const sorted = (list) => [...list].sort((a, b) => a - b);
const CHEAP = 0.95; // un prix compte comme avantageux s'il est au moins 5 % sous le plus cher
const DEAR = 1.8; // et comme très cher s'il dépasse près de deux fois le prix habituel

/**
 * Contrat prêt à l'emploi. `found` : ce que lit `readDeal`. Rend null s'il n'y a aucun contrat lisible.
 * `at(instant)` donne la même chose que `rateAt`, `usual(instant)` les heures creuses habituelles.
 */
export function makeDeal(found) {
  if (found?.why) return null;
  const list = (found?.contracts ?? []).filter((c) => !problem(c));
  if (!list.length) return null;
  const readers = list.map((contract) => {
    try {
      return {
        contract,
        local: clockIn(contract.timezone),
        read: pricer(contract, found.calendars),
      };
    } catch {
      return null; // fuseau horaire inconnu
    }
  });
  if (readers.some((r) => !r)) return null;
  const slots = new Map();
  const market = list.some((c) => JSON.stringify(c.tariff).includes('"price_from_calendar"'));
  const ruling = (t) =>
    readers.find(({ contract: c, local }) => {
      const { date } = local(t);
      return c.valid_from <= date && (!c.valid_to || date <= c.valid_to);
    }) ?? readers[0];
  const raw = (time) => {
    const t = Math.floor(time / SLOT) * SLOT;
    if (!slots.has(t)) {
      if (slots.size > 20_000) slots.clear();
      const one = ruling(t).read(t);
      // Prix du marché pas encore publié : celui de la veille à la même heure.
      for (let d = 1; one.price === null && d <= 3; d += 1)
        Object.assign(one, { price: ruling(t).read(t - d * DAY).price, guessed: true });
      slots.set(t, one);
    }
    return slots.get(t);
  };
  const sheets = new Map();
  /** Bornes du jour local : au-dessous de `low`, le prix est avantageux. `flat` : un seul prix ce jour-là. */
  const sheet = (time) => {
    const start = new Date(time).setHours(0, 0, 0, 0);
    if (!sheets.has(start)) {
      const all = Array.from({ length: 48 }, (_, i) => raw(start + i * 2 * SLOT).price);
      const day = sorted(all.filter((p) => p !== null));
      const top = day.at(-1);
      const flat = !day.length || day[0] > top * CHEAP;
      // Avec beaucoup de prix dans la journée, les huit heures les moins chères.
      sheets.set(start, {
        flat,
        top,
        day,
        low: flat ? null : Math.min(day[Math.min(15, day.length - 1)], top * CHEAP),
      });
      if (sheets.size > 200) sheets.delete(sheets.keys().next().value);
    }
    return sheets.get(start);
  };
  const around = (time, from, to) => {
    const noon = new Date(time).setHours(12, 0, 0, 0);
    return Array.from({ length: to - from + 1 }, (_, i) => sheet(noon + (from + i) * DAY));
  };
  const at = (time) => {
    const { price, label, guessed = false } = raw(time);
    if (price === null)
      return { key: 'deal', name: 'Prix pas connu', price: 0.2, low: false, dear: false };
    const today = sheet(time);
    const near = around(time, -7, 7);
    const usual = sorted(near.flatMap((d) => d.day));
    const [least, most] = [usual[0], usual.at(-1)];
    const low = today.flat
      ? price <= most * CHEAP && price <= least / CHEAP // jour entier à petit prix, comme un week-end
      : price <= today.low;
    const dear = !low && price > DEAR * usual[usual.length >> 1];
    const plain = low ? 'Heures creuses' : dear ? 'Heures très chères' : 'Heures pleines';
    return { key: 'deal', name: market || !label ? plain : label, price, low, dear, guessed };
  };
  return {
    name: list[0].name,
    currency: list[0].currency,
    market,
    tiers: JSON.stringify(list[0].tariff).includes('"tier"'),
    at,
    /**
     * Heures creuses d'une journée habituelle, pour l'eau et les graphiques. Un jour entier à petit prix ne
     * compte pas. Prix du marché : elles changent chaque jour, on prend celles autour de maintenant.
     */
    ranges(now) {
      const noon = new Date(now).setHours(0, 0, 0, 0);
      const days = Array.from({ length: 7 }, (_, i) => noon + i * DAY).filter(
        (d) => !sheet(d + 12 * HOUR).flat,
      );
      const low = Array.from({ length: 96 }, (_, i) => {
        if (market) {
          const t = noon + i * SLOT;
          return at(t < now - 6 * HOUR ? t + DAY : t).low;
        }
        return days.filter((d) => at(d + i * SLOT).low).length * 2 > days.length;
      });
      if (!low.includes(false) || !low.includes(true)) return [];
      const ranges = [];
      for (let i = 0; i < 96; i += 1)
        if (low[i] && !low[(i + 95) % 96]) {
          let end = i;
          while (low[end % 96]) end += 1;
          ranges.push({ from: i * 15, to: (end * 15) % 1440 });
        }
      return ranges;
    },
    /** Prix d'une journée, pour l'afficher : [{ from, to, name, price, low, dear }]. */
    day(time) {
      const start = new Date(time).setHours(0, 0, 0, 0);
      const parts = [];
      for (let i = 0; i < 96; i += 1) {
        const rate = at(start + i * SLOT);
        const last = parts.at(-1);
        if (last && last.price === rate.price && last.name === rate.name) last.to = (i + 1) * 15;
        else parts.push({ from: i * 15, to: (i + 1) * 15, ...rate });
      }
      return parts.map(({ from, to, name, price, low, dear, guessed }) => ({
        hours: formatRanges([{ from, to: to % 1440 }]),
        name,
        price,
        low,
        dear,
        guessed,
      }));
    },
    toJSON: () => undefined,
  };
}

const usable = (c) =>
  ['active', 'scheduled'].includes(c.status) &&
  (c.direction ?? 'consumption') === 'consumption' &&
  (c.energy_type ?? 'electricity') === 'electricity';

/**
 * Lit les contrats de Gladys. `meter` : compteur choisi, sinon celui du contrat créé en dernier, comme Gladys.
 * Rend { meters, contracts, calendars, why }. `why` : pourquoi le contrat n'est pas lisible.
 */
export async function readDeal({ contracts, calendars, entries }, { meter, now }) {
  const list = (await contracts()).filter(usable);
  const meters = [
    ...new Map(
      list
        .filter((c) => c.status === 'active')
        .map((c) => {
          const ref = c.electric_meter_device?.selector ?? c.electric_meter_device_id;
          return [ref, { ref, label: c.electric_meter_device?.name ?? 'Compteur', name: c.name }];
        }),
    ).values(),
  ];
  const refOf = (c) => c.electric_meter_device?.selector ?? c.electric_meter_device_id;
  const newest = [...list].sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at)),
  )[0];
  const chosen = meters.some((m) => m.ref === meter) ? meter : newest && refOf(newest);
  // Le contrat en cours d'abord, puis ceux déjà prévus.
  const own = list
    .filter((c) => refOf(c) === chosen)
    .sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1))
    .map(({ name, status, currency, timezone, valid_from, valid_to, pricing_mode, tariff }) => ({
      name: String(name).slice(0, 60),
      status,
      currency,
      timezone,
      valid_from,
      valid_to,
      pricing_mode,
      tariff,
    }));
  const active = own.find((c) => c.status === 'active');
  const why = active ? problem(active) : null;
  const wanted = new Set(own.flatMap((c) => (problem(c) ? [] : (c.tariff.calendars ?? []))));
  const known = wanted.size ? await calendars() : [];
  const days = {};
  for (const key of wanted) {
    const sheet = known.find((c) => c.key === key);
    if (!sheet) continue;
    days[key] = {
      granularity: sheet.granularity,
      timezone: sheet.timezone,
      day_starts_at: sheet.day_starts_at,
      entries: await entries(key, now - 9 * DAY, now + 9 * DAY),
    };
  }
  return { meters, contracts: active ? own : [], calendars: days, why, name: active?.name ?? null };
}
