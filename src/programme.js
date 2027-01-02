// Programme du jour : ce que chaque pièce a fait depuis minuit, et ce qui est prévu jusqu'à demain soir. L'avenir vient
// de `decide`, la vraie décision, rejouée toutes les 5 minutes avec l'heure avancée : aucune règle n'est refaite ici.
import { currentRange, hotNow, trackWater, waterPlan } from './ballon.js';
import { holdOver } from './consigne.js';
import { decide } from './decision.js';
import { itemsOf } from './maison.js';
import { presenceAt } from './presence.js';
import { MODES, tanksOf } from './reglages.js';
import { HOUR, MIN, clock, inRanges, localDay, parseRanges } from './temps.js';

const STEP = 5 * MIN;
const ALL = [...MODES, 'Arrêt'];
const OUTSIDE = 7; // °C dehors, sans météo
export const midnight = (now, days = 0) => {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
};

/** Numéro du mode, gardé dans les relevés pour montrer la journée passée. */
export const modeCode = (mode) => (ALL.includes(mode) ? ALL.indexOf(mode) : null);

/** Ajoute [t, end[ à la suite, ou prolonge le dernier morceau s'il dit la même chose. */
function push(list, part) {
  const last = list.at(-1);
  const same =
    last &&
    Math.abs(last.end - part.from) < 20 * MIN &&
    ['mode', 'target', 'early'].every((k) => last[k] === part[k]);
  if (same) last.end = part.end;
  else {
    if (last && last.end > part.from) last.end = part.from;
    list.push({ ...part });
  }
}

/** La journée déjà passée, d'après les relevés faits tous les quarts d'heure. */
function pastOf({ rows, house, tanks, now, from }) {
  const rooms = Object.fromEntries(house.rooms.map((r) => [r.id, []]));
  const waters = Object.fromEntries(tanks.map((t) => [t.id, []]));
  const mine = rows.filter((r) => r.t >= from - 15 * MIN && r.t < now);
  mine.forEach((row, i) => {
    // Un relevé vaut jusqu'au suivant. Un trou plus long reste vide : Thermopilote était arrêté.
    const next = mine[i + 1]?.t ?? now;
    const start = Math.max(row.t, from);
    const end = next - row.t > 35 * MIN ? row.t + 15 * MIN : next;
    if (end <= from) return;
    for (const room of house.rooms) {
      const [, , aim = null, code = null] = row.rooms?.[room.id] ?? [];
      // Relevés d'avant cette version : le mode se retrouve d'après la température visée.
      const guess = ALL.includes(row.mode) ? row.mode : null;
      const known =
        guess && room.t[ALL.indexOf(guess)] === aim
          ? guess
          : MODES.find((_, k) => room.t[k] === aim);
      const mode = code === null ? (known ?? guess) : ALL[code];
      if (mode && (aim !== null || mode === 'Arrêt'))
        push(rooms[room.id], { from: start, end, mode, target: aim, early: false });
    }
    for (const { id } of tanks)
      if (row.on?.includes(id))
        push(waters[id], { from: start, end, mode: 'eau', target: null, early: false });
  });
  return { rooms, waters };
}

/**
 * Qui sera là : la présence du moment, qui change aux heures fixes ou apprises de chacun. `sure` : faux si
 * quelqu'un n'a pas encore d'habitudes connues, il garde alors sa présence du moment.
 */
function crowd({ people, house, peopleHabits, now }) {
  const expected = (p, t) => {
    if (p.how === 'hours') return inRanges(parseRanges(`${p.a}-${p.b}`), t);
    const chance = presenceAt({ ...house, people: [p] }, peopleHabits?.[p.id] ?? {}, t, now);
    return chance === null ? null : chance >= (house.probM === 'man' ? house.prob / 100 : 0.55);
  };
  let list = people.map((p) => ({ ...p }));
  const before = new Map(list.map((p) => [p.id, expected(p, now)]));
  return {
    /** Ses heures de présence sont connues. */
    knows: (id) => before.get(id) !== null,
    sure: house.habit !== 'auto' || people.every((p) => before.get(p.id) !== null),
    at(t, trip) {
      list = list.map((p) => {
        const next = expected(p, t);
        const changes = next !== null && next !== before.get(p.id);
        before.set(p.id, next);
        return changes ? { ...p, in: next } : p;
      });
      // Une absence prévue passe avant les habitudes.
      if (trip && t >= trip.from && t - STEP < trip.from)
        list = list.map((p) => ({ ...p, in: false }));
      else if (trip && t >= trip.back && t - STEP < trip.back)
        list = list.map((p) => ({ ...p, in: true }));
      else if (trip && t > trip.from && t < trip.back && !list.some((p) => p.in && p.stays))
        list = list.map((p) => ({ ...p, in: people.some((q) => q.in) && now > trip.from && p.in }));
      return list;
    },
  };
}

