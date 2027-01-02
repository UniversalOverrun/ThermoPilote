// Bilan du mois : ce que chaque pièce a consommé et coûté, face au mois d'avant, à froid égal. Le détail par jour n'est
// gardé que 35 jours (`consommation.js`) : ici, un total par mois et par appareil, pendant dix ans, et un total par jour
// pendant deux mois, pour les 30 derniers jours face aux 30 d'avant.
import { HOUR, MIN, localDay } from './temps.js';

const KEPT = 121; // mois gardés, celui en cours compris : dix ans
const SLIDE = 30; // jours du bilan glissant, aujourd'hui compris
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
const blank = () => ({ use: {}, cold: 0, felt: 0, gap: 0 });
/** Début du jour, `more` jours plus loin. */
const dayOf = (t, more = 0) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + more).getTime();
};
export const monthBack = (now, back) => nameOf(startOf(nameOf(now), -back));

/** Froid dehors et trous de mesure du mois en cours, à chaque passage. */
export function feelMonth(months, { outside, now }) {
  const last = months.at;
  months.at = now;
  const month = ((months.list ??= {})[nameOf(now)] ??= blank());
  const day = ((months.days ??= {})[localDay(new Date(now))] ??= blank());
  if (!last || now <= last) return;
  for (const [sum, from] of [
    [month, startOf(nameOf(now))],
    [day, dayOf(now)],
  ]) {
    const time = Math.min(now - last, now - from);
    if (now - last > HOLD) sum.gap += time;
    else if (outside !== null) {
      sum.cold += Math.max(0, BASE - outside) * (time / DAY);
      sum.felt += time;
    }
  }
}

const NONE = { wh: 0, paid: 0, cost: 0 };
function addDay(sum, used) {
  if (!used) return sum;
  const { hc, hp, paid, cost } = used;
  sum.wh += hc + hp;
  sum.paid += (paid?.hc ?? 0) + (paid?.hp ?? 0);
  sum.cost += (cost?.hc ?? 0) + (cost?.hp ?? 0);
  return sum;
}
/** Un jour à la fois, pour le bilan glissant. */
function keepDays(months, use, first, now) {
  const list = (months.days ??= {});
  for (let from = first; from < now; from = dayOf(from, 1)) {
    const name = localDay(new Date(from));
    for (const [key, past] of Object.entries(use.past)) {
      const time = Math.min(now, dayOf(from, 1)) - Math.max(from, past.from ?? past.since);
      if (time <= 0) continue;
      const day = (list[name] ??= blank());
      const old = day.use[key];
      const used = use.days[name]?.[key];
      if (old?.time > time + HOUR || (old?.wh && !used)) continue; // détail déjà effacé
      day.use[key] = addDay({ time, ...NONE }, used);
    }
  }
  const [oldest, today] = [1 - 2 * SLIDE, 0].map((n) => localDay(new Date(dayOf(now, n))));
  for (const name of Object.keys(list)) if (name < oldest || name > today) delete list[name];
}
/** 30 jours additionnés, à la forme d'un mois. `back` : 0 pour les derniers, 1 pour ceux d'avant. */
function slide(months, back, now) {
  const all = blank();
  const from = dayOf(now, 1 - SLIDE * (back + 1));
  for (let i = 0; i < SLIDE; i += 1) {
    const day = months.days?.[localDay(new Date(dayOf(from, i)))];
    if (!day) continue;
    for (const k of ['cold', 'felt', 'gap']) all[k] += day[k];
    for (const [key, sum] of Object.entries(day.use)) {
      const own = (all.use[key] ??= { time: 0, ...NONE });
      for (const k of Object.keys(own)) own[k] += sum[k];
    }
  }
  return all;
}

/**
 * Totaux par mois, refaits depuis les jours encore gardés. Un mois déjà mieux connu n'est pas remplacé : ses premiers
 * jours ont pu être effacés depuis. `kept` : jours gardés en détail.
 */
