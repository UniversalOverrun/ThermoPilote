// Historiques : consommations, coûts et courbes. Les remettre depuis un fichier sans rien compter deux fois, et
// dire où en est leur lecture dans Gladys.
import { joinSpans, PAST } from './consommation.js';
import { HOUR, MIN, localDay } from './temps.js';

const DAY = 24 * HOUR;
const POINTS = 288; // 24 heures, un point toutes les 5 minutes

export const PARTS = ['use', 'whole', 'history', 'marks', 'former'];
export const pastOf = (memory) => Object.fromEntries(PARTS.map((k) => [k, memory[k]]));

/** Réunit deux courbes : un point de `more` n'est ajouté que là où `own` n'en a pas. */
export function mixPoints(own, more, now) {
  const points = [...own];
  let i = 0;
  for (const p of more) {
    while (i < own.length && own[i][0] < p[0] - 4 * MIN) i += 1;
    if (!(own[i]?.[0] <= p[0] + 4 * MIN)) points.push(p);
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
  return {
    ...both(a, b),
    min: a.min + b.min,
    slots,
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
    const reread = own.at >= last || (own.at && !own.left);
    const apart = own.since > last && !reread;
    for (const [day, list] of Object.entries(more.days)) {
      const found = list[key];
      if (!found) continue;
      const days = (use.days[day] ??= {});
      const mine = days[key];
      if (!mine) days[key] = found;
      else if (apart && day === localDay(new Date(own.since))) days[key] = sum(mine, found);
      else if (found.hc + found.hp > mine.hc + mine.hp) days[key] = found;
    }
    const from = Math.min(own.from, theirs.from ?? own.from);
    if (apart && own.left && read(key))
      use.past[key] = {
        ...own,
        from,
        at: last,
        value: 0,
        left: Math.min(own.left, Math.ceil((own.since - last) / DAY)),
      };
    else if (apart) use.past[key] = { ...own, from, since: Math.min(own.since, theirs.since) };
    else use.past[key] = { ...own, from, left: own.since <= last && !theirs.left ? 0 : own.left };
  }
  for (const [key, spans] of Object.entries(more.spans ?? {})) {
    (use.spans ??= {})[key] = joinSpans([...(use.spans[key] ?? []), ...spans], now);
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
