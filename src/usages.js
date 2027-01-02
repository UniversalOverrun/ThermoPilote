// Mode de chaque pièce, selon qui l'utilise, pour quoi et à quelles heures.
import { nextArrival } from './presence.js';
import { MIN, clock, formatRanges, parseRanges } from './temps.js';

/** Activités proposées. `auto` : heures habituelles, faute de savoir qui est dans la pièce. */
export const ACTIVITIES = {
  sleep: { label: 'Dormir', mode: 'Nuit' },
  live: { label: 'Vivre, se détendre', mode: 'Confort' },
  cook: { label: 'Cuisiner', mode: 'Confort', auto: '07:00-08:30, 11:45-13:30, 18:30-20:30' },
  eat: { label: 'Manger', mode: 'Confort', auto: '07:00-08:30, 12:00-13:30, 19:00-20:30' },
  work: { label: 'Travailler', mode: 'Confort', auto: '08:30-12:00, 13:30-18:00', days: 'week' },
  wash: { label: 'Se laver', mode: 'Confort', auto: '06:30-09:00, 18:30-22:00' },
};
/** Modes qu'une plage peut demander, à leur place dans les températures d'une pièce. */
export const SLOT_MODES = ['Confort', 'Nuit', 'Éco'];
export const DAYS = ['all', 'week', 'end'];
const STEP = 5 * MIN;
const LONGEST = 240; // minutes d'avance au plus
const MOVES = 30 * MIN; // une arrivée prévue peut bouger d'un quart d'heure à l'autre
// Refroidir puis réchauffer pour une courte pause ne gagne presque rien et prend de la puissance.
// Des heures estimées sont moins sûres : il faut une pause plus longue pour changer de mode.
const PAUSE = { man: 180, auto: 360 }; // minutes

