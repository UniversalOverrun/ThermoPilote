// Commande réelle des contacteurs. Ce fichier décide quel ordre envoyer, et quand. Il part de l'état
// lu dans Gladys, jamais d'un état supposé, et n'allume rien avant qu'un arrêt soit confirmé.
import { HOUR, MIN } from './temps.js';

const CONFIRM = 3 * MIN; // un ordre récent est cru le temps que Gladys le confirme
const RETRY = MIN;
const SLOW = 10 * MIN; // après trois essais, on insiste moins souvent
const TRIES = 3;
const REST = 15 * MIN; // pause du chauffe-eau quand la maison dépasse sa puissance

const pending = (order, now) =>
  order?.want !== undefined && !order.ok && now - order.first < CONFIRM ? order.want : null;

/** État de départ des durées minimales : l'ordre en cours, sinon l'état réel du contacteur. */
export function realStates({ house, readings, orders, virtual, now }) {
  const states = { ...virtual };
  for (const item of house.items) {
    const reading = item.k === 'heater' && item.dev ? readings[item.id] : null;
    if (!reading) continue;
    const want = pending(orders[item.dev], now);
    if (want !== null) states[item.id] = { on: want, since: orders[item.dev].first };
    else if (reading.on !== null) states[item.id] = { on: reading.on, since: reading.changedAt };
  }
  return states;
}

function circuits({ house, decision, orders, whReading, whPower, meter, config, now }) {
  const heaters = decision.heaters
    .map((h) => ({ ...h, dev: house.items.find((i) => i.id === h.id)?.dev }))
    .filter((h) => h.dev && h.dev !== house.wh.dev)
    .map((h) => ({
      dev: h.dev,
      id: h.id,
      name: h.rooms.map((id) => house.rooms.find((r) => r.id === id)?.name).join(' et '),
      // Sans température, Thermopilote laisse le radiateur comme il est.
      want: h.unknown ? null : h.on,
      real: h.real,
      power: h.power,
    }));
  if (!house.wh.dev) return heaters;
  const order = (orders[house.wh.dev] ??= {});
  const { water, power } = decision;
  const heating = heaters.some((h) => h.real || pending(orders[h.dev], now));
  // Dernier recours : plus aucun chauffage à couper et la maison dépasse encore sa limite.
  if (
    meter !== null &&
    meter > config.max_power &&
    power.over &&
    !heating &&
    whReading?.on &&
    whReading.power >= 50
  )
    order.pause = now + REST;
  const paused = order.pause > now;
  return [
    {
      dev: house.wh.dev,
      id: 'wh',
      name: 'Chauffe-eau',
      want: paused ? false : water.on,
      paused,
      real: whReading?.on ?? null,
      // Ballon déjà chaud : alimenté, il ne prend pas de puissance.
      power: power.water === 0 && water.on && whReading?.on ? 0 : whPower,
    },
    ...heaters,
  ];
}

/**
 * Ordres à envoyer maintenant, arrêts d'abord. `orders` est gardé d'un passage à l'autre et modifié
 * sur place : { [contacteur]: { want, first, at, tries, ok, flips } }. `readAt` : heure de la lecture.
 */
export function planOrders({ readAt, now, orders, ...input }) {
  const list = circuits({ ...input, orders, now });
  const known = new Set(list.map((c) => c.dev));
  for (const dev of Object.keys(orders)) if (!known.has(dev)) delete orders[dev];

  const send = [];
  const waits = {};
  for (const c of list) {
    const order = (orders[c.dev] ??= {});
    order.flips = (order.flips ?? []).filter((t) => now - t < HOUR);
    if (order.want === undefined || c.real === null) continue;
    if (!order.ok && readAt > order.at && c.real === order.want)
      Object.assign(order, { ok: true, tries: 0 });
    else if (order.ok && c.real !== order.want) {
      // Quelqu'un, ou un autre automatisme, a changé le contacteur.
      order.flips.push(now);
      delete order.want;
    }
  }
  const believed = (c) => c.real || pending(orders[c.dev], now) === true;
  let used =
    input.decision.power.other + list.reduce((sum, c) => sum + (believed(c) ? c.power : 0), 0);

  const due = (c) => {
    const order = orders[c.dev];
    const open = order.want !== undefined && !order.ok;
    if (c.want === null || c.real === null) return false;
    if (c.real === c.want && !(open && order.want !== c.want)) return false;
    return !(
      open &&
      order.want === c.want &&
      now - order.at < (order.tries < TRIES ? RETRY : SLOW)
    );
  };
  const give = (c) => {
    const order = orders[c.dev];
    const again = order.want === c.want && !order.ok;
    Object.assign(order, {
      want: c.want,
      ok: false,
      at: now,
      first: again ? order.first : now,
      tries: again ? order.tries + 1 : 1,
    });
    send.push({ dev: c.dev, id: c.id, name: c.name, on: c.want, again });
  };
  for (const c of list) if (c.want === false && due(c)) give(c);
  const stopping = list.some((c) => c.want === false && c.real);
  for (const c of list) {
    if (c.paused) waits[c.id] = 'En pause : la maison dépasse sa puissance maximale';
    if (!c.want || !due(c)) continue;
    if (!believed(c) && used + c.power > input.decision.power.limit) {
      waits[c.id] = stopping
        ? 'Attend qu’un autre appareil soit bien éteint'
        : 'Attend assez de puissance';
      continue;
    }
    if (!believed(c)) used += c.power;
    give(c);
  }

  const faults = [];
  for (const c of list) {
    const order = orders[c.dev];
    if (order.want !== undefined && !order.ok && order.tries >= TRIES)
      faults.push({
        key: `ordre:${c.id}`,
        text: `${c.name} : ne répond pas à la demande ${order.want ? 'de marche' : 'd’arrêt'}. Je réessaie toutes les 10 min`,
      });
    if (order.flips.length >= 3)
      faults.push({
        key: `autre:${c.id}`,
        text: `${c.name} : changé ${order.flips.length} fois en une heure sans Thermopilote. Une ancienne scène ou une autre commande est peut-être encore active`,
      });
  }
  return { send, waits, faults };
}
