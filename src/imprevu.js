// Imprévus signalés sur les cartes du chauffe-eau : un besoin d'eau chaude hors de l'ordinaire, pour un temps.
import { cheapHours, currentRange } from './ballon.js';
import { HOUR, MIN, clock, inRanges, nextStart } from './temps.js';

/** Ce qu'on peut signaler. Chaque choix chauffe à un moment différent. */
export const SURPRISES = {
  empty: 'Plus d’eau chaude',
  used: 'Beaucoup d’eau utilisée',
  guests: 'Du monde ce soir',
};
const EVENING = 19; // heure où l'eau doit être prête
const LATE = 23; // après, la soirée est finie
const LONG = 8 * HOUR; // un ballon qui ne dit jamais qu'il est chaud ne chauffe pas sans fin

const hourOf = (time, hour) => new Date(time).setHours(hour, 0, 0, 0);

/** Un nouvel imprévu, avec ses moments fixés au signalement. */
export function newSurprise(kind, { ranges, hours, now }) {
  if (!Object.hasOwn(SURPRISES, kind)) throw new Error('Imprévu inconnu');
  // Sans heures creuses, attendre n'apporte rien.
  const next = inRanges(ranges, now) ? now : nextStart(ranges, now);
  if (kind === 'empty' || next === null) return { kind, at: now, from: now, until: now + LONG };
  if (kind === 'used') return { kind, at: now, from: next, until: currentRange(ranges, next).end };
  const evening = hourOf(now, EVENING);
  const party = { kind, at: now, night: hourOf(now, LATE) };
  // Assez d'heures creuses avant ce soir : elles suffisent. Sinon, juste à temps, au prix fort.
  const cheap = cheapHours(ranges, now, evening) >= 1;
  const from = cheap ? next : Math.max(now, evening - hours * HOUR);
  const after = Math.max(party.night, now);
  const night = inRanges(ranges, after) ? after : nextStart(ranges, after);
  return { ...party, from, cheap, night, until: currentRange(ranges, night).end };
}

/** Quand il démarrerait, signalé maintenant : tout de suite, ou à la prochaine heure creuse. En français, anglais. */
export function surpriseStart(kind, { ranges, hours, now }) {
  const { from } = newSurprise(kind, { ranges, hours, now });
  const cheap = inRanges(ranges, from);
  const at = clock(from);
  if (from <= now)
    return kind === 'guests' && ranges.length && !cheap
      ? ['tout de suite, hors HC', 'now, peak hours']
      : ['tout de suite', 'starts now'];
  return cheap
    ? [`HC dès ${at}`, `off-peak from ${at}`]
    : [`${at}${ranges.length ? ', hors HC' : ''}`, `from ${at}${ranges.length ? ', peak' : ''}`];
}

/** Faut-il chauffer maintenant pour cet imprévu ? */
export function surpriseHeats(one, ranges, now) {
  if (!one || now < one.from || now >= one.until) return false;
  if (one.kind !== 'guests') return true;
  if (now >= one.night) return inRanges(ranges, now); // recharge de la nuit, après la soirée
  if (one.ready) return false;
  return one.cheap ? inRanges(ranges, now) : true;
}

/**
 * Suite de l'imprévu après une mesure : rendu changé, ou null quand il est fini. L'eau est chaude quand le
 * ballon, alimenté, ne consomme plus depuis 10 minutes.
 */
export function followSurprise(one, { ranges, reading, water, now }) {
  if (!one) return null;
  if (now >= one.until) return null;
  const heating = surpriseHeats(one, ranges, now);
  const since = Math.max(one.at, one.from, reading?.changedAt ?? 0, water.heatAt ?? 0);
  const hot =
    heating &&
    reading?.on &&
    reading.power !== null &&
    reading.power < 50 &&
    (reading.powerAt ?? 0) > since &&
    now - since >= 10 * MIN;
  if (!hot) return one;
  return one.kind === 'guests' && now < one.night ? { ...one, ready: true } : null;
}

/** Ce que l'imprévu change, en une ligne. */
export function surpriseText(one, ranges, now) {
  const name = SURPRISES[one.kind];
  if (surpriseHeats(one, ranges, now)) return `${name} : chauffe jusqu’à ce que l’eau soit chaude`;
  const next = now < one.from ? one.from : (one.night ?? one.from);
  return `${name} : recharge complète dès ${clock(Math.max(next, now))}`;
}