export function keepMonths(months, use, { kept, now }) {
  const list = (months.list ??= {});
  const first = new Date(now - kept * DAY).setHours(0, 0, 0, 0);
  keepDays(months, use, first, now);
  const names = new Set(Object.keys(use.days).map((d) => d.slice(0, 7)));
  for (const name of names) {
    const [from, to] = [startOf(name), Math.min(now, startOf(name, 1))];
    for (const [key, past] of Object.entries(use.past)) {
      const begin = Math.max(from, first, past.from ?? past.since);
      if (begin >= to) continue;
      const month = (list[name] ??= blank());
      const old = month.use[key];
      const time = to - begin;
      if (old && old.time > time + HOUR) continue;
      const sum = { time, ...NONE };
      for (const [day, all] of Object.entries(use.days))
        if (day.startsWith(name)) addDay(sum, all[key]);
      month.use[key] = sum;
    }
  }
  for (const name of Object.keys(list))
    if (name < monthBack(now, KEPT - 1) || name > nameOf(now)) delete list[name];
}

/** Mois d'un fichier repris : le mieux connu des deux est gardé. */
export function mergeMonths(months, found) {
  for (const part of ['list', 'days']) {
    const list = (months[part] ??= {});
    for (const [name, theirs] of Object.entries(found?.[part] ?? {})) {
      const own = (list[name] ??= blank());
      for (const [key, sum] of Object.entries(theirs.use))
        if (!own.use[key] || sum.time > own.use[key].time) own.use[key] = sum;
      if (theirs.felt > own.felt) Object.assign(own, { cold: theirs.cold, felt: theirs.felt });
    }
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
    // Sans puissance mesurée : calculé avec les watts saisis.
    if (c.power === null && sum.wh) total.about = true;
  }
  if (!total.time) return null;
  return {
    ...(total.about ? { about: true } : {}),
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
 * compteur général. `sliding` : les 30 derniers jours face aux 30 d'avant, au lieu du mois. Rend
 * { month, before, from, to, rows, total, cold, note }. `expected` : ce que le rythme du mois d'avant aurait donné, sur
 * autant de jours et avec le même froid ; null quand la comparaison tromperait.
 */
export function monthReport(months, parts, { back = 0, now, sliding = false }) {
  const name = monthBack(now, back);
  const before = monthBack(now, back + 1);
  const [own, old] = sliding
    ? [slide(months, 0, now), slide(months, 1, now)]
    : [months.list?.[name], months.list?.[before]];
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
    sliding,
    from: sliding ? dayOf(now, 1 - SLIDE) : startOf(name),
    to: sliding ? now : Math.min(now, startOf(name, 1) - 1),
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
      ...(is.about ? { about: true } : {}),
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
      // Avec un compteur général, le total est mesuré.
      ...(!whole && rows.some((r) => r.about) ? { about: true } : {}),
      kwh: rows.reduce((s, r) => s + r.kwh, 0),
      cost:
        real.length && real.every((r) => r.cost !== null)
          ? real.reduce((s, r) => s + r.cost, 0)
          : null,
      expected: all ? used.reduce((s, r) => s + r.expected, 0) : null,
    },
  };
}

const known = (months) =>
  Object.keys(months.list ?? {})
    .filter((name) => Object.keys(months.list[name].use).length)
    .sort();
/** Mois et années à proposer, du plus récent au plus ancien. */
export function periodsOf(months) {
  const names = known(months).reverse();
  return { months: names, years: [...new Set(names.map((n) => n.slice(0, 4)))] };
}
/** Le bilan d'un mois « 2027-01 ». */
export function reportOf(months, parts, { month, now }) {
  const [a, b] = [nameOf(now), month].map((n) => n.split('-').map(Number));
  return monthReport(months, parts, { back: (a[0] - b[0]) * 12 + a[1] - b[1], now });
}
/** Années, mois par mois : [{ year, list: [12 × { kwh, cost } ou null], kwh, cost }]. */
export function yearsOf(months, parts, { years, now }) {
  const names = known(months);
  return years.map((year) => {
    const list = Array.from({ length: 12 }, (_, i) => {
      const month = `${year}-${String(i + 1).padStart(2, '0')}`;
      return names.includes(month) ? reportOf(months, parts, { month, now }).total : null;
    });
    const real = list.filter(Boolean);
    return {
      year,
      list,
      months: real.length,
      ...(real.some((m) => m.about) ? { about: true } : {}),
      kwh: real.reduce((s, m) => s + m.kwh, 0),
      cost: real.every((m) => m.cost !== null) ? real.reduce((s, m) => s + m.cost, 0) : null,
    };
  });
}
