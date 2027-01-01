// Un an de relevés et de décisions, un fichier par mois. Gladys garde les mesures des capteurs, mais pas ce
// que Thermopilote a estimé, visé et décidé : c'est ce qui sert à comprendre un problème après coup.
import { HOUR, localDay } from './temps.js';

const KEPT = 12; // mois gardés, en plus de celui en cours
const MOST = 20e3; // lignes de journal par mois

const monthOf = (t) => localDay(new Date(t)).slice(0, 7);
const fileOf = (month) => `releves-${month}`;
/** Le mois d'avant, `back` fois. */
function before(month, back) {
  const [y, m] = month.split('-').map(Number);
  const n = y * 12 + m - 1 - back;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}
const round = (v, by = 10) => (Number.isFinite(v) ? Math.round(v * by) / by : null);
const empty = (month) => ({ month, rows: [], events: [] });

/** Une ligne de relevé : ce qui est mesuré, estimé, visé et décidé à cet instant. */
export function rowOf({ live, outside, now }) {
  const { decision, temps, people } = live;
  return {
    t: now,
    mode: decision.mode,
    out: round(outside),
    home: people.filter((p) => p.in).length,
    meter: round(decision.power?.meter ?? null, 1),
    // Par pièce : température, estimée ou non (1 ou 0), température visée.
    rooms: Object.fromEntries(
      Object.entries(temps).map(([id, { t, estimated }]) => [
        id,
        [round(t), estimated ? 1 : 0, round(decision.rooms[id]?.t ?? null)],
      ]),
    ),
    ...(live.doors?.some((d) => d.open)
      ? { doors: live.doors.filter((d) => d.open).map((d) => d.id) }
      : {}),
    // Chauffages et chauffe-eau allumés.
    on: [...decision.heaters, ...decision.waters].filter((x) => x.on).map((x) => x.id),
  };
}

export function createArchive(store) {
  let current = null;
  let saved = 0;
  let dirty = false;

  async function open(now) {
    const month = monthOf(now);
    if (current?.month === month) return current;
    const old = current;
    const read = await store.read(fileOf(month), null);
    // Un autre appel a pu ouvrir le mois pendant la lecture.
    if (current?.month === month) return current;
    current = { ...empty(month), ...read };
    if (old && dirty) await store.write(fileOf(old.month), old);
    dirty = false;
    for (const back of [KEPT + 1, KEPT + 2]) await store.remove?.(fileOf(before(month, back)));
    return current;
  }
  return {
    async add(now, row, events) {
      const month = await open(now);
      month.rows.push(row);
      month.events = [...month.events, ...events].slice(-MOST);
      dirty = true;
      if (now - saved >= HOUR) await this.save(now);
    },
    async save(now) {
      if (!dirty) return;
      saved = now;
      dirty = false;
      await store.write(fileOf(current.month), current);
    },
    /** Tout ce qui est gardé, du plus ancien au plus récent. */
    async year(now) {
      const own = await open(now);
      const months = [];
      for (let back = KEPT; back > 0; back -= 1)
        months.push(await store.read(fileOf(before(own.month, back)), null));
      const all = [...months.filter(Boolean), own];
      return {
        rows: all.flatMap((m) => m.rows ?? []),
        events: all.flatMap((m) => m.events ?? []),
      };
    },
  };
}