/** Minutes du jour où une plage commence ou finit : le programme y coupe ses pas, pour donner l'heure exacte. */
const edgesOf = (lists) => [
  ...new Set(lists.flatMap((ranges) => (ranges ?? []).flatMap((r) => [r.from, r.to]))),
];
function cutAt(edges, t, end) {
  const date = new Date(t);
  const minute = date.getHours() * 60 + date.getMinutes();
  const start = Math.floor(t / MIN) * MIN;
  const cuts = edges.map((e) => start + ((e - minute + 1440) % 1440) * MIN);
  return Math.min(end, ...cuts.filter((c) => c > t));
}

/**
 * Le ballon allumé consomme-t-il encore ? Jusqu'au temps prévu au plus, ou à l'arrêt annoncé sur sa carte. Eau chaude depuis une plage d'avant : seulement de quoi remplacer l'eau utilisée depuis.
 */
function stillHeats({ hours, stopAt }, memory, ranges, t) {
  const { day } = memory;
  const range = currentRange(ranges, t);
  const hotAt = Math.max(memory.restAt ?? 0, memory.fullAt ?? 0);
  if (!day?.hot || !range) return !day?.hot && (stopAt > t || (day?.used ?? 0) < hours - 1 / 120);
  if (hotAt >= range.start) return false;
  const again = (hours / 1.1) * Math.min(1, (range.start - hotAt) / (24 * HOUR));
  return (day.part?.slot === range.end ? day.part.h : 0) < Math.max(0.25, again);
}

