// Consommation et heures de chauffe de chaque contacteur, calculées avec sa puissance mesurée.
import { HOUR, MIN, inRanges, localDay } from './temps.js';

export const KEPT = 35; // jours gardés
const POWERED = 3; // jours où l'énergie de chaque demi-heure est gardée
const HOLD = 10 * MIN; // une mesure plus vieille ne dit plus rien
const HEATS = 50; // W
const PAUSE = 4 * MIN; // une pause plus courte (thermostat du radiateur) ne coupe pas la période
export const PAST = 30; // jours relus dans l'historique de Gladys

export const emptyUse = () => ({ last: null, days: {}, past: {}, spans: {} });

/** `ranges` : les heures creuses de chaque jour, ou une fonction quand elles changent selon le jour. */
const lowOf = (ranges) => (typeof ranges === 'function' ? ranges : (t) => inRanges(ranges, t));

/** Ajoute `power` watts entre deux instants, découpés par demi-heure (heures creuses, jour). */
function add(days, key, from, to, power, ranges, cost = () => null) {
  const low = lowOf(ranges);
  for (let t = from; t < to;) {
    const end = Math.min(to, (Math.floor(t / (30 * MIN)) + 1) * 30 * MIN);
    const date = new Date(t);
    const day = ((days[localDay(date)] ??= {})[key] ??= { hc: 0, hp: 0, min: 0, slots: {} });
    // Milieu du morceau : les heures creuses peuvent changer en cours de demi-heure.
    const middle = (t + end) / 2;
    const part = low(middle) ? 'hc' : 'hp';
    const energy = (power * (end - t)) / HOUR;
    day[part] += energy;
    const slot = date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
    (day.wh ??= {})[slot] = (day.wh[slot] ?? 0) + energy;
    const price = cost(middle);
    if (price !== null) pay(day, part, energy, price);
    if (power >= HEATS) {
      const minutes = (end - t) / MIN;
      day.min += minutes;
      day.slots[slot] = Math.min(30, (day.slots[slot] ?? 0) + minutes);
    }
    t = end;
  }
}

/** `paid` : énergie dont le prix est connu (Wh) ; `cost` : ce qu'elle a coûté. Un jour passé garde son prix. */
function pay(day, part, energy, price) {
  (day.paid ??= { hc: 0, hp: 0 })[part] += energy;
  (day.cost ??= { hc: 0, hp: 0 })[part] += (energy / 1000) * price;
}

/**
 * Donne un prix à l'énergie déjà comptée qui n'en a pas : historique relu, prix saisis après coup. `again` :
 * recompte aussi le reste, quand un prix a été corrigé. Un jour dont le prix n'est pas connu reste tel quel.
 */
