// Temps de chauffe du ballon : au plus quelques heures par jour, calées sur la fin des heures creuses.
import { HOUR, MIN, clock, inRanges, parseRanges } from './temps.js';

const WEEK = 7 * 24 * HOUR;
const HOT = 60; // °C dans le ballon
const DEFAULT = 3; // heures, tant que rien n'est appris

const size = ({ from, to }) => (to - from + 1440) % 1440;
const largest = (ranges) => ranges.reduce((a, b) => (size(b) > size(a) ? b : a), ranges[0]);

const MORNING = 7 * 60;
const EVENING = 19 * 60;
/** Plage qui finit juste avant l'heure où l'eau sert : elle n'a pas le temps de refroidir. */
const before = (ranges, minute) =>
  ranges.reduce(
    (a, b) => ((minute - b.to + 1440) % 1440 < (minute - a.to + 1440) % 1440 ? b : a),
    ranges[0],
  );

/** En automatique : les horaires « Se laver » choisis par l'utilisateur, s'il y en a. */
function washing(house) {
  let morning = 0;
  let evening = 0;
  for (const room of house?.rooms ?? [])
    for (const use of room.uses ?? []) {
      if (use.act !== 'wash' || use.how !== 'man') continue;
      for (const [a, b] of use.h ?? [])
        for (const range of parseRanges(`${a}-${b}`))
          if (range.from >= 4 * 60 && range.from < 14 * 60) morning += size(range);
          else evening += size(range);
    }
  const all = morning + evening;
  if (!all) return null;
  return morning >= all * 0.7 ? 'morning' : evening >= all * 0.7 ? 'evening' : 'both';
}

/**
 * Où chauffer : `first` est la plage qui ouvre la journée du ballon, `split` partage le temps entre
 * deux plages. Ce qui n'a pas pu chauffer dans la première passe toujours dans la suivante.
 */
export function waterPlan({ config, house }) {
  const { ranges } = config;
  if (!ranges.length) return { first: null, split: false };
  const use = config.wh_use === 'auto' ? washing(house) : config.wh_use;
  if (!use) return { use: null, first: largest(ranges), split: false };
  const [morning, evening] = [before(ranges, MORNING), before(ranges, EVENING)];
  if (use === 'both') return { use, first: morning, split: morning !== evening };
  return { use, first: use === 'evening' ? evening : morning, split: false };
}

/** Début de la journée du ballon : la dernière fois que sa première plage a commencé. */
export function dayStart(first, now) {
  if (!first) return null;
  const start = new Date(now);
  start.setHours(0, first.from, 0, 0);
  if (start.getTime() > now) start.setDate(start.getDate() - 1);
  return start.getTime();
}

/** Plage en cours : { start, end }, ou null hors heures creuses. */
export function currentRange(ranges, now) {
  if (!inRanges(ranges, now)) return null;
  const minute = Math.floor(now / MIN) * MIN;
  let start = minute;
  let end = minute;
  while (minute - start < 24 * HOUR && inRanges(ranges, start - MIN)) start -= MIN;
  while (end - minute < 24 * HOUR && inRanges(ranges, end)) end += MIN;
  return { start, end };
}

/**
 * Reste-t-il sans doute de l'eau chaude ? Oui si le ballon a chauffé dans les 24 h avant cette plage.
 * Sans aucune trace d'une chauffe, non : mieux vaut chauffer.
 */
export function stillWarm(water, range) {
  const before = [water.heatAt, water.heatBefore].filter((t) => t && t <= range.start);
  return before.length > 0 && range.start - Math.max(...before) < 24 * HOUR;
}

/**
 * Fin de la dernière chauffe d'avant cette plage, dans les périodes [début, fin] mesurées ou relues
 * dans l'historique de Gladys. Elle est donc connue même juste après une installation.
 */
export const lastHeat = (spans, range) =>
  Math.max(
    0,
    ...(spans ?? [])
      .filter(([from]) => from < range.start)
      .map(([, to]) => Math.min(to, range.start)),
  );

