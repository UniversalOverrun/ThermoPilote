// Retour habituel : relancer à l'heure la moins chère, seulement si le gain est réel.
import { HOUR, MIN } from './temps.js';
import { tries } from './absence.js';

const WORTH = 0.05; // part du coût à gagner pour changer l'heure de départ
const SAME = 30 * MIN; // l'arrivée prévue peut bouger d'un quart d'heure à l'autre

/**
 * `usual` : l'heure de départ sans regarder les prix. Rend { at, start, usual, gain, on } quand une autre
 * heure coûte au moins 5 % de moins en arrivant à l'heure, sinon null. `kept` : le choix d'avant, pour ne
 * pas changer d'avis ; une fois parti, le chauffage continue jusqu'à l'arrivée.
 * `tank` : puissance (kW) que le chauffe-eau peut prendre pendant la relance.
 */
export function cheapStart({
  rooms,
  limit,
  tank = 0,
  outside,
  now,
  at,
  usual,
  price,
  kept = null,
}) {
  const same = kept && Math.abs(kept.at - at) <= SAME ? kept : null;
  if (same?.on) return { ...same, at };
  if (!rooms.length || at - now < SAME) return null;
  const plan = (most) =>
    tries(rooms, { from: now, back: at, outside: outside ?? 5, limit: most, price });
  const all = plan(limit);
  const near = (list, time) =>
    list.reduce((a, b) => (Math.abs(b.start - time) < Math.abs(a.start - time) ? b : a));
  // Comparer à chaleur égale : un départ qui laisse froid à l'arrivée coûte moins, mais ne compte pas.
  const warm = all.filter((one) => one.ready);
  if (!warm.length) return null;
  const base = near(warm, Math.max(now, usual));
  // Partir plus tard que d'habitude : il faut que ce soit chaud même si l'eau chauffe en même temps.
  const slow = tank ? plan(Math.max(1, limit - tank)) : all;
  let best = null;
  all.forEach((one, i) => {
    const safe = one.start <= base.start || slow[i].ready;
    if (one.ready && safe && (!best || one.cost <= best.cost)) best = one;
  });
  if (!best || best.start === base.start || !(base.cost > 0)) return null;
  const gain = 1 - best.cost / base.cost;
  if (gain < (same ? 0 : WORTH)) return null;
  return { at, start: best.start, usual: base.start, gain, on: best.start <= now };
}

/**
 * Un degré de plus avant que le prix monte : utile si la chaleur gardée vaut plus que ce qu'elle a coûté.
 * Elle sert quand quelqu'un est là ; d'ici là, une partie s'échappe (`tau`, en heures). `price(t)` et
 * `chance(t)`, null quand on ne sait pas si quelqu'un sera là.
 */
export function storeHeat({ now, left, price, chance, threshold, tau = 60 }) {
  if (left === null || left > 60) return false;
  const end = now + left * MIN;
  const cost = price(now) * (1 + WORTH);
  for (let gap = 0; gap <= 12; gap += 0.5) {
    const there = chance(end + gap * HOUR);
    if (there !== null && there < threshold) continue;
    // Sans ce degré, il aurait fallu chauffer un peu avant l'arrivée, puis pendant deux heures.
    const from = end + Math.max(0, gap - 1) * HOUR;
    const later = Math.min(price(from), price(from + 2 * HOUR));
    return later * Math.exp(-(gap + 1) / tau) >= cost;
  }
  return false;
}
