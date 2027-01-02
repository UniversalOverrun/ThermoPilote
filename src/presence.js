// Qui est à la maison, et à quels moments d'habitude ?
import { HOUR, MIN, inRanges, parseRanges } from './temps.js';

const QUARTER = 15 * MIN;

/** Présence immédiate de chaque personne : true, false ou null (inconnue). */
export function readPeople(people, index, usersAtHome, now) {
  return people.map((person) => {
    if (person.how === 'hours') {
      return { ...person, in: inRanges(parseRanges(`${person.a}-${person.b}`), now) };
    }
    if (person.how === 'button') return person;
    if (person.how === 'user') {
      return { ...person, in: usersAtHome ? usersAtHome.includes(person.ref) : null };
    }
    const feature = index.features[person.ref];
    const value = feature?.value;
    return { ...person, in: value === null || value === undefined ? null : Number(value) === 1 };
  });
}

/**
 * Présence confirmée : une absence ne compte qu'après `delay` minutes, et une valeur inconnue
 * garde la précédente. `memory` : { [id]: { in, goneAt, at, log } }, modifié sur place. `at` : dernier changement vu.
 * `log` : les changements d'un jour et demi, [[heure, présent]], pour dessiner la journée.
 */
export function confirmPresence(people, memory, now, delay) {
  const ids = new Set(people.map((p) => p.id));
  for (const key of Object.keys(memory)) if (!ids.has(key)) delete memory[key];
  return people.map((person) => {
    const seen = (memory[person.id] ??= { in: person.in ?? true, goneAt: null });
    if (person.in === true) {
      if (!seen.in) seen.at = now;
      seen.in = true;
      seen.goneAt = null;
    } else if (person.in === false && seen.in) {
      seen.goneAt ??= now;
      const direct = person.how === 'button' || person.how === 'hours';
      if (direct || now - seen.goneAt >= delay * MIN) {
        seen.in = false;
        seen.at = seen.goneAt; // parti depuis ce moment, pas depuis la fin du délai
      }
    }
    seen.log ??= [[seen.at ?? now, seen.in]];
    if (seen.log.at(-1)[1] !== seen.in) seen.log.push([seen.at, seen.in]);
    // Le changement d'avant reste : il dit comment la journée a commencé.
    while (seen.log.length > 1 && seen.log[1][0] < now - 36 * HOUR) seen.log.shift();
    if (seen.log.length > 200) seen.log.splice(0, seen.log.length - 200);
    return { ...person, in: seen.in, at: seen.at ?? null, log: seen.log };
  });
}

/**
 * Complète la journée d'avant la première version qui la dessine, au quart d'heure près. `slots` : habitudes de cette
 * personne ; un quart d'heure vu une seule fois dit exactement ce qui s'est passé. `rows` : les relevés, avec le nombre
 * de présents. null : pas connu, rien n'est dessiné.
 */
export function fillDay(seen, { habits, rows, count, from, now }) {
  const first = seen.log?.[0];
  if (!first || seen.filled) return;
  seen.filled = true;
  if (first[0] <= from) return;
  const fresh = habits?.since && now - habits.since < 6 * 24 * HOUR;
  const homes = new Map(rows.map((r) => [Math.floor(r.t / QUARTER), r.home]));
  const past = [];
  for (let t = Math.floor(from / QUARTER) * QUARTER; t < first[0]; t += QUARTER) {
    const slot = fresh && t >= habits.since - QUARTER ? habits.slots?.[slotOf(t)] : null;
    const home = homes.get(t / QUARTER);
    const was =
      slot?.n === 1 ? slot.p === 1 : home === 0 ? false : count && home === count ? true : null;
    if (!past.length || past.at(-1)[1] !== was) past.push([t, was]);
  }
  if (past.at(-1)?.[1] === first[1]) seen.log.shift();
  seen.log.unshift(...past);
}

export const slotOf = (time) => {
  const date = new Date(time);
  return `${date.getDay()}-${date.getHours() * 4 + Math.floor(date.getMinutes() / 15)}`;
};

/**
 * Habitudes : une moyenne glissante par jour de semaine et par quart d'heure.
 * Chaque semaine nouvelle compte pour au moins 1/6, donc les plus récentes pèsent davantage.
 */
export function learnPresence(habits, home, now) {
  const key = slotOf(now);
  const stamp = Math.floor(now / QUARTER);
  if (habits.last === stamp) return;
  habits.last = stamp;
  habits.since ??= now;
  habits.slots ??= {};
  const slot = (habits.slots[key] ??= { p: 0, n: 0 });
  slot.n += 1;
  slot.p += ((home ? 1 : 0) - slot.p) * Math.max(1 / slot.n, 1 / 6);
}

export const habitsReady = (habits, now) =>
  Boolean(habits.since) && now - habits.since >= 28 * 24 * HOUR;

function fixedProbability(people, time) {
  const fixed = people.filter((p) => p.how === 'hours');
  if (!fixed.length) return null;
  return fixed.some((p) => inRanges(parseRanges(`${p.a}-${p.b}`), time)) ? 1 : 0;
}

/** Probabilité que la maison soit occupée à cet instant, ou null si on ne sait pas encore. */
export function presenceAt(house, habits, time, now) {
  if (house.habit === 'auto' && habitsReady(habits, now)) {
    const slot = habits.slots?.[slotOf(time)];
    if (slot?.n) return slot.p;
  }
  return fixedProbability(house.people, time);
}

/** Prochaine arrivée probable dans l'horizon donné (heures), ou null. */
export function nextArrival(house, habits, now, threshold, horizon = 6) {
  // Une arrivée est un passage d'absent à présent. Si la personne devrait déjà être là mais
  // ne l'est pas, on ne chauffe pas la maison vide en l'attendant.
  let before = presenceAt(house, habits, now, now) ?? 0;
  for (let t = Math.ceil(now / QUARTER) * QUARTER; t <= now + horizon * HOUR; t += QUARTER) {
    const p = presenceAt(house, habits, t, now);
    if (p === null) continue;
    if (p >= threshold && before < threshold) return { at: t, p };
    before = p;
  }
  return null;
}