export function priceUse(use, { ranges, cost, again = false }) {
  const low = lowOf(ranges);
  for (const [date, list] of Object.entries(use.days)) {
    let slots = null;
    for (const day of Object.values(list))
      for (const part of ['hc', 'hp']) {
        const free = day[part] - (again ? 0 : (day.paid?.[part] ?? 0));
        if (free < 1) continue;
        slots ??= Array.from({ length: 48 }, (_, i) => {
          const t = new Date(`${date}T12:00`).setHours(i >> 1, (i % 2) * 30 + 15, 0, 0);
          return { part: low(t) ? 'hc' : 'hp', price: cost(t) };
        });
        const same = slots.map((s, i) => ({ ...s, i })).filter((s) => s.part === part);
        if (!same.length || same.some((s) => s.price === null)) continue;
        // Plusieurs prix dans la journée : ceux des demi-heures de chauffe comptent le plus.
        const heated = same.filter((s) => day.slots[s.i] > 0);
        const used = heated.length ? heated : same;
        const weight = (s) => (heated.length ? day.slots[s.i] : 1);
        const price =
          used.reduce((sum, s) => sum + s.price * weight(s), 0) /
          used.reduce((sum, s) => sum + weight(s), 0);
        if (again && day.paid) day.paid[part] = day.cost[part] = 0;
        pay(day, part, free, price);
      }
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
export function countUse(use, circuits, { ranges, now, watts, cost }) {
  const before = use.last;
  use.last = now;
  const oldest = (days) => localDay(new Date(now - days * 24 * HOUR));
  for (const [day, list] of Object.entries(use.days)) {
    if (day < oldest(KEPT)) delete use.days[day];
    else if (day < oldest(POWERED)) for (const d of Object.values(list)) delete d.wh;
  }
  for (const [key, c] of Object.entries(circuits)) {
    use.past[key] ??= { since: now, left: PAST, from: now };
    if (!before || now <= before || now - before > HOLD) continue;
    const power =
      !c.on || (c.power === null && c.idle)
        ? 0
        : (c.power ?? c.items.reduce((s, id) => s + watts(id), 0));
    if (power >= 1) add(use.days, key, before, now, power, ranges, cost);
    if (power >= HEATS)
      (use.spans ??= {})[key] = joinSpans([...(use.spans[key] ?? []), [before, now]], now);
  }
}

const DAY = 24 * HOUR;
/** Début de ce qui est déjà compté sans trou jusqu'à maintenant. */
export const edgeOf = (past) =>
  past.left || past.step || !past.at ? past.since - (past.step ?? 0) * DAY : past.from;

/**
 * Relit un jour d'historique dans Gladys, du plus récent au plus ancien : aujourd'hui et hier sont justes tout de
 * suite. `read(clé, minutes, décalage)` rend les mesures. `past.at` : ce qui précède est déjà compté. Rend true
 * s'il reste quelque chose à relire.
 */
export async function readPast(use, key, { ranges, cost, now, read, factor = 1 }) {
  const past = use.past[key];
  if (!past?.left) return false;
  const edge = edgeOf(past);
  let states;
  try {
    states = await read(key, 1440, Math.max(0, Math.round((now - edge) / MIN)));
  } catch (error) {
    // Pas d'historique pour cet appareil : inutile d'insister. Sinon, on réessaiera.
    if (![400, 403, 404, 422].includes(error.status)) throw error;
    Object.assign(past, { left: 0, no: true });
    return false;
  }
  if (use.past[key] !== past) return false;
  const next = past.next ?? past.since; // plus ancienne mesure déjà lue
  const points = states
    .map((s) => ({ at: new Date(s.created_at).getTime(), value: Number(s.value) * factor }))
    .filter(
      (p) =>
        Number.isFinite(p.at) && Number.isFinite(p.value) && p.at < next && p.at > (past.at ?? 0),
    )
    .sort((a, b) => a.at - b.at);
  past.step = (past.step ?? 0) + 1;
  past.left -= 1;
  // La dernière d'avant, gardée avec sa valeur, va jusqu'à la première relue.
  if (!past.left && past.at && past.value >= 1) points.unshift({ at: past.at, value: past.value });
  for (const [i, p] of points.entries()) {
    const to = points[i + 1]?.at ?? past.next;
    if (to && p.value >= 1)
      add(use.days, key, p.at, Math.min(to, p.at + HOLD), p.value, ranges, cost);
  }
  if (points.length) {
    past.next = points[0].at;
    past.from = Math.min(past.from, points[0].at);
  }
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
    // Repris d'un fichier jusque-là : ces périodes-là sont déjà connues, et plus précises.
    if (at <= (use.spansFrom?.[key] ?? 0)) continue;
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
    const total = { day, hc: 0, hp: 0, min: 0, slots: {}, wh: {} };
    for (const k of ['paidHc', 'paidHp', 'costHc', 'costHp']) total[k] = 0;
    for (const [key, share] of parts) {
      const d = use.days[day]?.[key];
      if (!d) continue;
      total.hc += d.hc * share;
      total.hp += d.hp * share;
      total.paidHc += (d.paid?.hc ?? 0) * share;
      total.paidHp += (d.paid?.hp ?? 0) * share;
      total.costHc += (d.cost?.hc ?? 0) * share;
      total.costHp += (d.cost?.hp ?? 0) * share;
      // Deux chauffages en même temps : la pièce chauffe, on ne compte pas deux fois le temps.
      total.min = Math.max(total.min, d.min);
      for (const [slot, e] of Object.entries(d.wh ?? {}))
        total.wh[slot] = (total.wh[slot] ?? 0) + e * share;
      for (const [slot, m] of Object.entries(d.slots))
        total.slots[slot] = Math.max(total.slots[slot] ?? 0, m);
    }
    return total;
  };
  const noon = new Date(now).setHours(12, 0, 0, 0);
  const days = Array.from({ length: PAST }, (_, i) => of(noon - (PAST - 1 - i) * 24 * HOUR));
  /** Sans puissance mesurée : calculé avec les watts saisis. */
  const guessed = parts.some(([, , c]) => c.power === null);
  // Sans puissance mesurée, il n'y a rien à relire.
  const gaps = parts
    .filter(([, , c]) => c.power !== null)
    .map(([key]) => use.past[key])
    .filter((p) => p?.left > 0);
  /** Une partie de ces jours n'est pas encore relue : leur total serait faux. */
  const waits = (list) => {
    const first = new Date(`${list[0].day}T00:00`).getTime();
    const end = new Date(`${list.at(-1).day}T23:59`).getTime();
    return gaps.some((p) => first < edgeOf(p) && end > (p.at ?? 0));
  };
  const sum = (list) => {
    const [hc, hp, min] = ['hc', 'hp', 'min'].map((k) => list.reduce((s, d) => s + d[k], 0));
    const all = (k) => list.reduce((s, d) => s + d[k], 0);
    // Un coût n'est donné que si presque toute l'énergie a un prix connu.
    const cost = (energy, paid, value) => (energy >= 1 && paid >= energy * 0.98 ? value : null);
    const [paidHc, paidHp, costHc, costHp] = ['paidHc', 'paidHp', 'costHc', 'costHp'].map(all);
    const reading = waits(list);
    return {
      ...(reading ? { reading } : {}),
      ...(guessed ? { about: true } : {}),
      hc: hc / 1000,
      hp: hp / 1000,
      kwh: (hc + hp) / 1000,
      hours: min / 60,
      cost: reading ? null : cost(hc + hp, paidHc + paidHp, costHc + costHp),
      costHc: cost(hc, paidHc, costHc),
      costHp: cost(hp, paidHp, costHp),
    };
  };
  const date = new Date(now);
  const current = date.getHours() * 2 + Math.floor(date.getMinutes() / 30);
  const [yesterday, today] = days.slice(-2);
  return {
    today: sum([today]),
    week: sum(days.slice(-7)),
    month: sum(days),
    // `slots` : minutes de chauffe par demi-heure.
    days: days.map((d) => ({ day: d.day, slots: d.slots, ...sum([d]) })),
    // Les 24 dernières heures sur un cadran : après l'heure actuelle, c'est hier.
    dial: Array.from({ length: 48 }, (_, i) => (i <= current ? today : yesterday).slots[i] ?? 0),
    // Puissance moyenne de chaque demi-heure, sur les mêmes 24 heures.
    watts: Array.from({ length: 48 }, (_, i) => {
      const hours = i === current ? Math.max(5, date.getMinutes() % 30) / 60 : 0.5;
      return ((i <= current ? today : yesterday).wh[i] ?? 0) / hours;
    }),
    spans: joinSpans(
      parts.flatMap(([key]) => use.spans?.[key] ?? []),
      now,
    ),
    since: Math.min(...parts.map(([key]) => use.past[key]?.from ?? now)),
    reading: parts.some(([key]) => use.past[key]?.left > 0),
    guessed,
  };
}
