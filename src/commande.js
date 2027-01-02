// Commande réelle des contacteurs. Ce fichier décide quel ordre envoyer, et quand. Il part de l'état
// lu dans Gladys, jamais d'un état supposé, et n'allume rien avant qu'un arrêt soit confirmé.
import { isSet } from './reglables.js';
import { tanksOf } from './reglages.js';
import { HOUR, MIN } from './temps.js';

const CONFIRM = 3 * MIN; // un ordre récent est cru le temps que Gladys le confirme
const RETRY = MIN;
const SLOW = 10 * MIN; // après trois essais, on insiste moins souvent
const TRIES = 3;
const LATE = 5 * MIN; // avant, Gladys est peut-être seulement en retard
const SETTLE = 5 * MIN;
const REST = 15 * MIN; // pause du chauffe-eau quand la maison dépasse sa puissance

const pending = (order, now) =>
  order?.want !== undefined && !order.ok && now - order.first < CONFIRM ? order.want : null;

/**
 * Gladys peut recevoir la puissance avant l'état du contacteur : il consomme après notre ordre d'allumage,
 * donc il est allumé. Sinon l'ordre serait répété, et le contacteur cru collé. Modifie `reading`.
 */
export function trustPower(reading, order) {
  if (!reading || reading.on !== false || order?.want !== true) return;
  const since = order.first;
  if (reading.changedAt < since && reading.powerAt > since && reading.power >= 50)
    Object.assign(reading, { on: true, changedAt: since });
}

/** État de départ des durées minimales : l'ordre en cours, sinon l'état réel du contacteur. */
export function realStates({ house, readings, orders, virtual, now, resets = {} }) {
  const states = { ...virtual };
  for (const item of house.items) {
    const reading = item.k === 'heater' && item.dev ? readings[item.id] : null;
    if (!reading) continue;
    const want = pending(orders[item.dev], now);
    if (want !== null) states[item.id] = { on: want, since: orders[item.dev].first };
    else if (reading.on !== null)
      // Une température changée n'est pas un nouvel allumage.
      states[item.id] =
        reading.drive && virtual[item.id]?.on === reading.on
          ? virtual[item.id]
          : { on: reading.on, since: reading.changedAt };
    // Courant coupé exprès pour réarmer le radiateur : il se rallume sans attendre l'arrêt minimal.
    if (resets[item.dev]?.back && reading.on === false) states[item.id] = { on: false, since: 0 };
  }
  return states;
}

function circuits({ house, decision, orders, meter, config, now }) {
  const tanks = tanksOf(house, config)
    .map((t) => ({ ...t, water: decision.waters.find((w) => w.id === t.id) }))
    .filter((t) => t.dev && t.water);
  const forced = (dev) => house.stops?.[dev] ?? null;
  const heaters = decision.heaters
    .map((h) => ({ ...h, dev: house.items.find((i) => i.id === h.id)?.dev }))
    .filter((h) => h.dev && !tanks.some((t) => t.dev === h.dev))
    .map((h) => ({
      dev: h.dev,
      id: h.id,
      name: h.rooms.map((id) => house.rooms.find((r) => r.id === id)?.name).join(' et '),
      want: h.refused ? null : h.on,
      real: h.real,
      refused: h.refused,
      power: h.rest ? 0 : h.power,
      drive: h.drive,
      raw: h.raw,
      set: h.set ?? null,
      modeDev: h.modeDev,
      devs: h.devs,
      byMode: h.byMode,
      mode: h.on ? (h.acMode ?? null) : null,
      hasMode: h.hasMode,
      fahrenheit: h.fahrenheit,
      forced: forced(h.dev),
    }));
  const heating = heaters.some((h) => h.real || pending(orders[h.dev], now));
  const paused = (t) => orders[t.dev]?.pause > now;
  // Dernier recours : plus aucun chauffage à couper et la maison dépasse encore sa limite. Un seul
  // chauffe-eau à la fois, le dernier d'abord, puis on laisse au compteur le temps de le voir.
  const settling = tanks.some((t) => orders[t.dev]?.pause > now + REST - SETTLE);
  if (meter !== null && meter > config.max_power && decision.power.over && !heating && !settling) {
    const last = tanks.findLast((t) => !paused(t) && t.water.real && t.water.realPower >= 50);
    if (last) (orders[last.dev] ??= {}).pause = now + REST;
  }
  return [
    ...tanks.map((t) => ({
      dev: t.dev,
      id: t.id,
      name: t.name,
      want: paused(t) ? false : t.water.on,
      paused: paused(t) && !t.water.forced,
      real: t.water.real,
      // Ballon déjà chaud : alimenté, il ne prend pas de puissance.
      power: !t.water.needs && t.water.on && t.water.real ? 0 : t.water.power,
      forced: forced(t.dev),
    })),
    ...heaters,
  ].map((c) =>
    // Arrêt forcé : ce qu'il consommerait encore est déjà dans le compteur, rien n'est réservé.
    c.forced === null || c.refused ? c : { ...c, want: false, power: meter === null ? c.power : 0 },
  );
}

