// Consommation et heures de chauffe de chaque contacteur, calculées avec sa puissance mesurée.
import { HOUR, MIN, inRanges, localDay } from './temps.js';

const KEPT = 35; // jours gardés
const DETAILED = 8; // jours gardés demi-heure par demi-heure
const HOLD = 10 * MIN; // une mesure plus vieille ne dit plus rien
const HEATS = 50; // W
const PAUSE = 4 * MIN; // une pause plus courte (thermostat du radiateur) ne coupe pas la période
export const PAST = 30; // jours relus dans l'historique de Gladys

export const emptyUse = () => ({ last: null, days: {}, past: {}, spans: {} });

/** Ajoute `power` watts entre deux instants, découpés par demi-heure (heures creuses, jour). */
function add(days, key, from, to, power, ranges) {
  // `ranges` : les heures creuses de chaque jour, ou une fonction quand elles changent selon le jour.
  const low = typeof ranges === 'function' ? ranges : (t) => inRanges(ranges, t);
  for (let t = from; t < to;) {
    const end = Math.min(to, (Math.floor(t / (30 * MIN)) + 1) * 30 * MIN);
    const date = new Date(t);
    const day = ((days[localDay(date)] ??= {})[key] ??= { hc: 0, hp: 0, min: 0, slots: {} });
    // Milieu du morceau : les heures creuses peuvent changer en cours de demi-heure.
    day[low((t + end) / 2) ? 'hc' : 'hp'] += (power * (end - t)) / HOUR;
    if (power >= HEATS) {
      const minutes = (end - t) / MIN;
      const slot = date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
      day.min += minutes;
      day.slots[slot] = Math.min(30, (day.slots[slot] ?? 0) + minutes);
    }
    t = end;
  }
}

/** Réunit des périodes de chauffe [début, fin] qui se touchent ou presque, et oublie les vieilles. */
export function joinSpans(spans, now) {
  const joined = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from - last[1] <= PAUSE) last[1] = Math.max(last[1], to);
    else if (to > now - 24 * HOUR) joined.push([from, to]);
  }
  return joined;
}

/** Contacteurs suivis : { clé de la mesure: { on, power, items } }. */
export function circuitsUsed(readings) {
  const circuits = {};
  for (const [id, reading] of Object.entries(readings)) {
    if (!reading?.known) continue;
    (circuits[reading.measure] ??= { ...reading, items: [] }).items.push(id);
  }
  return circuits;
}

/** Compte ce qui a été consommé depuis la lecture précédente. `watts(id)` : sans mesure. */
export function countUse(use, circuits, { ranges, now, watts }) {
  const before = use.last;
  use.last = now;
  const oldest = (days) => localDay(new Date(now - days * 24 * HOUR));
  for (const [day, list] of Object.entries(use.days)) {
    if (day < oldest(KEPT)) delete use.days[day];
    else if (day < oldest(DETAILED)) for (const d of Object.values(list)) d.slots = {};
  }
  for (const [key, c] of Object.entries(circuits)) {
    use.past[key] ??= { since: now, left: PAST, from: now };
    if (!before || now <= before || now - before > HOLD) continue;
    const power = !c.on ? 0 : (c.power ?? c.items.reduce((s, id) => s + watts(id), 0));
    if (power >= 1) add(use.days, key, before, now, power, ranges);
    if (power >= HEATS)
      (use.spans ??= {})[key] = joinSpans([...(use.spans[key] ?? []), [before, now]], now);
  }
}

/**
 * Relit un jour d'historique dans Gladys, du plus ancien au plus récent. `read(clé, minutes,
 * décalage)` rend les mesures. Rend true s'il reste quelque chose à relire.
 */