/** Plages et jours d'une activité. Dormir suit l'horaire de nuit, vivre le reste du temps. */
export function hoursOf(use, nightRanges) {
  if (use.how === 'man') {
    const ranges = parseRanges(use.h.map(([from, to]) => `${from}-${to}`).join(','));
    if (ranges.length) return { ranges, days: use.days };
  }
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

/**
 * Une activité dont les plages ne demandent pas toutes le même mode : une part par mode, avec ses seules plages.
 * Les autres restent entières.
 */
function byMode(use) {
  const usual = ACTIVITIES[use.act].mode;
  const own = use.how === 'man' ? use.h.filter(([a, b]) => parseRanges(`${a}-${b}`).length) : [];
  const modes = [...new Set(own.map((slot) => slot[2] ?? usual))];
  if (!modes.length) return [{ part: use, mode: usual }];
  return modes.map((mode) => ({
    mode,
    part: { ...use, h: own.filter((slot) => (slot[2] ?? usual) === mode) },
  }));
}

/** Heures estimées de chaque activité, pour les afficher et servir de départ à un choix manuel. */
export const estimates = (nightRanges) =>
  Object.fromEntries(
    Object.keys(ACTIVITIES).map((act) => {
      const { ranges, days } = hoursOf({ act, how: 'auto' }, nightRanges);
      const h = formatRanges(ranges).split(', ').filter(Boolean);
      return [act, { h: h.map((slot) => slot.split('-')), days }];
    }),
  );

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
/** Types de pièce proposés, et ce qu'on y fait d'habitude. Une pièce peut en avoir plusieurs. */
export const ROOM_TYPES = {
  kitchen: ['cook', 'eat'],
  living: ['live'],
  dining: ['eat'],
  bedroom: ['sleep'],
  office: ['work'],
  bath: ['wash'],
  wc: [],
  hall: [],
  other: [],
};
const NAMES = [
  ['kitchen', /\b(cuisine|kitchen)\b/],
  ['living', /\b(salon|sejour|living)\b/],
  ['dining', /\b(manger|sam|dining)\b/],
  ['bedroom', /\b(chambres?|chb|bedroom)\b/],
  ['office', /\b(bureau|atelier|office)\b/],
  ['bath', /\b(bains?|douche|sdb|sde|bathroom)\b/],
  ['wc', /\b(wc|toilettes?|toilet)\b/],
  ['hall', /\b(couloir|palier|entree|hall|escalier)\b/],
];

const plain = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const SMALL = new Set(
  'le la les l un une de du des d a au aux et en the of ma mon mes notre petit petite grand grande nouvelle nouveau piece sans nom'.split(
    ' ',
  ),
);
/** Premier mot utile du nom : « Le QG de Léo » donne « qg », jamais le prénom. */
const headWord = (name) =>
  plain(name)
    .split(' ')
    .find((word) => word.length > 1 && !SMALL.has(word) && !/^\d+$/.test(word));

/**
 * Le nom est libre et ne sert qu'à préremplir le type quand il est évident, ou déjà appris
 * (`words` : { mot: types }). Un nom inconnu donne une liste vide : l'interface demande.
 */
export function guessTypes(name, words = {}) {
  const text = plain(name);
  const known = NAMES.filter(([, pattern]) => pattern.test(text)).map(([type]) => type);
  if (known.length) return known;
  const word = text.split(' ').find((w) => Object.hasOwn(words, w));
  return word ? words[word] : [];
}

/** Apprend le mot d'un nom inconnu quand son type vient d'être choisi. Reste dans cette maison. */
export function learnWords(rooms, words) {
  const next = new Map(Object.entries(words));
  for (const room of rooms) {
    const word = headWord(room.name);
    if (!room.types?.length || !word || guessTypes(room.name).length) continue;
    next.delete(word);
    next.set(word, room.types);
  }
  return Object.fromEntries([...next].slice(-100));
}

/** Nombre de lettres à changer pour passer d'un mot à l'autre. */
export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}
const SPELLED = {
  kitchen: ['cuisine'],
  living: ['salon', 'sejour'],
  bedroom: ['chambre'],
  office: ['bureau'],
  bath: ['douche'],
  wc: ['toilette'],
  hall: ['couloir', 'palier'],
};
/** Type le plus proche d'un nom mal écrit, seulement proposé. null s'il n'y en a aucun. */
export function closestType(name) {
  let best = null;
  for (const word of plain(name).split(' '))
    for (const [type, list] of Object.entries(SPELLED))
      for (const right of list) {
        const d = distance(word, right);
        if (d <= (right.length >= 7 ? 2 : 1) && (!best || d < best.d)) best = { type, d };
      }
  return best?.type ?? null;
}

/** Pièces dont le type est à demander, avec la proposition la plus proche. */
export const unknownRooms = (house) =>
  house.rooms
    .filter((r) => !r.types && headWord(r.name) && !guessTypes(r.name, house.words).length)
    .map((r) => ({ id: r.id, near: closestType(r.name) }));

export const typesOf = (room, words) => room.types ?? guessTypes(room.name, words);
const PASSING = ['hall', 'wc'];
const estimated = (act) => ({ act, who: [], how: 'auto' });
const usual = (room, words) => [
  ...new Set(typesOf(room, words).flatMap((type) => ROOM_TYPES[type])),
];

/**
 * Pièce où chacun est sans doute, en ce moment. La présence connue est celle de la maison : c'est
 * une estimation, qui sert à la priorité.
 * Rend { [personne]: { act, rooms } }.
 */