/** Dans l'état demandé : marche ou arrêt, et le bon ordre ou la bonne température. */
const like = (c, want, set, mode) =>
  c.real === want && isSet(c.raw, set) && (!want || mode == null || c.hasMode === mode);
const sameOrder = (order, c) =>
  order.want === c.want &&
  (order.set ?? null) === (c.set ?? null) &&
  (order.mode ?? null) === (c.mode ?? null);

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
    if (!order.ok && readAt > order.at && like(c, order.want, order.set, order.mode))
      Object.assign(order, { ok: true, tries: 0 });
    else if (order.ok && !like(c, order.want, order.set, order.mode)) {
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
    const same = sameOrder(order, c);
    if (like(c, c.want, c.set, c.mode) && !(open && !same)) return false;
    return !(open && same && now - order.at < (order.tries < TRIES ? RETRY : SLOW));
  };
  const give = (c) => {
    const order = orders[c.dev];
    const again = sameOrder(order, c) && !order.ok;
    Object.assign(order, {
      want: c.want,
      ...(c.drive ? { set: c.set } : {}),
      ...(c.mode == null && order.mode == null ? {} : { mode: c.mode }),
      ok: false,
      at: now,
      first: again ? order.first : now,
      tries: again ? order.tries + 1 : 1,
    });
    send.push({
      dev: c.dev,
      id: c.id,
      name: c.name,
      on: c.want,
      again,
      ...(c.drive
        ? {
            drive: c.drive,
            set: c.set,
            fahrenheit: c.fahrenheit,
            modeDev: c.want ? c.modeDev : null,
            devs: c.devs,
            byMode: c.byMode,
            mode: c.mode,
          }
        : {}),
    });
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
    if (order.want !== undefined && !order.ok && order.tries >= TRIES && now - order.first >= LATE)
      faults.push({
        key: `ordre:${c.id}`,
        text: c.forced
          ? `${c.name} : arrêt forcé demandé, mais Gladys ne confirme pas l’arrêt. Vérifie-le toi-même. Je réessaie toutes les 10 min`
          : `${c.name} : ne répond pas à la demande ${order.want ? 'de marche' : 'd’arrêt'}. Je réessaie toutes les 10 min`,
      });
    const again = c.forced && order.flips.some((t) => t > c.forced);
    if (again)
      faults.push({
        key: `autre:${c.id}`,
        text: `${c.name} : rallumé sans Thermopilote pendant l’arrêt forcé. J’ai renvoyé l’arrêt`,
      });
    else if (order.flips.length >= 3)
      faults.push({
        key: `autre:${c.id}`,
        text: `${c.name} : changé ${order.flips.length} fois en une heure sans Thermopilote. Une ancienne scène ou une autre commande est peut-être encore active`,
      });
  }
  return { send, waits, faults };
}
