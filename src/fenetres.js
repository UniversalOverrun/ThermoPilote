// Fenêtre ouverte : par son capteur s'il répond, sinon par une chute rapide de température.
import { sides } from './maison.js';
import { HOUR, MIN } from './temps.js';

const LOOK = 15 * MIN; // durée sur laquelle on cherche la chute
const USUAL = 2 * HOUR; // durée qui donne la température habituelle du moment
const WARM = 4 * HOUR; // durée sur laquelle on cherche une montée sans le radiateur
const CLIMB = 0.6; // °C gagnés sans lui : sèche-linge, douche, four, soleil. Ensuite, redescendre est normal
const BACK = 0.8; // °C : elle peut revenir un peu plus bas qu'avant
const DAY = 24 * HOUR; // durée qui donne les heures les plus fraîches de la pièce
const SAMPLE = 15 * MIN; // une mesure gardée par quart d'heure pour cette durée
const COLDER = 0.2; // °C de moins que ces heures-là : la pièce est vraiment plus froide que d'habitude
const REST = 15 * MIN; // après une reprise, le temps que la pièce se stabilise
const RISE = 0.3; // la température remonte : la fenêtre est refermée
const COOLING = HOUR; // radiateur juste coupé : un capteur proche de lui redescend vite, c'est normal

/**
 * Baisse en 15 minutes qui fait croire à une fenêtre ouverte. En automatique : bien plus que ce que la
 * pièce perd d'elle-même, chauffage coupé. `tau` : son temps de refroidissement appris, en heures.
 */
export function dropLimit(config, { tau = null, inside = null, outside = null } = {}) {
  if (config.window_drop_mode === 'man') return config.window_drop;
  if (!tau || inside === null) return 1;
  // Sans météo, on compte 15 °C d'écart avec dehors.
  const usual = (Math.max(0, inside - (outside ?? inside - 15)) / tau) * 0.25;
  return Math.round(Math.min(2, Math.max(0.8, 0.7 + 3 * usual)) * 10) / 10;
}

/** Pièces qui donnent dehors par cette fenêtre ou cette porte. */
export const outsideRooms = (house, item) => {
  const pair = sides(house, item);
  return item.k === 'window'
    ? [...new Set(pair.filter(Boolean))]
    : pair.filter((r, i) => r && !pair[1 - i]);
};

/**
 * État d'un capteur d'ouverture. Il ne parle souvent que quand la fenêtre bouge, donc son silence
 * seul ne prouve rien : on regarde aussi la pile et les autres valeurs du même appareil.
 */
export function readOpening(index, item, now) {
  const f = index.features[item.dev];
  if (!f) return { ok: false, why: 'introuvable dans Gladys' };
  if (f.value === null || f.value === undefined) return { ok: false, why: 'sans aucune valeur' };
  if (f.battery) return { ok: false, why: 'pile vide' };
  const silent = now - f.alive;
  const limit = f.talks ? 2 * 24 * HOUR : 7 * 24 * HOUR;
  if (silent > limit)
    return { ok: false, why: `sans nouvelle depuis ${Math.floor(silent / (24 * HOUR))} jours` };
  // Gladys : un capteur d'ouverture vaut 0 quand c'est ouvert, les autres valent 1.
  const open = Number(f.value) === (f.opening ? 0 : 1);
  return { ok: true, open: item.inv ? !open : open, at: f.since ?? f.at };
}

/** Température des heures les plus fraîches de la pièce, hors dernières minutes ; null si on la connaît trop peu. */
function coolest(day, now) {
  const list = day.filter((p) => p[0] < now - LOOK).map((p) => p[1]);
  return list.length < 4 ? null : list.sort((a, b) => a - b)[Math.floor(list.length * 0.1)];
}

/** Température d'où la pièce est montée d'au moins CLIMB, du plus ancien au plus récent ; null sans montée. */
function climbedFrom(list) {
  let low = Infinity;
  let most = CLIMB - 1e-6;
  let from = null;
  for (const t of list) {
    low = Math.min(low, t);
    if (t - low >= most) [most, from] = [t - low, low];
  }
  return from;
}

/**
 * Chute rapide : `heating` dit si la pièce chauffe en ce moment. Dans l'heure qui suit l'arrêt du
 * radiateur, ou quand la pièce revient d'un pic de chaleur (soleil, porte ouverte sur une pièce plus
 * chaude), il faut une chute deux fois plus forte pour croire à une fenêtre. Montée sans son radiateur
 * (sèche-linge, douche, four), elle doit en plus passer sous sa température d'avant. Au-dessus de `target`, la
 * température demandée, le radiateur est éteint de toute façon : rien n'est annoncé. Rien non plus tant que la pièce
 * n'est pas plus froide que ses heures les plus fraîches des dernières 24 h : elle ne fait que revenir d'un moment
 * chaud. `memory.fastAt` garde alors l'heure de la chute, pour ne rien en apprendre. `memory` garde les dernières mesures et la pause en cours.
 */