/** Y a-t-il au moins `hours` heures creuses entre deux moments ? S'arrête dès que c'est sûr. */
export function enoughCheap(ranges, from, to, hours) {
  let left = hours * 60;
  for (let t = from; left > 0 && t < to; t += 5 * MIN) if (inRanges(ranges, t)) left -= 5;
  return left <= 0;
}

/** L'eau du réseau suit la température des derniers jours : plus froide en hiver. */
const cold = (outside) => Math.min(22, Math.max(5, 4 + 0.7 * outside));
const need = (outside) => (outside == null ? null : HOT - cold(outside));

/** Suit la chauffe du jour, et retient ce qu'il a fallu à chaque journée finie avec l'eau chaude. */
export function trackWater(
  memory,
  { ranges, plan, reading, outside = null, people = null, sun = false, now },
) {
  const step = Math.min(10 * MIN, now - (memory.seen ?? now));
  memory.seen = now;
  if (outside !== null) {
    const share = Math.min(1, step / (10 * 24 * HOUR));
    memory.outside = (memory.outside ?? outside) * (1 - share) + outside * share;
  }
  memory.fullAt ??= now;
  const key = dayStart(plan.first, now);
  if (memory.day?.key !== key) {
    const done = memory.day;
    // Un imprévu n'est pas un jour ordinaire : il n'apprend rien.
    if (done?.odd) memory.short = 0;
    else if (done?.sun) memory.short ??= 0;
    else if (done?.hot && done.used >= 0.25)
      memory.full = [
        ...(memory.full ?? []),
        {
          h: Math.round((done.big ?? done.used) * 100) / 100,
          need: need(memory.outside),
          p: done.before ?? null,
        },
      ].slice(-YEAR);
    // Chauffe arrêtée avant la fin : un peu plus de temps la prochaine fois.
    else if (done?.used > 0 && !done.hot) memory.short = Math.min(4, (memory.short ?? 0) + 0.5);
    // Cette journée commence par réchauffer l'eau de la précédente : ce sont ses personnes qui comptent.
    memory.day = { key, used: 0, hot: false, before: done?.people ?? null };
    // L'eau déjà chauffée par le soleil fausse aussi la journée suivante.
    if (done?.noon) memory.day.sun = true;
  }
  const { day } = memory;
  if (memory.surprise) day.odd = true;
  if (sun) Object.assign(day, { sun: true, noon: true });
  if (people !== null) day.people = Math.max(day.people ?? 0, people);
  const range = currentRange(ranges, now);
  // Temps partagé : l'eau a servi entre les deux plages, la seconde chauffe de nouveau.
  if (plan.split && range && day.range !== range.end)
    Object.assign(day, { range: range.end, hot: false });
  if (!reading?.on) return;
  if (reading.power === null || reading.power >= 50) {
    day.used += step / HOUR;
    // La plus longue chauffe du jour dans une même plage : ce qu'il faut pour remplir le ballon d'eau chaude.
    const slot = range?.end ?? 0;
    day.part = { slot, h: (day.part?.slot === slot ? day.part.h : 0) + step / HOUR };
    day.big = Math.max(day.big ?? 0, day.part.h);
    day.heat = now;
    // Dernière chauffe de cette plage, et dernière chauffe d'une plage d'avant.
    const end = range?.end ?? null;
    if (memory.heatRange !== end)
      Object.assign(memory, { heatBefore: memory.heatAt, heatRange: end });
    memory.heatAt = now;
    return;
  }
  // Alimenté sans consommer, avec une mesure plus récente que l'allumage : son thermostat a coupé.
  const since = Math.max(day.heat ?? 0, reading.changedAt ?? 0);
  const fresh = (reading.powerAt ?? 0) > (reading.changedAt ?? 0);
  // Coupé juste avant la fin de la plage : il sera éteint avant dix minutes, et l'eau chaude chaufferait encore la nuit.
  const rest = range && range.end - now <= 3 * MIN ? 2 * MIN : 10 * MIN;
  if (!fresh || now - since < rest) return;
  // L'eau est chaude maintenant, et pas seulement à une heure passée de la journée.
  memory.restAt = now;
  if (day.hot) return;
  day.hot = true;
  memory.fullAt = now;
  memory.short = 0;
}

