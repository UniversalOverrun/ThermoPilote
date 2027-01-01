// Bilan du mois : ce que chaque pièce a consommé et coûté, face au mois d'avant, à froid égal. Le détail par jour n'est
// gardé que 35 jours (`consommation.js`) : ici, un total par mois et par appareil, pendant un an.
import { HOUR, MIN } from './temps.js';

const KEPT = 13; // mois gardés, celui en cours compris
const HOLD = 10 * MIN; // comme pour la consommation : un passage plus tardif est un trou
const DAY = 24 * HOUR;
const BASE = 18; // °C dehors : au-dessus, une maison n'a presque plus besoin de chauffage
const MILD = 2; // °C sous 18 en moyenne : en dessous, le chauffage ne suit plus le froid
const LEAST = { now: 3, before: 7 }; // jours mesurés avant de comparer
const PRICED = 0.98; // part de l'énergie dont le prix est connu, pour donner un coût

const nameOf = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
/** Début d'un mois « 2027-01 », décalé de `more` mois. */
const startOf = (month, more = 0) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1 + more, 1).getTime();
};
export const monthBack = (now, back) => nameOf(startOf(nameOf(now), -back));

/** Froid dehors et trous de mesure du mois en cours, à chaque passage. */
export function feelMonth(months, { outside, now }) {
  const last = months.at;
  months.at = now;
  const month = ((months.list ??= {})[nameOf(now)] ??= { use: {}, cold: 0, felt: 0, gap: 0 });
  if (!last || now <= last) return;
  const time = Math.min(now - last, now - startOf(nameOf(now)));
  if (now - last > HOLD) {
    month.gap += time;
    return;
  }
  if (outside === null) return;
  month.cold += Math.max(0, BASE - outside) * (time / DAY);
  month.felt += time;
}

/**
 * Totaux par mois, refaits depuis les jours encore gardés. Un mois déjà mieux connu n'est pas remplacé : ses premiers
 * jours ont pu être effacés depuis. `kept` : jours gardés en détail.
 */
export function keepMonths(months, use, { kept, now }) {
  const list = (months.list ??= {});
  const first = new Date(now - kept * DAY).setHours(0, 0, 0, 0);
  const names = new Set(Object.keys(use.days).map((d) => d.slice(0, 7)));
  for (const name of names) {
    const [from, to] = [startOf(name), Math.min(now, startOf(name, 1))];
    for (const [key, past] of Object.entries(use.past)) {
      const begin = Math.max(from, first, past.from ?? past.since);
      if (begin >= to) continue;
      const month = (list[name] ??= { use: {}, cold: 0, felt: 0, gap: 0 });
      const old = month.use[key];
      const time = to - begin;
      if (old && old.time > time + HOUR) continue;
      const sum = { time, wh: 0, paid: 0, cost: 0 };
      for (const [day, all] of Object.entries(use.days)) {
        if (!day.startsWith(name) || !all[key]) continue;
        const { hc, hp, paid, cost } = all[key];
        sum.wh += hc + hp;
        sum.paid += (paid?.hc ?? 0) + (paid?.hp ?? 0);
        sum.cost += (cost?.hc ?? 0) + (cost?.hp ?? 0);
      }
      month.use[key] = sum;
    }
  }
  for (const name of Object.keys(list))
    if (name < monthBack(now, KEPT - 1) || name > nameOf(now)) delete list[name];
}

/** Mois d'un fichier repris : le mieux connu des deux est gardé. */
export function mergeMonths(months, found) {
  const list = (months.list ??= {});
  for (const [name, theirs] of Object.entries(found?.list ?? {})) {
    const own = (list[name] ??= { use: {}, cold: 0, felt: 0, gap: 0 });
    for (const [key, sum] of Object.entries(theirs.use))
      if (!own.use[key] || sum.time > own.use[key].time) own.use[key] = sum;
    if (theirs.felt > own.felt) Object.assign(own, { cold: theirs.cold, felt: theirs.felt });
  }
}

/** Ce qu'une pièce a pris dans le mois. Un contacteur partagé est réparti entre ses chauffages. */
function partOf(month, circuits, ids) {
  const total = { time: 0, wh: 0, paid: 0, cost: 0 };
  for (const [key, c] of Object.entries(circuits)) {
    const share = c.items.filter((id) => ids.includes(id)).length / c.items.length;
    const sum = month?.use[key];
    if (!share || !sum) continue;
    total.time = Math.max(total.time, sum.time);
    for (const k of ['wh', 'paid', 'cost']) total[k] += sum[k] * share;
  }
  if (!total.time) return null;
  return {
    days: Math.max(0, total.time - month.gap) / DAY,
    kwh: total.wh / 1000,
    cost: total.wh >= 1 && total.paid >= total.wh * PRICED ? total.cost : null,
  };
}