/** Ce qui est prévu de `given.now` à `until`. `given` : ce que la vraie décision vient de recevoir. */
function* nextOf(given, until) {
  const { config, learned } = given;
  let { house } = given;
  const tanks = tanksOf(house, config);
  const waters = structuredClone({ wh: learned.water ?? {}, ...learned.waters });
  const rooms = Object.fromEntries(house.rooms.map((r) => [r.id, []]));
  const heats = Object.fromEntries(tanks.map((t) => [t.id, []]));
  const temps = structuredClone(given.temps);
  const holds = { ...given.holds };
  const readings = structuredClone(
    Object.fromEntries(
      tanks.map((t) => [
        t.id,
        (t.id === 'wh' ? given.whReading : given.tankReadings?.[t.id]) ?? null,
      ]),
    ),
  );
  const who = crowd(given);
  const folk = Object.fromEntries(given.people.map((p) => [p.id, []]));
  const outside = given.outside ?? OUTSIDE;
  let trip = null;
  let empty = given.emptyHours ?? 0;
  let { started, early, tripLock } = given;
  const trips = {}; // dernier calcul de l'absence, repris tant que le retour est loin
  const rates = new Map(); // prix déjà cherchés : les mêmes heures reviennent à chaque pas
  const edges = edgesOf([config.nightRanges, ...tanks.map((x) => x.config.ranges)]);
  let end;
  for (let t = given.now; t < until; t = end) {
    yield;
    end = cutAt(edges, t, Math.min(until, Math.floor(t / STEP) * STEP + STEP));
    const people = t === given.now ? given.people : who.at(t, trip);
    const home = people.some((p) => p.in) || !people.length;
    for (const p of people)
      if (who.knows(p.id) || (trip && t >= trip.from))
        push(folk[p.id], { from: t, end, mode: p.in ? 'oui' : 'non' });
    // Revenu : l'absence est finie.
    if (home && trip && t >= trip.back) house = { ...house, abs: { ...house.abs, on: false } };
    const plan = decide({
      ...given,
      rates,
      trips,
      house,
      people,
      now: t,
      temps,
      holds,
      // La mesure, les fenêtres, les portes et le soleil ne valent que pour maintenant.
      meter: null,
      meterAt: undefined,
      balance: undefined,
      windows: {},
      doors: [],
      sun: null,
      sunState: {},
      virtual: {},
      readings: {},
      whReading: readings.wh,
      tankReadings: readings,
      learned: { ...learned, water: waters.wh, waters },
      emptyHours: empty,
      started,
      early,
      tripLock,
    });
    // Une chauffe qui commence entre deux pas : même heure que « Prochaine chauffe » du chauffe-eau.
    end = Math.min(end, ...plan.waters.map((w) => w.next).filter((x) => x > t));
    ({ trip, started, tripLock } = plan);
    early = plan.ahead.early;
    empty = home ? 0 : empty + (end - t) / HOUR;
    for (const room of house.rooms) {
      const own = plan.rooms[room.id];
      if (holds[room.id] && holdOver(holds[room.id], own, t)) delete holds[room.id];
      const target = own.mode === 'Arrêt' ? null : own.hold ? own.hold.t : own.usual;
      const mode = own.hold && own.hold.t === null ? 'Arrêt' : (own.hold?.mode ?? own.mode);
      const ahead =
        !own.hold &&
        !own.fixed &&
        (Boolean(own.started) || (!home && plan.mode !== 'Absence')) &&
        ['Confort', 'Nuit', 'Éco'].includes(own.mode);
      push(rooms[room.id], {
        from: t,
        end,
        mode: ALL.includes(mode) ? mode : own.mode,
        target,
        early: ahead,
      });
      // La température suit : elle monte à la vitesse apprise, et baisse doucement chauffage éteint.
      const temp = temps[room.id];
      if (temp?.t == null) continue;
      const hours = (end - t) / HOUR;
      const warm = temp.t + (learned.rates?.[room.id] ?? 1) * hours;
      const tau = learned.cooling?.[room.id] || 40;
      const cool = outside + (temp.t - outside) * Math.exp(-hours / tau);
      temps[room.id] = {
        ...temp,
        t:
          target !== null && temp.t < target
            ? Math.min(target, warm)
            : Math.max(cool, target ?? -50),
        // En été, la clim descend à sa vitesse ; sans elle, la pièce suit la température dehors.
        ...(plan.cooling
          ? {
              t:
                own.cool && target !== null && cool > target
                  ? Math.max(target, temp.t - plan.cools[room.id] * hours)
                  : cool,
            }
          : {}),
      };
    }
    for (const tank of plan.waters) {
      const own = tanks.find((x) => x.id === tank.id);
      waters[tank.id] ??= {};
      // Le thermostat a déjà coupé : la chauffe est finie, pas seulement en pause.
      if (t === given.now && tank.on && tank.resting) waters[tank.id] = hotNow(waters[tank.id], t);
      const memory = waters[tank.id];
      memory.run = tank.on ? (tank.run ?? null) : null;
      if (!tank.dev) continue;
      const before = readings[tank.id];
      const warm = tank.on && stillHeats(tank, memory, own.config.ranges, t);
      if (warm) push(heats[tank.id], { from: t, end, mode: 'eau', target: null, early: false });
      readings[tank.id] = {
        ...before,
        on: tank.on,
        power: warm ? tank.power : 0,
        powerAt: end,
        // État inconnu au départ : pas un changement, donc pas de repos à attendre.
        changedAt: before && before.on !== tank.on ? t : (before?.changedAt ?? 0),
      };
      trackWater(memory, {
        ranges: own.config.ranges,
        plan: waterPlan({ config: own.config, house }),
        reading: readings[tank.id],
        people: people.filter((p) => p.in).length,
        now: end,
      });
      // La plage finit après une chauffe assez longue : l'eau est chaude, la nuit n'a rien à compléter.
      const range = currentRange(own.config.ranges, t);
      const { day } = memory;
      if (range && end >= range.end && !day.hot && day.used * 1.1 >= tank.hours) {
        day.hot = true;
        memory.fullAt = memory.restAt = end;
      }
    }
  }
  return { rooms, waters: heats, people: folk, sure: who.sure };
}

const joined = (parts, lists, key) => {
  const list = lists[key] ?? [];
  const all = [...(parts[key] ?? [])].map((p) => ({ ...p }));
  for (const part of list) push(all, part);
  return all;
};

/**
 * Le programme : { now, days: [aujourd'hui, demain], next: [changements à venir, ceux de demain], sure }. Chaque jour : { from, end, rooms, waters }, avec pour
 * chaque pièce chauffée ses morceaux [{ from, end, mode, target, early }].
 */
