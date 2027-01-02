// Heures creuses et calculs de temps. Tout est en heure locale (variable TZ).

export const MIN = 60e3;
export const HOUR = 3600e3;

const minutes = (text) => {
  const match = /^\s*(\d{1,2})\s*[:h]\s*(\d{2})?\s*$/.exec(text ?? '');
  if (!match) return null;
  const value = Number(match[1]) * 60 + Number(match[2] ?? 0);
  return Number(match[1]) < 24 && Number(match[2] ?? 0) < 60 ? value : null;
};

/** « 01:00-06:00, 14:00-17:00 » → [{ from: 60, to: 360 }, …]. Une plage illisible est ignorée. */
export function parseRanges(text) {
  return String(text ?? '')
    .split(',')
    .map((range) => range.split('-').map(minutes))
    .filter(([from, to]) => from != null && to != null && from !== to)
    .map(([from, to]) => ({ from, to }));
}

const hhmm = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const formatRanges = (ranges) =>
  ranges.map(({ from, to }) => `${hhmm(from)}-${hhmm(to)}`).join(', ');

// Chercher une plage passe les minutes une par une. L'heure locale ne change de règle qu'à un quart d'heure rond : elle est
// lue une fois par quart d'heure, le reste se compte.
const QUARTER = 15 * MIN;
const seen = { from: NaN, minute: 0 };
const minuteOfDay = (time) => {
  const at = Number(time);
  const from = Math.floor(at / QUARTER) * QUARTER;
  if (from !== seen.from) {
    const date = new Date(from);
    seen.from = from;
    seen.minute = date.getHours() * 60 + date.getMinutes();
  }
  return seen.minute + Math.floor((at - from) / MIN);
};

export function inRanges(ranges, time) {
  const m = minuteOfDay(time);
  return ranges.some(({ from, to }) => (from < to ? m >= from && m < to : m >= from || m < to));
}

/** Minutes avant la fin de la plage en cours, ou null hors plage. */
export function minutesToEnd(ranges, time) {
  if (!inRanges(ranges, time)) return null;
  let left = 0;
  while (left < 1440 && inRanges(ranges, time + left * MIN)) left += 1;
  return left;
}

/** Début de la prochaine plage, ou null s'il n'y en a pas dans les 24 heures. */
export function nextStart(ranges, time) {
  // La minute qui suit compte aussi : une plage de 14:00 est bien la prochaine à 13:59:30.
  const first = Math.floor(time / MIN) * MIN + MIN;
  for (let t = first; t <= first + 1440 * MIN; t += MIN)
    if (inRanges(ranges, t) && !inRanges(ranges, t - MIN)) return t;
  return null;
}

/** Heures creuses ou pleines en ce moment, et l'instant du prochain changement. Sans plage : null. */
export function peakNow(ranges, time) {
  if (!ranges.length) return null;
  const off = inRanges(ranges, time);
  const minute = Math.floor(time / MIN) * MIN;
  for (let m = 1; m <= 1440; m += 1)
    if (inRanges(ranges, minute + m * MIN) !== off) return { off, until: minute + m * MIN };
  return { off, until: null };
}

/** Heures creuses entre deux instants, par pas de 5 minutes. */
export function hoursInside(ranges, start, end) {
  let count = 0;
  for (let t = start; t < end; t += 5 * MIN) if (inRanges(ranges, t)) count += 5;
  return count / 60;
}

/** Instant à partir duquel il reste `hours` d'heures creuses avant `end` (borné par `floor`). */
export function startForHours(ranges, end, hours, floor) {
  let left = hours * 60;
  let found = null;
  for (let t = end - 5 * MIN; t >= floor && left > 0; t -= 5 * MIN) {
    if (inRanges(ranges, t)) {
      left -= 5;
      found = t;
    }
  }
  return found;
}

const pad = (n) => String(n).padStart(2, '0');

export function clock(time) {
  const date = new Date(time);
  return `${pad(date.getHours())}h${pad(date.getMinutes())}`;
}

// Préparé une seule fois : le refaire à chaque date prenait un quart du calcul d'une absence.
let days;
export function dayClock(time) {
  days ??= new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${days.format(new Date(time))} à ${clock(time)}`;
}

export function localTime(day, hour) {
  const time = new Date(`${day}T${hour}`).getTime();
  return Number.isFinite(time) ? time : null;
}

export function localDay(time) {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
