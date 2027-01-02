// Un an de relevés et de décisions, un fichier par mois. Gladys garde les mesures des capteurs, mais pas ce
// que Thermopilote a estimé, visé et décidé : c'est ce qui sert à comprendre un problème après coup.
import { modeCode } from './programme.js';
import { HOUR, MIN, localDay } from './temps.js';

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
/** Numéro du quart d'heure. */
export const slotOf = (t) => Math.floor(t / (15 * MIN));
const empty = (month) => ({ month, rows: [], events: [] });

/** Une ligne de relevé : ce qui est mesuré, estimé, visé et décidé à cet instant. */
export function rowOf({ live, outside, now }) {
  const { decision, temps, people } = live;
  const aims = new Map(decision.heaters.flatMap((h) => h.rooms.map((id) => [id, h.target])));
  return {
    t: now,
    mode: decision.mode,
    out: round(outside),
    home: people.filter((p) => p.in).length,
    meter: round(decision.power?.meter ?? null, 1),
    // Par pièce : température, estimée ou non (1 ou 0), température visée, mode.
    rooms: Object.fromEntries(
      Object.entries(temps).map(([id, { t, estimated }]) => [
        id,
        [round(t), estimated ? 1 : 0, round(aims.get(id)), modeCode(decision.rooms?.[id]?.mode)],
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
      // Après un redémarrage, ce quart d'heure a peut-être déjà son relevé.
      const last = month.rows.at(-1);
      if (!last || slotOf(last.t) !== slotOf(row.t)) month.rows.push(row);
      month.events = [...month.events, ...events].slice(-MOST);
      dirty = true;
      if (now - saved >= HOUR) await this.save(now);
    },
    /**
     * Ajoute des relevés et des lignes de journal d'un autre fichier, sans doublon : ce qui est déjà ici reste.
     * Chaque ajout porte le numéro `stamp`, pour pouvoir le retirer. Rend le nombre d'ajouts.
     */
    async merge(now, { rows, events }, stamp, step = () => {}) {
      const own = await open(now);
      const sets = new Map();
      for (const [key, list, at] of [
        ['rows', rows, (r) => r.t],
        ['events', events, (e) => e[0]],
      ])
        for (const x of list) {
          const month = monthOf(at(x));
          if (!sets.has(month)) sets.set(month, { rows: [], events: [] });
          sets.get(month)[key].push(x);
        }
      const count = { rows: 0, events: 0 };
      let done = 0;
      for (const [name, more] of sets) {
        step(done++, sets.size);
        const month =
          name === own.month ? own : { ...empty(name), ...(await store.read(fileOf(name), null)) };
        const slots = new Set(month.rows.map((r) => slotOf(r.t)));
        const lines = new Set(month.events.map(([t, text]) => `${t} ${text}`));
        for (const r of more.rows) {
          if (slots.has(slotOf(r.t))) continue;
          slots.add(slotOf(r.t));
          month.rows.push({ ...r, i: stamp });
          count.rows += 1;
        }
        for (const [t, text, detail] of more.events) {
          if (lines.has(`${t} ${text}`)) continue;
          lines.add(`${t} ${text}`);
          month.events.push([t, text, { ...detail, i: stamp }]);
          count.events += 1;
        }
        month.rows.sort((a, b) => a.t - b.t);
        month.events = month.events.sort((a, b) => a[0] - b[0]).slice(-MOST);
        await store.write(fileOf(name), month);
      }
      return count;
    },
    /** Retire ce qu'un import avait ajouté. */
    async remove(now, stamp) {
      const own = await open(now);
      for (let back = KEPT; back >= 0; back -= 1) {
        const name = before(own.month, back);
        const month = back ? await store.read(fileOf(name), null) : own;
        if (!month) continue;
        const rows = (month.rows ?? []).filter((r) => r.i !== stamp);
        const events = (month.events ?? []).filter((e) => e[2]?.i !== stamp);
        if (rows.length === month.rows?.length && events.length === month.events?.length) continue;
        Object.assign(month, { rows, events });
        await store.write(fileOf(name), month);
      }
    },
    /** À l'arrêt : les dernières lignes du journal, sans attendre le prochain relevé. */
    async close(now, events) {
      const month = await open(now);
      month.events.push(...events);
      dirty ||= events.length > 0;
      await this.save(now);
    },
    async save(now) {
      if (!dirty) return;
      saved = now;
      dirty = false;
      await store.write(fileOf(current.month), current);
    },
    /** Relevés du mois en cours depuis `from`, déjà en mémoire. */
    since: (from) => current?.rows.filter((r) => r.t >= from) ?? [],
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