/**
 * Le thermostat vient de couper : l'eau est chaude, sans attendre les dix minutes de `trackWater`. Sert à prévoir la
 * suite, à la carte comme au programme ; rien n'est appris ici.
 */
export const hotNow = (memory, now) =>
  memory.day && !memory.day.hot
    ? { ...memory, day: { ...memory.day, hot: true }, fullAt: now, restAt: now, short: 0 }
    : memory;

/**
 * Un import remplace ce qui est appris, jamais ce que ce ballon vient de faire : sinon l'eau déjà chaude serait
 * chauffée une deuxième fois. `own` : d'ici, `found` : du fichier.
 */
export function keepDay(own, found, now) {
  const past = (t) => (t <= now ? t : undefined);
  const latest = (key) =>
    Math.max(past(own?.[key]) ?? 0, past(found?.[key]) ?? 0) || own?.[key] || undefined;
  const days = [own?.day, found?.day].filter((d) => d && past(d.key));
  days.sort((a, b) => b.key - a.key);
  const [day, other] = days;
  const mixed =
    other?.key === day?.key && other
      ? {
          ...other,
          ...day,
          used: Math.max(day.used, other.used),
          big: Math.max(day.big ?? 0, other.big ?? 0),
          hot: day.hot || other.hot,
          before: day.before ?? other.before ?? null,
        }
      : day;
  const from = (past(found?.heatAt) ?? 0) > (own?.heatAt ?? 0) ? found : own;
  return {
    ...found,
    seen: own?.seen,
    // Chauffe ou imprévu en cours : repris tant que son heure n'est pas passée.
    run: own?.run ?? (found?.run > now ? found.run : null),
    surprise: own?.surprise ?? (found?.surprise?.until > now ? found.surprise : null),
    day: mixed,
    heatRange: from?.heatRange,
    heatAt: latest('heatAt'),
    heatBefore: latest('heatBefore'),
    restAt: latest('restAt'),
  };
}

/** Jours avec une chauffe complète avant de descendre sous le temps de départ : une semaine habituelle. */
export const LEARNT = 7;
const YEAR = 366; // journées gardées

/**
 * Les 7 journées qui ressemblent le plus à celle qui vient de finir : autant de personnes à la maison, puis le
 * froid dehors le plus proche, puis les plus récentes. Sans 7 journées pareilles, les 7 dernières.
 */
export function daysLike(memory) {
  const all = memory?.full ?? [];
  const people = memory?.day?.before ?? null;
  const now = need(memory?.outside);
  const same = people === null ? [] : all.filter((f) => f.p === people);
  if (same.length < LEARNT) return { days: all.slice(-LEARNT), people: null };
  const far = (f) => (now && f.need ? Math.round(Math.abs(f.need - now) / 2) : 0); // par 3 °C dehors
  const days = same
    .map((f, i) => ({ f, i }))
    .sort((x, y) => far(x.f) - far(y.f) || y.i - x.i)
    .slice(0, LEARNT)
    .map(({ f }) => f);
  return { days, people };
}

/**
 * Temps prévu : la plus longue chauffe de ces 7 journées, avec un peu de marge, corrigée par le froid dehors.
 * Il monte et il descend ; avant une semaine de chauffes complètes, jamais moins que le départ.
 */
export function autoHours(memory = {}) {
  const now = need(memory.outside);
  const past = daysLike(memory).days.map((f) => f.h * 1.1 * (f.need && now ? now / f.need : 1));
  const base = Math.max(past.length < LEARNT ? DEFAULT : 0, ...past);
  return Math.min(12, Math.max(1, Math.ceil((base + (memory.short ?? 0)) * 4 - 0.01) / 4));
}