/** °C sous 18, en moyenne sur le mois. null si la météo manquait plus de la moitié du temps. */
const coldOf = (month, days) =>
  month && month.felt >= (days * DAY) / 2 && month.felt > 0
    ? month.cold / (month.felt / DAY)
    : null;

/**
 * Bilan d'un mois, `back` mois en arrière. `parts` : [{ id, heats, circuits, ids }], `heats` : suit le froid dehors, `whole` :
 * compteur général. Rend
 * { month, before, from, to, rows, total, cold, note }. `expected` : ce que le rythme du mois d'avant aurait donné, sur
 * autant de jours et avec le même froid ; null quand la comparaison tromperait.
 */
export function monthReport(months, parts, { back = 0, now }) {
  const name = monthBack(now, back);
  const before = monthBack(now, back + 1);
  const [own, old] = [months.list?.[name], months.list?.[before]];
  const found = parts
    .map((p) => ({
      ...p,
      is: partOf(own, p.circuits, p.ids),
      was: partOf(old, p.circuits, p.ids),
    }))
    .filter((p) => p.is);
  // Ce que le compteur général voit en plus des appareils suivis.
  const whole = found.find((p) => p.whole);
  const tracked = found.filter((p) => !p.whole);
  if (whole) {
    found.splice(0, found.length, ...tracked);
    const rest = (k) => {
      const every = tracked.map((p) => p[k]).filter(Boolean);
      const all = whole[k];
      // Compteur ajouté après les appareils : sa part ne couvre pas les mêmes jours.
      if (!all || every.some((e) => Math.abs(e.days - all.days) > 1)) return null;
      const sum = (f) => every.reduce((s, e) => s + e[f], 0);
      const known = all.cost !== null && every.every((e) => e.cost !== null || e.kwh < 0.001);
      return {
        days: all.days,
        kwh: Math.max(0, all.kwh - sum('kwh')),
        cost: known ? Math.max(0, all.cost - sum('cost')) : null,
      };
    };
    const is = rest('is');
    if (is) found.push({ id: 'other', heats: false, is, was: rest('was') });
  }
  const base = {
    month: name,
    before,
    from: startOf(name),
    to: Math.min(now, startOf(name, 1) - 1),
    rows: [],
  };
  if (!found.length) return { ...base, total: null, cold: null, note: 'vide' };
  const longest = (k) => Math.max(0, ...found.map((p) => p[k]?.days ?? 0));
  const days = { now: longest('is'), before: longest('was') };
  const cold = { now: coldOf(own, days.now), before: coldOf(old, days.before) };
  const same = cold.now !== null && cold.before !== null && cold.before >= MILD && cold.now >= MILD;
  const rows = found.map(({ id, heats, is, was }) => {
    const enough = was && is.days >= LEAST.now && was.days >= LEAST.before;
    const factor = !heats ? 1 : same ? cold.now / cold.before : null;
    return {
      id,
      kwh: is.kwh,
      cost: is.cost,
      days: is.days,
      expected: enough && factor !== null ? (was.kwh / was.days) * is.days * factor : null,
    };
  });
  const used = rows.filter((r) => r.kwh >= 0.05 || r.expected >= 0.05);
  const all = used.length > 0 && used.every((r) => r.expected !== null);
  const real = rows.filter((r) => r.kwh >= 0.001);
  const note =
    days.before === 0
      ? 'premier'
      : days.now < LEAST.now
        ? 'tot'
        : days.before < LEAST.before
          ? 'court'
          : cold.now === null || cold.before === null
            ? 'meteo'
            : !same
              ? 'doux'
              : null;
  return {
    ...base,
    days,
    rows,
    cold: same ? cold.now - cold.before : null,
    note,
    gap: (own?.gap ?? 0) / DAY,
    total: {
      kwh: rows.reduce((s, r) => s + r.kwh, 0),
      cost:
        real.length && real.every((r) => r.cost !== null)
          ? real.reduce((s, r) => s + r.cost, 0)
          : null,
      expected: all ? used.reduce((s, r) => s + r.expected, 0) : null,
    },
  };
}
