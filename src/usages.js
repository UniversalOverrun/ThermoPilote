// Mode de chaque pièce, selon qui l'utilise, pour quoi et à quelles heures.
import { nextArrival } from './presence.js';
import { MIN, clock, parseRanges } from './temps.js';

/** Activités proposées. `auto` : heures habituelles, faute de savoir qui est dans la pièce. */
export const ACTIVITIES = {
  sleep: { label: 'Dormir', mode: 'Nuit' },
  live: { label: 'Vivre, se détendre', mode: 'Confort' },
  cook: { label: 'Cuisiner', mode: 'Confort', auto: '07:00-08:30, 11:45-13:30, 18:30-20:30' },
  eat: { label: 'Manger', mode: 'Confort', auto: '07:00-08:30, 12:00-13:30, 19:00-20:30' },
  work: { label: 'Travailler', mode: 'Confort', auto: '08:30-12:00, 13:30-18:00', days: 'week' },
  wash: { label: 'Se laver', mode: 'Confort', auto: '06:30-09:00, 18:30-22:00' },
};
export const DAYS = ['all', 'week', 'end'];
const STEP = 5 * MIN;
const LONGEST = 240; // minutes d'avance au plus
// Refroidir puis réchauffer pour une courte pause ne gagne presque rien et prend de la puissance.
// Des heures estimées sont moins sûres : il faut une pause plus longue pour changer de mode.
const PAUSE = { man: 180, auto: 300 }; // minutes

/** Plages et jours d'une activité. Dormir suit l'horaire de nuit, vivre le reste du temps. */
export function hoursOf(use, nightRanges) {
  if (use.how === 'man') return { ranges: parseRanges(`${use.a}-${use.b}`), days: use.days };
  const known = ACTIVITIES[use.act];
  if (known.auto) return { ranges: parseRanges(known.auto), days: known.days ?? 'all' };
  const night = nightRanges.length ? nightRanges : parseRanges('22:30-06:30');
  if (use.act === 'sleep') return { ranges: night, days: 'all' };
  const sorted = [...night].sort((a, b) => a.from - b.from);
  return {
    ranges: sorted.map((r, i) => ({ from: r.to, to: sorted[(i + 1) % sorted.length].from })),
    days: 'all',
  };
}

export function activeAt({ ranges, days }, time) {
  const date = new Date(time);
  const m = date.getHours() * 60 + date.getMinutes();
  const today = date.getDay();
  const allowed = (day) => days === 'all' || (days === 'end') === (day === 0 || day === 6);
  return ranges.some(({ from, to }) =>
    from < to
      ? m >= from && m < to && allowed(today)
      : // Une nuit commencée le vendredi reste une nuit de semaine jusqu'au matin.
        (m >= from && allowed(today)) || (m < to && allowed((today + 6) % 7)),
  );
}

/** Durée de la pause en cours entre deux utilisations, jusqu'à `limit` minutes. */
function pauseLength(hours, now, limit) {
  const edge = (way) => {
    for (let m = 0; m < limit; m += 5)
      if (hours.some((h) => activeAt(h, now + way * m * MIN))) return m;
    return limit;
  };
  return edge(-1) + edge(1);
}

// L'endroit le plus probable d'abord, quand plusieurs activités ont lieu à la même heure.
const LIKELY = ['sleep', 'cook', 'eat', 'wash', 'work', 'live'];
const BY_NAME = [
  [/cuisine|kitchen/i, ['cook', 'eat']],
  [/salon|s[ée]jour|salle? [aà] manger|living/i, ['live', 'eat']],
  [/chambre|bedroom/i, ['sleep']],
  [/bureau|travail|atelier|office/i, ['work']],
  [/bain|douche|bath/i, ['wash']],
];
const guess = (room) => (BY_NAME.find(([name]) => name.test(room.name))?.[1] ?? []).slice();

/**
 * Pièce où chacun est sans doute, en ce moment. La présence connue est celle de la maison : c'est
 * une estimation, qui sert à la priorité et ne change jamais le mode d'une pièce.
 * Rend { [personne]: { act, rooms } }.
 */