export async function readPast(use, key, { ranges, now, read, factor = 1 }) {
  const past = use.past[key];
  if (!past?.left) return false;
  const day = 24 * HOUR;
  const start = past.since - past.left * day;
  const offset = Math.max(0, Math.round((now - start - day) / MIN));
  let states;
  try {
    states = await read(key, 1440, offset);
  } catch (error) {
    // Pas d'historique pour cet appareil : inutile d'insister. Sinon, on réessaiera.
    if (![400, 403, 404, 422].includes(error.status)) throw error;
    past.left = 0;
    return false;
  }
  if (use.past[key] !== past) return false;
  for (const state of states) {
    const at = new Date(state.created_at).getTime();
    const value = Number(state.value) * factor;
    if (!Number.isFinite(at) || !Number.isFinite(value) || at >= past.since) continue;
    if (past.at && at > past.at && past.value >= 1)
      add(use.days, key, past.at, Math.min(at, past.at + HOLD), past.value, ranges);
    if (!past.at || at > past.at) {
      past.from = Math.min(past.from, at);
      Object.assign(past, { at, value });
    }
  }
  past.left -= 1;
  return past.left > 0;
}

/** Relit une seule fois les périodes de chauffe des dernières 24 h, pour ne pas partir de zéro. */
export async function readSpans(use, key, { now, read, factor = 1 }) {
  if (use.spansRead?.[key]) return;
  let states = [];
  try {
    states = await read(key, 1440, 0);
  } catch (error) {
    if (![400, 403, 404, 422].includes(error.status)) throw error;
  }
  const found = [];
  let last = null;
  for (const state of states) {
    const at = new Date(state.created_at).getTime();
    const value = Number(state.value) * factor;
    if (!Number.isFinite(at) || !Number.isFinite(value) || at > now) continue;
    if (last && at > last.at && last.value >= HEATS)
      found.push([last.at, Math.min(at, last.at + HOLD)]);
    last = { at, value };
  }
  (use.spans ??= {})[key] = joinSpans([...(use.spans[key] ?? []), ...found], now);
  (use.spansRead ??= {})[key] = true;
}

/** Bilan d'une pièce ou du chauffe-eau. Un contacteur partagé est réparti entre ses chauffages. */
export function useOf(use, circuits, ids, now) {
  const parts = Object.entries(circuits)
    .map(([key, c]) => [key, c.items.filter((id) => ids.includes(id)).length / c.items.length, c])
    .filter(([, share]) => share > 0);
  if (!parts.length) return null;
  const of = (time) => {
    const day = localDay(new Date(time));
    const total = { day, hc: 0, hp: 0, min: 0, slots: {} };
    for (const [key, share] of parts) {
      const d = use.days[day]?.[key];
      if (!d) continue;
      total.hc += d.hc * share;
      total.hp += d.hp * share;
      // Deux chauffages en même temps : la pièce chauffe, on ne compte pas deux fois le temps.
      total.min = Math.max(total.min, d.min);
      for (const [slot, m] of Object.entries(d.slots))
        total.slots[slot] = Math.max(total.slots[slot] ?? 0, m);
    }
    return total;
  };
  const noon = new Date(now).setHours(12, 0, 0, 0);
  const days = Array.from({ length: PAST }, (_, i) => of(noon - (PAST - 1 - i) * 24 * HOUR));
  const sum = (list) => {
    const [hc, hp, min] = ['hc', 'hp', 'min'].map((k) => list.reduce((s, d) => s + d[k], 0));
    return { hc: hc / 1000, hp: hp / 1000, kwh: (hc + hp) / 1000, hours: min / 60 };
  };
  const date = new Date(now);
  const current = date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
  const [yesterday, today] = days.slice(-2);
  return {
    today: sum([today]),
    week: sum(days.slice(-7)),
    month: sum(days),
    days: days.map((d) => ({ day: d.day, ...sum([d]) })),
    // Les 24 dernières heures sur un cadran : après l'heure actuelle, c'est hier.
    dial: Array.from({ length: 48 }, (_, i) => (i <= current ? today : yesterday).slots[i] ?? 0),
    spans: joinSpans(
      parts.flatMap(([key]) => use.spans?.[key] ?? []),
      now,
    ),
    since: Math.min(...parts.map(([key]) => use.past[key]?.from ?? now)),
    reading: parts.some(([key]) => use.past[key]?.left > 0),
    guessed: parts.some(([, , c]) => c.power === null),
  };
}