/** La plus longue chauffe retenue, telle que mesurée, ou null. */
export const longest = (memory) => {
  const { days } = daysLike(memory);
  return days.length ? Math.max(...days.map((f) => f.h)) : null;
};

export const waterHours = (config, memory) =>
  config.wh_time === 'man' ? config.wh_max_hours : autoHours(memory);

const lasting = (hours) => {
  const minutes = Math.round(hours * 60);
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
};

/**
 * Pendant les heures creuses : est-ce le bon moment ? `run` : fin de la plage déjà commencée. `after` :
 * heures gardées à la fin de la plage pour les chauffe-eau suivants, `early` : jours d'avance pour la
 * chauffe complète. `reserve` : heures que celui-ci doit encore chauffer dans cette plage.
 */
export function waterSlot({ config, house, water, now, after = 0, early = 0 }) {
  const range = currentRange(config.ranges, now);
  if (config.wh_time === 'free' || !range) return { on: true };
  const plan = waterPlan({ config, house });
  const key = dayStart(plan.first, now);
  const day = water.day?.key === key ? water.day : { used: 0, hot: false };
  const auto = config.wh_time === 'auto';
  // En automatique, les autres heures creuses de la journée complètent l'eau utilisée depuis : le
  // thermostat du ballon coupe seul. Sauf si tu as choisi « le matin » ou « le soir », à moins qu'une
  // chauffe pour un retour soit déjà commencée.
  if (auto && range.start !== key && (config.wh_use === 'auto' || water.run === range.end))
    return {
      on: true,
      usual: true,
      why: 'Heures creuses, le ballon complète l’eau chaude',
      run: range.end,
      refill: true,
    };
  // L'eau vient d'être chaude dans cette plage : il reste alimenté jusqu'à la fin, pour l'eau utilisée entre-temps.
  if (day.hot && auto && water.run === range.end)
    return {
      on: true,
      usual: true,
      why: 'Heures creuses, ballon déjà chaud',
      run: range.end,
      refill: true,
    };
  if (day.hot)
    return {
      on: false,
      why: `Eau chaude${day.used >= 0.05 ? `, après ${lasting(day.used)} de chauffe` : ''}`,
    };
  const main = range.start === key;
  // Une fois par semaine, le ballon chauffe jusqu'à la coupure de son thermostat, par hygiène.
  if (main && water.fullAt && now - water.fullAt > WEEK - early * 24 * HOUR)
    return { on: true, why: 'Chauffe complète de la semaine', run: range.end, full: true };
  const hours = waterHours(config, water);
  const left = (plan.split && main ? hours / 2 : hours) - day.used;
  // Un temps calculé trop court ne laisse pas l'eau tiède : le thermostat du ballon coupera.
  if (left < 0.5 / 60 && auto && !(plan.split && main))
    return {
      on: true,
      usual: true,
      why: 'Chauffe jusqu’à ce que l’eau soit chaude',
      run: range.end,
    };
  if (left < 0.5 / 60)
    return {
      on: false,
      why:
        plan.split && main
          ? `Moitié du temps du jour atteinte : ${lasting(hours / 2)}`
          : `Temps du jour atteint : ${lasting(hours)}`,
    };
  const end = range.end - after * HOUR;
  const start = end - left * HOUR;
  if (water.run === range.end || now >= start)
    return {
      on: true,
      usual: true,
      why: auto
        ? 'Heures creuses, jusqu’à ce que l’eau soit chaude'
        : `Heures creuses, ${lasting(hours)} par jour au plus`,
      run: range.end,
      reserve: left,
    };
  return {
    on: false,
    usual: true,
    why: `Chauffera de ${clock(start)} à ${clock(end)}, ${after ? 'avant le chauffe-eau suivant' : 'à la fin des heures creuses'}`,
    reserve: left,
    startAt: start,
  };
}
