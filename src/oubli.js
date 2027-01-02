// Recommencer un apprentissage : capteur déplacé, radiateur changé, nouvelles habitudes, déménagement. Seul ce qui est
// appris est oublié : le plan, les réglages, les consommations, les courbes et le journal restent.
import { HOUR } from './temps.js';

/** Un dernier oubli peut être annulé pendant une semaine. */
export const UNDO = 7 * 24 * HOUR;

// Mesures en cours : elles parlent d'avant. Jamais remises par une annulation, elles seraient trop vieilles.
const RUNNING = [
  'runs',
  'coolings',
  'climbing',
  'others',
  'nearby',
  'windows',
  'breaks',
  'coasting',
  'coolRuns',
];
const WATER = ['hours', 'full', 'short'];

/**
 * Oublie une partie de `memory`, sur place. `what` : 'sensor' (capteur déplacé), 'heater' (radiateur changé), 'room',
 * 'person', 'habits', 'water' ou 'all' ; `id` : la pièce, la personne ou le chauffe-eau. `places` : { rooms: [{ id,
 * heaters, sensors: [{ id, t }] }], people: [id], tanks: [id] }. Rend ce qui permet d'annuler : [[chemin, valeur]],
 * sans valeur quand il n'y avait rien. Rend null si cette chose n'existe pas.
 */
export function forget(memory, { what, id }, places, now) {
  const kept = [];
  const at = (path) => path.slice(0, -1).reduce((o, k) => o?.[k], memory);
  const set = (path, value) => {
    const parent = at(path);
    const key = path.at(-1);
    if (!parent || (value === undefined && !Object.hasOwn(parent, key))) return;
    kept.push(Object.hasOwn(parent, key) ? [path, parent[key]] : [path]);
    if (value === undefined) delete parent[key];
    else parent[key] = value;
  };
  const restart = (room) => {
    for (const group of RUNNING) delete memory[group][room.id];
  };
  const speed = (room) => {
    set(['rates', room.id]);
    set(['climbs', room.id]);
    set(['coasts', room.id]);
    set(['coolRates', room.id]);
    // L'historique de Gladys parle aussi d'avant : il n'est pas relu.
    set(['replay', room.id], { left: 0, at: now, sum: { rise: 0, hours: 0 } });
  };
  const place = (room) => {
    for (const key of Object.keys(memory.offsets.v ?? {}))
      if (key.split('|')[0].split('>').includes(room.id)) set(['offsets', 'v', key]);
    set(['cooling', room.id]);
    speed(room);
    restart(room);
  };
  const heaters = (room) => {
    for (const heater of room.heaters)
      for (const group of ['power', 'powerSeen', 'pauses']) set([group, heater]);
  };
  const tank = (key) => {
    for (const field of WATER) set(key === 'wh' ? ['water', field] : ['waters', key, field]);
    for (const group of ['power', 'powerSeen', 'pauses']) set([group, key]);
  };
  const habits = () => {
    set(['habits'], {});
    set(['people'], {});
  };

  const room = places.rooms.find((r) => r.id === id);
  if (what === 'sensor' && room) {
    place(room);
    // Tenu en main, puis posé dans un autre air : rien n'est appris tant que sa température bouge.
    for (const s of room.sensors) memory.settling[s.id] = { at: now, since: now, t: s.t };
  } else if (what === 'heater' && room) {
    heaters(room);
    speed(room);
    restart(room);
  } else if (what === 'room' && room) {
    place(room);
    heaters(room);
  } else if (what === 'person' && places.people.includes(id)) {
    // Seule dans la maison : les habitudes de la maison sont les siennes.
    if (places.people.length === 1) habits();
    else set(['people', id], {});
  } else if (what === 'habits') habits();
  else if (what === 'water' && places.tanks.includes(id)) tank(id);
  else if (what === 'all') {
    for (const r of places.rooms) {
      place(r);
      heaters(r);
    }
    places.tanks.forEach(tank);
    habits();
    set(['delay'], {});
  } else return null;
  return kept;
}

/** Remet ce que `forget` a rendu. Ce qui a été appris depuis est remplacé. */
export function remember(memory, kept) {
  for (const [path, ...value] of kept) {
    const parent = path.slice(0, -1).reduce((o, k) => o?.[k], memory);
    if (!parent) continue;
    if (value.length) parent[path.at(-1)] = value[0];
    else delete parent[path.at(-1)];
  }
}