export function likelyRooms({ house, people, config, now }) {
  const options = house.rooms.flatMap((room) =>
    room.uses?.length
      ? room.uses.map((use) => ({ room, use }))
      : guess(room).map((act) => ({ room, use: { act, who: [], how: 'auto' }, guessed: true })),
  );
  const active = options
    .filter(({ use }) => activeAt(hoursOf(use, config.nightRanges), now))
    .sort(
      (a, b) =>
        (b.use.how === 'man') - (a.use.how === 'man') ||
        LIKELY.indexOf(a.use.act) - LIKELY.indexOf(b.use.act) ||
        a.room.rk - b.room.rk,
    );
  const result = {};
  for (const person of people) {
    if (!person.in) continue;
    const mine = active.filter(({ use }) => !use.who.length || use.who.includes(person.id));
    const best = mine.find(({ use }) => use.who.length && use.act === mine[0].use.act) ?? mine[0];
    if (!best) continue;
    // Plusieurs chambres sans occupant indiqué : on ne sait pas laquelle, elles comptent toutes.
    const same =
      best.guessed && best.use.act === 'sleep'
        ? mine.filter((o) => o.guessed && o.use.act === 'sleep')
        : [best];
    result[person.id] = { act: best.use.act, rooms: same.map((o) => o.room.id) };
  }
  return result;
}

const names = (people) => people.map((p) => p.name).join(' et ');

/**
 * `home` : mode de toute la maison. Il reste valable pour une pièce sans activité, et pendant
 * une absence prévue, une relance ou un mode choisi à la main.
 */
export function roomMode({ room, home, plan, people, config, phase, habits, temp, rate, now }) {
  const uses = room.uses ?? [];
  if (!uses.length || !config.auto || phase.phase === 'away' || phase.phase === 'restart')
    return home;
  const threshold = plan.probM === 'man' ? plan.prob / 100 : 0.55;
  const found = [];
  let anyone = false;
  const known = [];
  const missing = new Map();
  for (const use of uses) {
    const { label, mode } = ACTIVITIES[use.act];
    const hours = hoursOf(use, config.nightRanges);
    const who = use.who.length ? people.filter((p) => use.who.includes(p.id)) : people;
    const here = who.filter((p) => p.in);
    const present = !who.length || here.length > 0;
    anyone ||= present;
    if (present) known.push({ hours, how: use.how });
    if (!present) for (const p of who) missing.set(p.id, p);
    if (present && activeAt(hours, now)) {
      found.push({ mode, why: `${label}${here.length ? ` : ${names(here)}` : ''}` });
      continue;
    }
    // Prochaine utilisation : l'heure de début, et la personne doit être là ou attendue.
    const from = present
      ? now + STEP
      : Math.min(
          ...who.map(
            (p) =>
              nextArrival({ ...plan, people: [p] }, habits[p.id] ?? {}, now, threshold, 4)?.at ??
              Infinity,
          ),
        );
    const target = room.t[mode === 'Nuit' ? 1 : 0];
    const lead =
      plan.adv === 'fix'
        ? plan.advMin
        : Math.min(LONGEST, Math.max(5, temp == null ? 30 : ((target - temp) / rate) * 60));
    for (let t = from; t <= now + lead * MIN; t += STEP) {
      if (!activeAt(hours, t)) continue;
      found.push({
        mode,
        why: `${label} vers ${clock(t)} : chauffage lancé en avance`,
        early: true,
      });
      break;
    }
  }
  const best =
    found.find((f) => f.mode === 'Confort' && !f.early) ??
    found.find((f) => f.mode === 'Confort') ??
    found.find((f) => !f.early) ??
    found[0];
  if (best) return { mode: best.mode, why: best.why };
  if (!anyone) return { mode: 'Absence', why: `Pas à la maison : ${names([...missing.values()])}` };
  const limit = PAUSE[known.every((k) => k.how === 'man') ? 'man' : 'auto'];
  const pause = pauseLength(
    known.map((k) => k.hours),
    now,
    limit,
  );
  if (pause < limit) return { mode: home.mode, why: 'Courte pause : la pièce garde son mode' };
  return { mode: 'Éco', why: 'Pièce non utilisée pendant plusieurs heures' };
}
