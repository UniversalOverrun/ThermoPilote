// Historiques : consommations, coûts et courbes. Les remettre depuis un fichier sans rien compter deux fois, et
// dire où en est leur lecture dans Gladys.
import { PAST, edgeOf, joinSpans } from './consommation.js';
import { HOUR, MIN, localDay } from './temps.js';

const DAY = 24 * HOUR;
const NEAR = 2.6 * MIN; // deux points plus proches disent la même chose
const POINTS = 288; // 24 heures, un point toutes les 5 minutes

export const PARTS = ['use', 'whole', 'history', 'marks', 'former'];
export const pastOf = (memory) => Object.fromEntries(PARTS.map((k) => [k, memory[k]]));

/** Réunit deux courbes : un point de `more` n'est ajouté que là où `own` n'en a pas. */
export function mixPoints(own, more, now) {
  const points = [...own];
  let i = 0;
  for (const p of more) {
    while (i < own.length && own[i][0] < p[0] - NEAR) i += 1;
    if (!(own[i]?.[0] <= p[0] + NEAR)) points.push(p);
  }
  return points
    .filter((p) => p[0] > now - DAY && p[0] <= now)
    .sort((a, b) => a[0] - b[0])
    .slice(-POINTS);
}

const both = (a = { hc: 0, hp: 0 }, b = { hc: 0, hp: 0 }) => ({ hc: a.hc + b.hc, hp: a.hp + b.hp });
function sum(a, b) {
  const slots = { ...a.slots };
  for (const [k, m] of Object.entries(b.slots)) slots[k] = Math.min(30, (slots[k] ?? 0) + m);
  const wh = { ...a.wh };
  for (const [k, e] of Object.entries(b.wh ?? {})) wh[k] = (wh[k] ?? 0) + e;
  return {
    ...both(a, b),
    min: a.min + b.min,
    slots,
    wh,
    ...(a.paid || b.paid ? { paid: both(a.paid, b.paid), cost: both(a.cost, b.cost) } : {}),
  };
}

/**
 * Ajoute les consommations d'un fichier de la même maison. Un jour connu des deux côtés garde le plus complet ; un
 * jour commencé dans le fichier et continué ici est additionné, une seule fois. `read(clé)` : Gladys a ces mesures,
 * elles complètent alors ce qui manque entre le fichier et ici.
 */
export function mergeUse(use, more, { now, read }) {
  const last = more.last;
  if (!last) return;
  for (const [key, theirs] of Object.entries(more.past ?? {})) {
    // Lecture jamais finie dans le fichier : Gladys la refera mieux, du début.
    if (theirs.left > 0 && read(key)) continue;
    const own = use.past[key] ?? { since: now, left: PAST, from: now };
    const edge = edgeOf(own);
    const again = own.at >= last; // déjà repris, ou relu au-delà du fichier
    const gap = !again && last < edge;
    const first = localDay(new Date(edge));
    // Gladys relira le début de cette journée : ce qui est compté ici ne doit pas être remplacé.
    const kept = !again && !gap && own.left && read(key) && localDay(new Date(last)) === first;
    for (const [day, list] of Object.entries(more.days)) {
      const found = list[key];
      if (!found) continue;
      const days = (use.days[day] ??= {});
      const mine = days[key];
      if (!mine) days[key] = found;
      else if (gap && day === first) days[key] = sum(mine, found);
      else if (kept && day === first) continue;
      else if (found.hc + found.hp > mine.hc + mine.hp) days[key] = found;
    }
    const from = Math.min(own.from, theirs.from ?? own.from);
    if (again) use.past[key] = { ...own, from };
    else if (own.left && read(key)) {
      // Gladys complète entre le fichier et ici, ou le début de la première journée comptée ici.
      const floor = gap ? last : new Date(edge).setHours(0, 0, 0, 0);
      use.past[key] = { ...own, from, at: floor, value: 0, left: Math.ceil((edge - floor) / DAY) };
      if (!gap && localDay(new Date(last)) !== first) use.past[key].left = 0;
    } else if (gap) use.past[key] = { ...own, from, since: Math.min(own.since, theirs.since) };
    else use.past[key] = { ...own, from };
  }
  for (const [key, spans] of Object.entries(more.spans ?? {})) {
    // Le fichier est plus précis que les mesures relues dans Gladys, jusqu'à sa date.
    const here = (use.spans?.[key] ?? [])
      .filter(([, to]) => to > last)
      .map(([from, to]) => [Math.max(from, last), to]);
    (use.spans ??= {})[key] = joinSpans([...here, ...spans], now);
    if (!use.spansRead?.[key]) (use.spansFrom ??= {})[key] = last;
  }
}

/** Courbes des dernières 24 heures et consommations. Modifie `memory`. */
export function mergePast(memory, past, { now, rooms, meter, read }) {
  if (past.use) mergeUse(memory.use, past.use, { now, read });
  if (past.whole && meter) mergeUse(memory.whole, past.whole, { now, read: () => true });
  for (const id of rooms) {
    const points = past.history?.[id];
    if (points) memory.history[id] = mixPoints(memory.history[id] ?? [], points, now);
    const own = memory.marks[id] ?? [];
    const marks = (past.marks?.[id] ?? []).filter(([t]) => t < (own[0]?.[0] ?? now));
    // Même consigne qu'à la fin du fichier : ce n'est pas un changement.
    const same =
      marks.length && own.length && String(marks.at(-1).slice(1)) === String(own[0].slice(1));
    memory.marks[id] = [...marks, ...own.slice(same ? 1 : 0)];
  }
  memory.former ??= past.former;
}

/**
 * Avancement de la lecture dans Gladys. `list` : { group, name, total, left, no, wait }, en jours. `no` : Gladys n'a
 * pas ces mesures ; `wait` : elle ne répond pas pour celles-là. Ni l'un ni l'autre ne retient le pourcentage.
 */
export function progressOf(list) {
  const groups = {};
  let [total, done] = [0, 0];
  const lost = { no: [], wait: [] };
  for (const x of list) {
    const g = (groups[x.group] ??= { total: 0, done: 0, days: 0, read: 0 });
    const out = x.no ? 'no' : x.wait && x.left ? 'wait' : null;
    if (out) {
      if (!lost[out].includes(x.name)) lost[out].push(x.name);
      continue;
    }
    g.total += 1;
    g.done += x.left ? 0 : 1;
    g.days += x.total;
    g.read += x.total - x.left;
    total += x.total;
    done += x.total - x.left;
  }
  return {
    busy: done < total,
    percent: total ? Math.floor((100 * done) / total) : 100,
    groups,
    ...lost,
  };
}