export function programme(given, rows) {
  const steps = stepsOf(given, rows);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
const SLICE = 20; // ms : au-delà, la main est rendue à la commande et aux cartes
/** Le même, en plusieurs morceaux : rien d'autre n'attend pendant ce calcul. `stale()` vrai : il ne sert plus, il s'arrête. */
export async function programmeBySlices(given, rows, stale = () => false) {
  const steps = stepsOf(given, rows);
  for (let from = performance.now(); ;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() - from < SLICE) continue;
    await new Promise((resolve) => setImmediate(resolve));
    if (stale()) return null;
    from = performance.now();
  }
}
function* stepsOf(given, rows) {
  const { house, config, now } = given;
  const tanks = tanksOf(house, config).filter((t) => t.dev);
  const from = midnight(now);
  const past = pastOf({ rows, house, tanks, now, from });
  const next = yield* nextOf(given, midnight(now, 2));
  const heated = house.rooms.filter((r) => itemsOf(house, r, 'heater').length);
  const lines = [
    ...heated.map((r) => ({ id: r.id, name: r.name, parts: joined(past.rooms, next.rooms, r.id) })),
    ...tanks.map((t) => ({
      id: t.id,
      name: t.name,
      water: true,
      parts: joined(past.waters, next.waters, t.id),
    })),
  ];
  const day = (n) => {
    const [a, b] = [midnight(now, n), midnight(now, n + 1)];
    return {
      from: a,
      end: b,
      lines: lines.map((line) => ({
        ...line,
        parts: line.parts
          .filter((p) => p.end > a && p.from < b)
          .map((p) => ({ ...p, from: Math.max(a, p.from), end: Math.min(b, p.end) })),
      })),
    };
  };
  const plan = { now, sure: next.sure, people: next.people, days: [day(0), day(1)] };
  const events = eventsOf(lines, now);
  return { ...plan, next: [0, 1].map((n) => upcoming(plan, events, n)) };
}

/** Les changements à venir, un par ligne : [{ at, text, water }]. Les pièces qui changent ensemble sont réunies. */
function eventsOf(lines, now) {
  const found = new Map();
  const rooms = lines.filter((l) => !l.water);
  for (const line of lines)
    line.parts.forEach((part, i) => {
      // L'eau chauffe en ce moment : sa ligne reste dans la liste, avec l'heure de la fin.
      if (line.water && part.from <= now && part.end > now)
        found.set(`${part.end}|${line.id}`, { at: part.end, what: 'fin', names: [line.name] });
      if (part.from <= now) return;
      const before = line.parts[i - 1];
      // La chauffe en avance est finie, la pièce garde la même température : rien ne change.
      if (!line.water && before?.mode === part.mode && before.target === part.target) return;
      // Déjà en préchauffe : elle continue vers une autre température.
      if (part.early && before?.early) return;
      const what = line.water ? 'eau' : part.early ? 'avance' : part.mode;
      const key = `${part.from}|${what}`;
      if (!found.has(key)) found.set(key, { at: part.from, what, names: [] });
      found.get(key).names.push(line.name);
    });
  return [...found.values()]
    .sort((a, b) => a.at - b.at)
    .map(({ at, what, names }) => {
      const both = names.join(' et ');
      const who =
        names.length === rooms.length && rooms.length > 1
          ? 'Toute la maison'
          : names.length > 2 || (names.length === 2 && both.length > 26)
            ? `${names.length} pièces`
            : both;
      return {
        at,
        text:
          what === 'eau'
            ? `${names.join(' et ')} : chauffe`
            : what === 'fin'
              ? `${who} : fin de la chauffe`
              : what === 'avance'
                ? `${who} : préchauffe`
                : `${who} : ${what}`,
      };
    });
}

/** Les changements à montrer, dix au plus : ceux des 24 h qui viennent, ou ceux de demain. */
function upcoming({ now, days }, events, day, most = 10) {
  const { from, end } = days[day];
  const list = events.filter((e) => (day ? e.at >= from && e.at < end : e.at < now + 24 * HOUR));
  return list.slice(0, most).map(({ at, text }) => ({
    text,
    at: !day && localDay(at) !== localDay(now) ? `demain, ${clock(at)}` : clock(at),
  }));
}