export function detectDrop(
  memory,
  t,
  { drop, pause, heating = false, other = false, target = null },
  now,
) {
  if (heating || other) memory.hotAt = now;
  if (heating) memory.ranAt = now;
  if (memory.since) {
    memory.low = t === null ? memory.low : Math.min(memory.low, t);
    const closed = t !== null && t >= memory.low + RISE;
    if (!closed && now - memory.since < pause * MIN) return true;
    Object.assign(memory, { since: null, restAt: now, points: [] });
    return false;
  }
  memory.points = (memory.points ?? []).filter((p) => p[0] >= now - WARM);
  if (t === null || now - (memory.restAt ?? 0) < REST) return false;
  memory.points.push([now, t]);
  const day = (memory.day ?? []).filter((p) => p[0] >= now - DAY);
  if (!day.length || now - day.at(-1)[0] >= SAMPLE) day.push([now, t]);
  memory.day = day;
  const recent = memory.points.filter((p) => p[0] >= now - LOOK).map((p) => p[1]);
  const top = Math.max(...recent);
  // Température du milieu, avant la chute. Trop peu de mesures : rien à comparer.
  const older = memory.points
    .filter((p) => p[0] >= now - USUAL && p[0] < now - LOOK)
    .map((p) => p[1])
    .sort((a, b) => a - b);
  const usual = older.length < 3 ? top : older[Math.floor(older.length / 2)];
  const cooling = !heating && now - (memory.hotAt ?? -Infinity) < COOLING;
  const peak = usual - t < drop - 1e-6;
  const alone = memory.points.filter((p) => p[0] > (memory.ranAt ?? 0)).map((p) => p[1]);
  const from = climbedFrom(alone);
  if (from !== null && t >= from + CLIMB / 2) memory.rose = { at: now, from };
  const rose = memory.rose && now - memory.rose.at < USUAL ? memory.rose : null;
  if (rose && t >= rose.from - BACK) return false; // elle ne fait que revenir où elle était
  if (top - t < drop * (cooling || peak || rose ? 2 : 1) - 1e-6) return false;
  memory.fastAt = now;
  if (target !== null && t >= target) return false;
  const cool = coolest(day, now);
  if (cool !== null && t >= cool - COLDER) return false;
  Object.assign(memory, { since: now, from: top, low: t, points: [] });
  return true;
}

/** Fenêtres et portes de cette pièce vers dehors, sauf celles qui ne s'ouvrent jamais. */
export const openings = (house, room) =>
  house.items.filter(
    (i) => (i.k === 'window' || i.k === 'door') && !i.shut && outsideRooms(house, i).includes(room),
  );

/**
 * { [pièce]: { open, by, since, why } } et la liste des capteurs d'ouverture à vérifier. `next` : instant où
 * une fenêtre qui vient de s'ouvrir coupera le chauffage, null s'il n'y en a pas. `quick` : pièces qui viennent de
 * chuter vite, fenêtre annoncée ou non. `targets` : température demandée de chaque pièce.
 */
export function readWindows({
  house,
  index,
  measured,
  memory,
  config,
  heating = {},
  others = {},
  drops = {},
  targets = {},
  now,
}) {
  const rooms = {};
  const quick = {};
  const sensors = [];
  let next = null;
  for (const room of house.rooms) {
    const drop = drops[room.id] ?? dropLimit(config);
    const items = openings(house, room);
    if (!items.length) {
      delete memory[room.id];
      continue;
    }
    const reads = items
      .filter((i) => i.dev)
      .map((i) => ({
        id: i.id,
        room: room.name,
        door: i.k === 'door',
        roomId: room.id,
        inv: Boolean(i.inv),
        ...readOpening(index, i, now),
      }));
    sensors.push(...reads);
    // Une porte-fenêtre juste traversée ne coupe rien : c'est le délai choisi.
    const after = (r) => Math.min(r.at, now) + config.window_delay * 1000;
    const opened = reads.filter((r) => r.ok && r.open);
    const open = opened.find((r) => after(r) <= now);
    if (!open) for (const r of opened) next = Math.min(next ?? Infinity, after(r));
    // Un capteur sûr par fenêtre suffit ; sinon la chute de température prend le relais.
    const covered = items.every((i) => reads.some((r) => r.id === i.id && r.ok));
    const state = (memory[room.id] ??= {});
    if (open) {
      memory[room.id] = {};
      rooms[room.id] = {
        open: true,
        by: 'capteur',
        since: open.at,
        why: open.door ? 'Porte ouverte sur dehors' : 'Fenêtre ouverte',
      };
    } else if (covered || !drop) memory[room.id] = {};
    else if (
      detectDrop(
        state,
        measured[room.id] ?? null,
        {
          drop,
          pause: config.window_pause,
          heating: Boolean(heating[room.id]),
          // Un chauffage d'appoint qu'on éteint fait le même effet qu'un radiateur.
          other: Boolean(others[room.id]?.since),
          target: targets[room.id] ?? null,
        },
        now,
      )
    )
      rooms[room.id] = {
        open: true,
        by: 'chute',
        since: state.since,
        why: 'Chute rapide de température, fenêtre sans doute ouverte',
      };
    if (now - (state.fastAt ?? -Infinity) < config.window_pause * MIN) quick[room.id] = true;
  }
  return { rooms, quick, sensors, next };
}