export function likelyRooms({ house, people, config, now }) {
  const options = house.rooms.flatMap((room) =>
    room.uses?.length
      ? room.uses.map((use) => ({ room, use }))
      : usual(room, house.words).map((act) => ({
          room,
          use: estimated(act),
          guessed: true,
        })),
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
 * `home` : mode de toute la maison. Il reste valable pour une pièce de type inconnu ou « Autre », et
 * pendant une absence prévue, une relance ou un mode choisi à la main. Sans activité remplie, ce
 * sont celles estimées d'après le type de la pièce qui s'appliquent. Un mode fixe les remplace.
 */
export function roomMode({
  room,
  home,
  plan,
  people,
  config,
  phase,
  habits,
  temp,
  rate,
  now,
  early = null,
  started = null,
}) {
  if (config.summer || !config.auto || phase.phase === 'away') return home;
  // Une pièce en mode fixe y revient directement, sans passer par Confort.
  if (phase.phase === 'restart' && !room.fix) return home;
  if (room.fix)
    // Hors-gel est déjà plus bas qu'Absence.
    return home.mode === 'Absence' && room.fix !== 'Hors-gel'
      ? home
      : { mode: room.fix, why: 'Mode fixe choisi pour cette pièce', fixed: true };
  const uses = room.uses?.length ? room.uses : usual(room, plan.words).map(estimated);
  if (!uses.length) {
    // On ne fait que traverser un couloir, un palier ou des toilettes.
    const types = typesOf(room, plan.words);
    const passing = types.length > 0 && types.every((type) => PASSING.includes(type));
    return passing && home.mode === 'Confort' ? { mode: 'Éco', why: 'Lieu de passage' } : home;
  }
  const threshold = plan.probM === 'man' ? plan.prob / 100 : 0.55;
  const found = [];
  let anyone = false;
  const known = [];
  const missing = new Map();
  const parts = uses.flatMap((use, index) => byMode(use).map((own) => ({ ...own, index })));
  for (const { index, mode, part: use } of parts) {
    const { label } = ACTIVITIES[use.act];
    const hours = hoursOf(use, config.nightRanges);
    const target = use.t ?? room.t[SLOT_MODES.indexOf(mode)];
    const own = { mode, act: use.act, use: index, t: use.t ?? null, target };
    const who = use.who.length ? people.filter((p) => use.who.includes(p.id)) : people;
    const here = who.filter((p) => p.in);
    const present = !who.length || here.length > 0;
    anyone ||= present;
    if (present) known.push({ hours, how: use.how });
    if (!present) for (const p of who) missing.set(p.id, p);
    if (present && activeAt(hours, now)) {
      found.push({ ...own, why: `${label}${here.length ? ` : ${names(here)}` : ''}` });
      continue;
    }
    // Prochaine utilisation : l'heure de début, et la personne doit être là ou attendue.
    const from = present
      ? now + STEP
      : Math.min(
          ...who.map(
            (p) =>
              nextArrival(
                { ...plan, people: [p] },
                habits[p.id] ?? {},
                now,
                threshold,
                early ? 24 : 4,
              )?.at ?? Infinity,
          ),
        );
    const lead =
      plan.adv === 'fix'
        ? plan.advMin
        : Math.min(LONGEST, Math.max(5, temp == null ? 30 : ((target - temp) / rate) * 60));
    // Une chauffe lancée en avance va jusqu'au bout : la pièce monte, l'avance nécessaire diminue, et le
    // radiateur s'arrêterait puis repartirait plusieurs fois.
    const same = started?.use === index && (started.mode ?? mode) === mode;
    const kept = same ? (started.at + MOVES - now) / MIN : 0;
    const ahead = Math.max(lead, kept);
    // Heure de départ choisie d'après les prix : elle vaut pour ce qui sert dès l'arrivée.
    const first = !present && early ? early.at + 15 * MIN : -Infinity;
    for (let t = from; t <= Math.max(first, now + ahead * MIN); t += STEP) {
      if (!activeAt(hours, t)) continue;
      if (t <= first && !early.on) break;
      if (t > first && t > now + ahead * MIN) break;
      // Heure exacte du début : trouvée par pas de 5 min, elle glisserait à chaque minute.
      let start = Math.floor(t / MIN) * MIN;
      while (start - MIN >= (present ? now : from) && activeAt(hours, start - MIN)) start -= MIN;
      found.push({
        ...own,
        why: `${label} vers ${clock(start)} : chauffage lancé en avance`,
        early: true,
        started: { use: index, mode, at: start },
      });
      break;
    }
  }
  // Deux activités en même temps : la plus chaude passe devant.
  found.sort((a, b) => b.target - a.target);
  const best =
    found.find((f) => f.mode === 'Confort' && !f.early) ??
    found.find((f) => f.mode === 'Confort') ??
    found.find((f) => !f.early) ??
    found[0];
  if (best) {
    const { mode, why, act, use, t, started: run } = best;
    return { mode, why, act, use, t, ...(run && { started: run }) };
  }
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
