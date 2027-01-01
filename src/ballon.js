// Temps de chauffe du ballon : au plus quelques heures par jour, calées sur la fin des heures creuses.
import { HOUR, MIN, clock, inRanges, parseRanges } from './temps.js';

const WEEK = 7 * 24 * HOUR;
const HOT = 60; // °C dans le ballon
const DEFAULT = 3; // heures, tant que rien n'est appris

const size = ({ from, to }) => (to - from + 1440) % 1440;
const longest = (ranges) => ranges.reduce((a, b) => (size(b) > size(a) ? b : a), ranges[0]);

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
  if (!use) return { use: null, first: longest(ranges), split: false };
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

/** Heures creuses entre deux moments. */
export function cheapHours(ranges, from, to) {
  let minutes = 0;
  for (let t = from; t < to; t += 5 * MIN) if (inRanges(ranges, t)) minutes += 5;
  return minutes / 60;
}

/** L'eau du réseau suit la température des derniers jours : plus froide en hiver. */
const cold = (outside) => Math.min(22, Math.max(5, 4 + 0.7 * outside));
const need = (outside) => (outside == null ? null : HOT - cold(outside));

/** Suit la chauffe du jour, et retient ce qu'il a fallu à chaque journée finie avec l'eau chaude. */
export function trackWater(memory, { ranges, plan, reading, outside = null, now }) {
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
    if (done?.hot && done.used >= 0.25)
      memory.full = [...(memory.full ?? []), { h: done.used, need: need(memory.outside) }].slice(
        -5,
      );
    // Chauffe arrêtée avant la fin : un peu plus de temps la prochaine fois.
    else if (done?.used > 0 && !done.hot) memory.short = Math.min(4, (memory.short ?? 0) + 0.5);
    memory.day = { key, used: 0, hot: false };
  }
  const { day } = memory;
  const range = currentRange(ranges, now);
  // Temps partagé : l'eau a servi entre les deux plages, la seconde chauffe de nouveau.
  if (plan.split && range && day.range !== range.end)
    Object.assign(day, { range: range.end, hot: false });
  if (!reading?.on) return;
  if (reading.power === null || reading.power >= 50) {
    day.used += step / HOUR;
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
  if (day.hot || !fresh || now - since < 10 * MIN) return;
  day.hot = true;
  memory.fullAt = now;
  memory.short = 0;
}

/** Temps calculé : la plus longue des dernières chauffes complètes, corrigée par le froid dehors. */
export function autoHours(memory = {}) {
  const now = need(memory.outside);
  const past = (memory.full ?? []).map((f) => f.h * (f.need && now ? now / f.need : 1));
  // Pas encore de journée finie : la chauffe complète d'aujourd'hui compte déjà.
  const today = memory.day?.hot && memory.day.used >= 0.25 ? memory.day.used * 1.1 : 0;
  const base = past.length
    ? Math.max(...past) * 1.1
    : Math.max(memory.hours ?? 0, today) || DEFAULT;
  return Math.min(12, Math.max(1, Math.ceil((base + (memory.short ?? 0)) * 4 - 0.01) / 4));
}

export const waterHours = (config, memory) =>
  config.wh_time === 'man' ? config.wh_max_hours : autoHours(memory);

const EMPTY = 4; // heures pour un ballon vide, tant qu'une chauffe plus longue n'a pas été vue

/**
 * Heures à prévoir pour que l'eau soit chaude même si le ballon a été vidé. Une chauffe courte ne dit pas
 * combien de temps prend un ballon vide : jamais moins de 4 h, et plus que la plus longue chauffe vue.
 * Partir tôt coûte très peu : le thermostat du ballon coupe dès que l'eau est chaude.
 */
export const leadHours = (config, memory = {}) =>
  config.wh_time === 'man'
    ? config.wh_max_hours
    : Math.min(
        12,
        Math.max(autoHours(memory), EMPTY + (memory.short ?? 0), (memory.most ?? 0) * 1.25),
      );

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
      why: 'Heures creuses, le ballon complète l’eau chaude',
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
    return { on: true, why: 'Chauffe jusqu’à ce que l’eau soit chaude', run: range.end };
  if (left < 0.5 / 60)
    return {
      on: false,
      why:
        plan.split && main
          ? `Moitié du temps du jour atteinte : ${lasting(hours / 2)}`
          : `Temps du jour atteint : ${lasting(hours)}`,
    };
  const end = range.end - after * HOUR;
  // En automatique, assez tôt pour un ballon vide : le temps appris vient peut-être de jours calmes.
  const start = end - (auto ? Math.max(left, leadHours(config, water) - day.used) : left) * HOUR;
  if (water.run === range.end || now >= start)
    return {
      on: true,
      why: auto
        ? 'Heures creuses, jusqu’à ce que l’eau soit chaude'
        : `Heures creuses, ${lasting(hours)} par jour au plus`,
      run: range.end,
      reserve: left,
    };
  return {
    on: false,
    why: `Chauffera de ${clock(start)} à ${clock(end)}, ${after ? 'avant le chauffe-eau suivant' : 'à la fin des heures creuses'}`,
    reserve: left,
  };
}
