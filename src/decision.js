// Cœur de l'intégration : décide ce qu'il FAUDRAIT faire. Fonction pure, sans aucune commande (voir commande.js).
import { rateAt } from './tarif.js';
import { tanksOf } from './reglages.js';
import {
  currentRange,
  enoughCheap,
  hotNow,
  stillWarm,
  trackWater,
  waterHours,
  waterPlan,
  waterSlot,
} from './ballon.js';
import { surpriseHeats, surpriseText } from './imprevu.js';
import {
  MIN,
  HOUR,
  inRanges,
  nextStart,
  startForHours,
  minutesToEnd,
  dayClock,
  clock,
} from './temps.js';
import { EARLY, acModeOf, isSoft, orderOf, stopsByMode } from './reglables.js';
import { isFree, paceOf, refusesSwitch, startRate, typeOf } from './types.js';
import { coolOf, holdOver, holdable, stateOf, usualTarget } from './consigne.js';
import { leakOf } from './portes.js';
import { lockTrip, planTrip, restartWhy, tripPhase } from './absence.js';
import { cheapStart, storeHeat } from './avance.js';
import { nextArrival, presenceAt } from './presence.js';
import { likelyRooms, roomMode } from './usages.js';
import { itemsOf } from './maison.js';
import { fullNow, sunStep } from './soleil.js';
import { DEFAULT_DELAY, houseRest } from './puissance.js';

// Quand la puissance manque, une pièce occupée passe devant une pièce vide, sauf si celle-ci est
// plus loin de sa consigne d'au moins 1,5 °C.
// Un chauffage en marche garde sa place, sauf si une autre pièce est bien plus froide (1,5 °C de plus) :
// sinon deux pièces proches se passeraient la main toutes les 5 minutes.
const KEEP = 3; // demi-degrés
const REST = 500; // W gardés pour le reste de la maison
const BLIND_REST = 1500; // W gardés pour lui quand aucun compteur ne le mesure
const COOLS = 1.5; // °C par heure, pour une clim en froid, avant la mesure
const COLD = 1.5; // °C sous la consigne : les chauffages passent avant un second chauffe-eau
const LEAVES = 'Attend : la puissance va aux chauffages';
const OCCUPIED = 3; // demi-degrés
// Aucune température, même estimée : une chauffe courte chaque heure protège du gel, sans jamais
// laisser le radiateur allumé sans fin.
export const BLIND = { on: 15, off: 45 }; // minutes

export const powerOf = (item, learned) =>
  typeOf(item).watts ?? ((item.pm !== 'man' && learned[item.id]) || Number(item.w) || 0);

/**
 * Puissance d'un contacteur et de tous ses chauffages. La mesure vaut pour l'ensemble, donc elle
 * n'est comptée qu'une fois. Les watts saisis, eux, sont ceux de chaque chauffage et s'ajoutent.
 */
export function circuitPower(items, learned) {
  const measured = items
    .filter((i) => !isFree(i) && i.pm !== 'man' && learned[i.id])
    .map((i) => learned[i.id]);
  if (measured.length) return Math.max(...measured);
  return items.reduce((sum, i) => sum + powerOf(i, {}), 0);
}

/** Circuits mesurés, un par contacteur : deux chauffages sur le même ne comptent qu'une fois. */
export function circuitsOf({ house, readings, tanks = [], learned }) {
  const groups = new Map();
  for (const { reading, power, dev } of tanks)
    if (reading) groups.set(reading.measure ?? reading, { reading, items: [], power, dev });
  for (const [id, reading] of Object.entries(readings)) {
    const key = reading.measure ?? reading;
    const item = house.items.find((i) => i.id === id);
    if (!groups.has(key)) groups.set(key, { reading, items: [], dev: item?.dev });
    if (item) groups.get(key).items.push(item);
  }
  return [...groups].map(([key, { reading, items, power, dev }]) => ({
    key,
    ...reading,
    // Arrêt forcé : disjoncteur coupé, la dernière mesure peut dater d'avant.
    ...(house.stops?.[dev] ? { power: null } : {}),
    expected: power ?? circuitPower(items, learned),
  }));
}

/** Vitesse de chauffe de chaque pièce : choisie à la main, sinon apprise. Absente : 1 °C par heure. */
const ratesOf = (house, learned = {}) => ({
  // Avant toute mesure : la vitesse ordinaire de ce type de chauffage.
  ...Object.fromEntries(
    house.rooms
      .map((r) => [r.id, startRate(itemsOf(house, r, 'heater'))])
      .filter(([, rate]) => rate !== 1),
  ),
  ...learned,
  ...Object.fromEntries(house.rooms.filter((r) => r.rm === 'man').map((r) => [r.id, r.rv])),
});

const NEAR_STOVE = 1; // °C sous la cible avant d'aider un poêle déjà allumé à côté
/** Pièces réchauffées par un poêle allumé ailleurs. */
export const warmedByStove = (house, burns) =>
  new Set(house.items.filter((i) => i.ty === 'poele' && burns(i)).flatMap((i) => i.also ?? []));

const LEVEL = { Confort: 0, Nuit: 1, Éco: 2, Absence: 3, 'Hors-gel': 4 };

/** Température visée tant que personne n'est rentré : en Éco, le Confort attend l'arrivée. */
const backMode = (config) => (config.back_mode === 'comfort' ? 'Confort' : 'Éco');
/** Le mode d'une pièce chauffée avant une arrivée, d'après ce choix. Un mode fixe passe avant. */
const beforeBack = (config, own) =>
  config.auto && !own.fixed && own.mode === 'Confort' ? { ...own, mode: backMode(config) } : own;

/** Chauffages d'une pièce, sans ceux en arrêt forcé. */
const usable = (house, room) => itemsOf(house, room, 'heater').filter((i) => !house.stops?.[i.dev]);

/** Puissance des chauffages d'une pièce, en W. Un contacteur partagé est réparti entre ses chauffages. */
export const heatPower = (house, items, learned = {}) =>
  items.reduce((sum, item) => {
    const group = house.items.filter((i) => i.k === 'heater' && i.dev && i.dev === item.dev);
    return sum + circuitPower(group.length ? group : [item], learned) / (group.length || 1);
  }, 0);

/**
 * Plusieurs chauffe-eau : ils chauffent ensemble si la puissance maximale suffit pour eux et pour tous
 * les chauffages, allumés ou non ; sinon l'un après l'autre. Rend le rang de passage de chacun, 0 pour
 * celui qui garde la fin des heures creuses. Ne dépend pas du moment : le choix ne change pas sans arrêt.
 */
export function waterTurns({ house, config, learned = {} }, tanks) {
  const free = (dev) => dev && !house.stops?.[dev];
  const heaters = house.items.filter((i) => i.k === 'heater' && free(i.dev));
  const room =
    config.max_power - aside(house, config, learned) - heatPower(house, heaters, learned.power);
  let turn = 0;
  let sum = 0;
  return tanks.map((tank) => {
    if (!free(tank.dev)) return turn;
    const power = tankPowerOf(tank, learned);
    if (sum && sum + power > room) {
      turn += 1;
      sum = 0;
    }
    sum += power;
    return turn;
  });
}

/** Un seul appareil commandé, le plus puissant, en W. */
const biggest = (house, config, learned) => {
  const heaters = house.items.filter((i) => i.k === 'heater' && i.dev);
  return Math.max(
    0,
    ...tanksOf(house, config)
      .filter((t) => t.dev)
      .map((t) => tankPowerOf(t, learned)),
    ...heaters.map((i) =>
      circuitPower(
        heaters.filter((o) => o.dev === i.dev),
        learned.power ?? {},
      ),
    ),
  );
};

/**
 * Marge, avec la place gardée pour le reste de la maison quand aucun compteur ne le mesure. En automatique, moins pour
 * un petit abonnement : le quart de sa puissance au plus, et jamais au point d'empêcher l'appareil le plus puissant de
 * démarrer. `taken` : ce qui est déjà pris par les appareils seulement mesurés.
 */
function blindMargin(house, config, learned, taken = 0) {
  if (config.reserve_mode === 'man') return config.margin + config.reserve;
  const least = Math.max(config.margin * 2, REST);
  // Compteur choisi, mais muet un moment : il reviendra, rien ne change pour si peu.
  if (house.meter) return least;
  const wanted = config.margin + Math.min(BLIND_REST, config.max_power / 4);
  const room = config.max_power - taken - biggest(house, config, learned);
  return Math.max(least, Math.min(wanted, room));
}

/** Ce qu'une prévision laisse de côté : la marge et le reste de la maison. */
const aside = (house, config, learned) =>
  house.meter ? config.margin + REST : blindMargin(house, config, learned);

const tankPowerOf = ({ id, config }, learned) =>
  (config.wh_power_mode === 'auto' && learned.power?.[id]) || config.wh_power;

/** Ce que l'on sait de la maison pour prévoir une absence : consignes, puissances, vitesses apprises. */
function thermalHome({ house, config, temps, learned, outside }, goal = null) {
  const rooms = house.rooms
    .map((room) => {
      const items = usable(house, room);
      return {
        heated: items.length > 0,
        t: temps[room.id]?.t ?? null,
        comfort: goal ? goal(room) : room.t[LEVEL[room.fix] ?? LEVEL[backMode(config)]],
        away: room.t[3],
        frost: room.t[4],
        // Presque rien pour une chaleur qui ne vient pas de l'électricité : elle ne compte pas dans le prix.
        power: items.every(isFree) ? 0.01 : heatPower(house, items, learned.power) / 1000,
        rate: learned.rates?.[room.id] ?? null,
        tau: learned.cooling?.[room.id] ?? null,
      };
    })
    .filter((r) => r.heated);
  // Le reste de la maison garde un peu de place.
  return {
    rooms,
    outside,
    limit: Math.max(1, (config.max_power - aside(house, config, learned)) / 1000),
  };
}

/**
 * Chauffer avant l'arrivée : seuil de présence, prochaine arrivée et avance, avec le détail de
 * chaque pièce. L'interface montre ces mêmes valeurs.
 */
export function anticipation({ house, config, habits, temps, rates, now, cools = null }) {
  const level = LEVEL[backMode(config)];
  const threshold = house.probM === 'man' ? house.prob / 100 : 0.55;
  const rooms = house.rooms
    .filter((r) => usable(house, r).length && temps[r.id]?.t != null)
    .map((r) => {
      // En été : le temps de rafraîchir, et seulement là où il y a une clim.
      if (cools) {
        const rate = cools[r.id] ?? 0;
        const target = coolOf(r)[level];
        const minutes = rate && Math.min(240, (Math.max(0, temps[r.id].t - target) / rate) * 60);
        return { id: r.id, rate: rate || 1, learned: false, target, minutes };
      }
      const rate = rates[r.id] ?? 1;
      const minutes = Math.min(240, (Math.max(0, r.t[level] - temps[r.id].t) / rate) * 60);
      return { id: r.id, rate, learned: rates[r.id] != null, target: r.t[level], minutes };
    });
  const lead = house.adv === 'fix' ? house.advMin : Math.max(5, ...rooms.map((r) => r.minutes));
  const arrival = nextArrival(house, habits, now, threshold, 24);
  return {
    threshold,
    chance: presenceAt(house, habits, now, now),
    arrival,
    lead,
    start: arrival && arrival.at - lead * MIN,
    rooms,
  };
}

/**
 * Retour habituel : l'heure de relance la moins chère, ou null s'il n'y a rien à gagner. Seules comptent
 * les pièces qui serviront à l'arrivée, à la température de ce moment-là.
 */
function cheapReturn(input, ahead, price) {
  const { house, config, people, learned, now } = input;
  const { arrival, threshold, start } = ahead;
  if (!arrival || house.adv === 'fix' || arrival.at <= now) return null;
  const { at } = arrival;
  const expected = people.filter(
    (p) =>
      (presenceAt({ ...house, people: [p] }, input.peopleHabits?.[p.id] ?? {}, at, now) ?? 0) >=
      threshold,
  );
  const back = expected.length ? expected : people;
  const goals = new Map(
    house.rooms.map((room) => {
      const arriving = roomMode({
        room,
        home: { mode: arrivalMode(config, at), why: '' },
        plan: house,
        people: people.map((p) => ({ ...p, in: back.includes(p) })),
        config,
        phase: { phase: 'none' },
        habits: input.peopleHabits ?? {},
        temp: input.temps[room.id]?.t ?? null,
        rate: 1,
        now: at,
      });
      return [room.id, usualTarget(room, beforeBack(config, arriving)) ?? room.t[3]];
    }),
  );
  const home = thermalHome(input, (room) => goals.get(room.id));
  const tank = tanksOf(house, config).reduce(
    (sum, t) => sum + (t.dev && !house.stops?.[t.dev] ? tankPowerOf(t, learned) : 0),
    0,
  );
  return cheapStart({
    ...home,
    rooms: home.rooms.filter((r) => r.t !== null && r.comfort > r.away),
    tank: tank / 1000,
    now,
    at,
    usual: start,
    price,
    kept: input.early,
  });
}

/** Le chauffage est-il déjà parti pour cette arrivée ? Elle peut bouger d'un quart d'heure à l'autre. */
const goneFor = (started, arrival) =>
  Boolean(started && arrival && Math.abs(started.at - arrival.at) <= 30 * MIN);

/** Le mode d'une arrivée : la nuit, inutile de chauffer en Confort. */
const arrivalMode = (config, at) => (inRanges(config.nightRanges, at) ? 'Nuit' : backMode(config));

/**
 * Mode de la maison, avec la raison en une phrase. `early` : départ choisi d'après les prix. `started` : arrivée
 * pour laquelle le chauffage est déjà parti. Il continue, même si les pièces montent plus vite que prévu.
 */
export function chooseMode({
  house,
  config,
  people,
  habits,
  trip,
  phase,
  temps,
  rates,
  now,
  early = null,
  started = null,
  cools = null,
}) {
  // L'été passe avant tout, hors-gel compris : aucun chauffage ne doit s'allumer.
  if (config.summer)
    return { mode: 'Arrêt', why: 'Été, tous les chauffages devraient être coupés' };
  const home = people.some((p) => p.in) || !people.length;
  if (phase.phase === 'away') return { mode: trip.frost ? 'Hors-gel' : 'Absence', why: phase.text };
  if (phase.phase === 'restart') {
    const reason = restartWhy(trip);
    return {
      mode: backMode(config),
      why: `${phase.text}, prévu ${dayClock(trip.back)}${reason ? `. ${reason}` : ''}`,
    };
  }
  if (!config.auto) return { mode: house.manual, why: 'Mode choisi à la main' };
  if (home) {
    return inRanges(config.nightRanges, now)
      ? { mode: 'Nuit', why: 'Quelqu’un est là, horaire de nuit' }
      : {
          mode: 'Confort',
          why: people.length
            ? 'Quelqu’un est là'
            : 'Personne n’est déclaré, la maison est considérée comme occupée',
        };
  }
  const { arrival, lead, start } = anticipation({
    ...{ house, config, habits, temps, rates, now, cools },
  });
  if (early?.on)
    return {
      mode: arrivalMode(config, early.at),
      why: `Arrivée probable vers ${clock(early.at)} : chauffage lancé aux heures où le courant est moins cher`,
    };
  if (early) return { mode: 'Absence', why: 'Personne à la maison' };
  // L'arrivée prévue est dépassée d'office si elle vaut « maintenant » : personne n'est venu.
  const gone = goneFor(started, arrival);
  if (arrival && arrival.at > now && (now >= start || gone)) {
    const first = gone ? started.start : now;
    const minutes = gone ? (arrival.at - first) / MIN : lead;
    return {
      mode: arrivalMode(config, arrival.at),
      why: `Arrivée probable vers ${clock(arrival.at)} : chauffage lancé ${Math.round(minutes)} min avant`,
      started: { at: arrival.at, start: first },
    };
  }
  return { mode: 'Absence', why: 'Personne à la maison' };
}

/** Le chauffe-eau devrait-il chauffer ? `usual` : raison ordinaire, que l'état et les heures disent déjà. */
export function decideWater(input) {
  const base = wantWater(input);
  // Le temps du jour ne limite que la chauffe ordinaire, en heures creuses.
  if (!base.on || !base.daily) return base;
  const slot = waterSlot(input);
  return { usual: Boolean(base.usual && !slot.why), ...slot, why: slot.why ?? base.why };
}

/**
 * Arrêt prévu pendant une chauffe : fin des heures creuses, ou temps du jour atteint s'il l'est avant. Le
 * thermostat du ballon peut couper plus tôt. null en marche forcée, qui n'a pas de fin.
 */
export function stopOf(water, config, now) {
  if (water.asked) return null; // un imprévu finit quand l'eau est chaude
  const range = water.on && config.wh_mode !== 'force' && currentRange(config.ranges, now);
  if (!range) return null;
  const open = water.full || config.wh_time === 'auto'; // seul le thermostat du ballon arrête avant
  const left = open || water.reserve === undefined ? Infinity : water.reserve * HOUR;
  if (now + left >= range.end) return range.end;
  // Par pas de 5 minutes : l'heure affichée ne bouge pas sans arrêt.
  return Math.min(range.end, Math.round((now + left) / (5 * MIN)) * 5 * MIN);
}

/**
 * Le programme refait la décision des centaines de fois. Tant que le retour est loin, l'absence calculée il y a moins
 * d'une heure convient : l'heure de la relance se cherche dans les trois derniers jours.
 */
function tripAgain({ trips, house, tripLock, now }, planned) {
  if (!trips) return planned();
  const key = JSON.stringify([house.abs, tripLock]);
  const fresh = trips.key === key && now - trips.at < HOUR && trips.trip?.back - now > 96 * HOUR;
  if (!fresh) Object.assign(trips, { key, at: now, trip: planned() });
  return trips.trip;
}

/**
 * Prochaine chauffe prévue, en refaisant la décision à chaque début possible : heures creuses, imprévu,
 * absence. null si rien n'est prévu avant le retour de quelqu'un. `phaseAt` : phase de l'absence à un instant.
 */
export function nextHeatOf({ now, phaseAt, ...input }) {
  const { config, house, trip, water } = input;
  const { ranges } = config;
  const plan = waterPlan({ config, house });
  // Ce que le ballon saura à cet instant, avec le même suivi que le vrai : journée finie, temps prévu refait, plages
  // qui se partagent le temps. Une copie : rien n'est appris ici.
  const known = (time) => {
    if (time === now || !water.day) return water;
    const later = { ...water, day: { ...water.day } };
    trackWater(later, { ranges, plan, reading: null, now: time });
    return later;
  };
  const extra = [trip?.water, water.surprise?.from, water.surprise?.night].filter((t) => t > now);
  let t = now;
  for (let i = 0; i < 12; i += 1) {
    const phase = phaseAt(t);
    // Après le retour, tout dépend de l'heure où quelqu'un rentre vraiment.
    if (['away', 'restart'].includes(phase.phase) && t >= trip.back) return null;
    const then = decideWater({
      ...input,
      now: t,
      phase,
      water: known(t),
      emptyHours: input.home ? 0 : input.emptyHours + (t - now) / HOUR,
    });
    if (then.on && t > now) return t;
    // Départ calculé plus tard dans la plage : vérifié à cette heure-là, la maison peut être vide depuis trop longtemps.
    if (then.startAt > t) {
      t = then.startAt;
      continue;
    }
    const later = [nextStart(ranges, t), ...extra].filter((x) => x > t);
    if (!later.length) return null;
    t = Math.min(...later);
  }
  return null;
}

/** Un départ dans les deux heures qui suivent la plage en cours : l'eau chauffée ne servirait presque pas. */
const LEAVING = 2 * HOUR;

function wantWater({ config, home, emptyHours, trip, phase, water, now }) {
  const cheap = inRanges(config.ranges, now);
  const wait = 'Attend les prochaines heures creuses';
  // Un imprévu signalé sur une carte passe avant le fonctionnement choisi, le temps de chauffer l'eau.
  if (config.wh_mode !== 'force' && surpriseHeats(water.surprise, config.ranges, now))
    return {
      on: true,
      asked: true,
      refill: true,
      why: surpriseText(water.surprise, config.ranges, now),
    };
  if (config.wh_mode === 'off') return { on: false, why: 'Arrêt choisi à la main' };
  if (config.wh_mode === 'force') return { on: true, why: 'Marche forcée' };
  if (config.wh_mode === 'hc')
    return cheap
      ? { on: true, daily: true, usual: true, why: 'Heures creuses' }
      : { on: false, usual: true, why: wait };
  if (config.wh_mode === 'auto') {
    if (!home) return { on: false, why: 'Personne à la maison' };
    return cheap
      ? { on: true, daily: true, usual: true, why: 'Heures creuses et quelqu’un est là' }
      : { on: false, usual: true, why: wait };
  }
  if (phase.phase === 'away' || phase.phase === 'restart') {
    if (trip.water === null)
      return { on: false, why: 'Absence prévue : il chauffera dès le retour' };
    // Chauffe déjà commencée : le temps appris en route, souvent plus court, ne la coupe pas.
    const range = cheap ? currentRange(config.ranges, now) : null;
    const begun = range && water.run === range.end && trip.water < range.end;
    if (now < trip.water && !begun)
      return { on: false, why: `Absence prévue : prochaine chauffe ${dayClock(trip.water)}` };
    return cheap
      ? { on: true, why: 'Eau chaude prête pour le retour', run: range.end }
      : { on: false, usual: true, why: wait };
  }
  if (!home && emptyHours >= config.wh_empty_hours) {
    return { on: false, why: `Personne depuis ${Math.floor(emptyHours)} h : arrêt automatique` };
  }
  if (!cheap) return { on: false, usual: true, why: wait };
  if (phase.phase === 'before') {
    const range = currentRange(config.ranges, now);
    const leaves = `Départ ${dayClock(trip.from)}`;
    // Départ pendant cette plage, pour un jour au moins : l'eau refroidirait sans servir.
    if (trip.hours >= 24 && trip.from < range.end)
      return { on: false, why: `${leaves} : inutile de chauffer l’eau avant` };
    // Départ bientôt, et une autre chauffe complète avant le retour : une seule suffit.
    const again =
      trip.water !== null &&
      enoughCheap(
        config.ranges,
        Math.max(range.end, trip.from),
        trip.back,
        waterHours(config, water),
      );
    if (trip.from < range.end + LEAVING && again && stillWarm(water, range))
      return {
        on: false,
        why: `${leaves}. L’eau chauffera pendant l’absence, ${dayClock(trip.water)}, pour le retour`,
      };
  }
  const session = water.hot && now - (water.hotAt ?? 0) < 4 * HOUR;
  if (session) return { on: true, daily: true, why: 'Heures creuses, ballon déjà chaud' };
  return {
    on: true,
    daily: true,
    usual: home,
    why: home
      ? 'Heures creuses'
      : 'Heures creuses. Personne pour le moment, mais aucune absence en cours',
  };
}

/**
 * Décision complète.
 * `temps` : { [pièce]: { t, estimated, confidence } } ; `virtual` : états décidés avant,
 * { [chauffage]: { on, since } }. Rend la nouvelle décision et le nouvel état virtuel.
 */
export function decide(given) {
  // En été, une maison avec une clim : elle peut refroidir, tout le reste est coupé.
  const clims = new Set(given.clims);
  const cooling = Boolean(given.cooling && clims.size);
  const input = {
    ...given,
    config: cooling ? { ...given.config, summer: false } : given.config,
    learned: { ...given.learned, rates: ratesOf(given.house, given.learned?.rates) },
  };
  const {
    house,
    config,
    people,
    temps,
    meter,
    readings,
    whReading,
    learned,
    virtual = {},
    windows = {},
    now,
  } = input;
  const delay = input.delay ?? 5;
  const home = people.some((p) => p.in) || !people.length;
  // Le même instant est demandé pour chaque heure de départ essayée, et par chaque pas du programme (`rates`).
  const known = input.rates ?? new Map();
  const price = (t) => {
    if (!known.has(t)) known.set(t, rateAt(config, input.days, t).price);
    return known.get(t);
  };
  const planned = () =>
    planTrip(
      house.abs,
      config.waterRanges,
      {
        home: thermalHome(input),
        eco: config.back_mode === 'eco',
        lock: input.tripLock,
        now,
        price,
        sign: input.sign,
      },
      waterHours(config, learned.water),
    );
  const trip = house.abs.on ? tripAgain(input, planned) : null;
  const someone = people.some((p) => p.in);
  const phase = tripPhase(house.abs, trip, now, someone);
  // Plus tard, un départ prévu aura eu lieu.
  const phaseAt = (t) =>
    tripPhase(house.abs, trip, t, someone && !(now < trip?.from && t >= trip.from));
  // Vitesse de chaque clim quand elle refroidit : apprise, sinon ordinaire.
  const cools = cooling
    ? Object.fromEntries(
        house.rooms
          .filter((r) => usable(house, r).some((i) => clims.has(i.id)))
          .map((r) => [r.id, learned.coolRates?.[r.id] ?? COOLS]),
      )
    : null;
  const ahead = anticipation({ ...input, rates: learned.rates, cools });
  // Déjà parti pour ce retour : les prix ne le font plus attendre.
  const gone = goneFor(input.started?.home, ahead.arrival);
  const early =
    gone ||
    home ||
    cooling ||
    !config.auto ||
    config.summer ||
    ['away', 'restart'].includes(phase.phase)
      ? null
      : cheapReturn(input, ahead, price);
  const {
    mode,
    why,
    started = null,
  } = chooseMode({
    ...input,
    trip,
    phase,
    early,
    started: input.started?.home ?? null,
    rates: learned.rates,
    cools,
  });
  // Le premier chauffe-eau garde la fin des heures creuses ; ceux qui ne peuvent pas chauffer avec lui
  // se placent avant.
  const list = tanksOf(house, config);
  const turns = waterTurns(input, list);
  const slots = []; // heures prises par chaque rang, dans la plage en cours et avant un retour
  const before = (key, turn) =>
    slots.slice(0, turn).reduce((sum, slot) => sum + (slot?.[key] ?? 0), 0);
  const tanks = list.map((tank, i) => {
    const turn = turns[i];
    const memory = (i ? learned.waters?.[tank.id] : learned.water) ?? {};
    const reading = (i ? input.tankReadings?.[tank.id] : whReading) ?? null;
    const own = tank.config;
    const forced = Boolean(tank.dev && house.stops?.[tank.dev]);
    const hours = waterHours(own, memory);
    const ownTrip =
      trip && i
        ? {
            ...trip,
            water: startForHours(own.ranges, trip.back, hours + before('trip', turn), trip.from),
          }
        : trip;
    const wanted = {
      config: own,
      house,
      home,
      emptyHours: input.emptyHours ?? 0,
      trip: ownTrip,
      phase,
      water: memory,
      now,
      after: before('range', turn),
      early: turn,
    };
    const water = forced ? { on: false, why: 'Arrêt forcé (maintenance)' } : decideWater(wanted);
    if (tank.dev && !forced) {
      slots[turn] ??= { range: 0, trip: 0 };
      slots[turn].range = Math.max(slots[turn].range, water.reserve ?? 0);
      if (own.wh_mode === 'smart') slots[turn].trip = Math.max(slots[turn].trip, hours);
    }
    // Ballon chaud : il reste alimenté mais ne consomme plus, sa puissance n'est pas réservée.
    // Juste après l'allumage, 0 W veut seulement dire que la mesure n'est pas encore arrivée.
    const resting =
      reading?.on &&
      reading.power !== null &&
      reading.power < 50 &&
      (reading.powerAt ?? 0) >= (reading.changedAt ?? 0) &&
      now - (reading.changedAt ?? 0) >= Math.max(delay, DEFAULT_DELAY) * MIN;
    // Eau déjà chaude : il reste prêt à compléter, mais seulement avec la puissance que les chauffages laissent.
    const spare = Boolean(
      water.on &&
      !water.asked &&
      memory.restAt >= (currentRange(own.ranges, now)?.start ?? now) &&
      (water.refill || water.why.includes('déjà chaud')),
    );
    // Pendant une absence, l'heure de la prochaine chauffe ; null : seulement après le retour.
    const gone = own.wh_mode === 'smart' && ['away', 'restart'].includes(phase.phase);
    const planned = gone && (ownTrip.water === null || ownTrip.water > now);
    return {
      ...water,
      resting: Boolean(resting),
      ...(planned ? { nextAt: ownTrip.water } : {}),
      stopAt: resting ? null : stopOf(water, own, now),
      // Rien à annoncer pendant une chauffe, ni quand il est arrêté ou allumé à la main.
      next:
        forced ||
        (water.on && !resting) ||
        ['force', memory.surprise ? '' : 'off'].includes(own.wh_mode)
          ? undefined
          : nextHeatOf({
              ...wanted,
              water: water.on && resting ? hotNow(memory, now) : memory,
              phaseAt,
            }),
      surprise: memory.surprise && !forced ? surpriseText(memory.surprise, own.ranges, now) : null,
      hours,
      id: tank.id,
      name: tank.name,
      dev: tank.dev,
      forced,
      power: tankPowerOf(tank, learned),
      needs: Boolean(
        tank.dev &&
        water.on &&
        !((water.refill || water.why.includes('déjà chaud')) && resting) &&
        !(spare && reading?.on === false),
      ),
      spare,
      reading,
      real: reading?.on ?? null,
      realPower: reading?.power ?? null,
      readAt: reading?.powerAt ?? null,
      changedAt: reading?.changedAt ?? null,
    };
  });
  const [water] = tanks;
  const likely = likelyRooms({ house, people, config, now });
  const usedBy = (room) =>
    people.filter((p) => likely[p.id]?.rooms.includes(room.id)).map((p) => p.name);
  const coolsIn = (room) => cooling && usable(house, room).some((i) => clims.has(i.id));
  const ownOf = (room) => {
    if (cooling && !coolsIn(room)) return { mode: 'Arrêt', why: 'Été : chauffage coupé' };
    const wanted = roomMode({
      room,
      home: { mode, why },
      plan: house,
      people,
      config,
      phase,
      habits: input.peopleHabits ?? {},
      temp: temps[room.id]?.t ?? null,
      rate: learned.rates[room.id] ?? 1,
      now,
      early,
      started: input.started?.rooms[room.id] ?? null,
    });
    const own = home ? wanted : beforeBack(config, wanted);
    // Les températures choisies pour l'hiver ne servent pas à refroidir.
    return cooling ? { ...own, t: null, cool: true } : own;
  };
  /** Un chauffage électrique au moins : lui seul profite des heures creuses ou évite un jour cher. */
  const electric = (room) => !itemsOf(house, room, 'heater').every(isFree);

  // Courant en trop des panneaux : l'eau qui attendait les heures creuses, puis une pièce occupée.
  const sunUse = input.sun || input.sunState?.runs ? (config.sun_use ?? 'off') : 'off';
  const sunBefore = input.sunState ?? {};
  const sunFull = { ...sunBefore.full };
  const sunList = [];
  if (['water', 'both'].includes(sunUse))
    for (const tank of tanks) {
      const ours = sunBefore.runs?.[tank.id];
      if (!tank.dev || tank.forced || tank.on || !(tank.usual || tank.startAt)) continue;
      // Alimenté et ne consomme plus : l'eau est chaude.
      if (ours && tank.resting) sunFull[tank.id] = now;
      if (fullNow({ full: sunFull }, tank.id, now)) continue;
      const used = tank.real ? (tank.realPower ?? tank.power) : 0;
      sunList.push({ id: tank.id, power: tank.power, used });
    }
  const sunRoom = ['both', 'rooms'].includes(sunUse) ? roomForSun() : null;
  if (sunRoom) sunList.push(sunRoom);
  const sun = sunStep({ ...sunBefore, full: sunFull }, { sun: input.sun, list: sunList, now });
  for (const tank of tanks)
    if (sun.runs[tank.id])
      Object.assign(tank, {
        on: true,
        sun: true,
        needs: true,
        usual: false,
        why: 'Courant en trop des panneaux solaires',
        next: undefined,
      });

  /** Une pièce en Confort, déjà à sa température : elle peut prendre 1 °C d'avance. La même tant que c'est possible. */
  function roomForSun() {
    if (!home || phase.phase === 'away' || phase.phase === 'restart') return null;
    const able = house.rooms.flatMap((room) => {
      const items = usable(house, room).filter((i) => i.dev);
      const own = ownOf(room);
      const temp = temps[room.id];
      const goal = usualTarget(room, own);
      const id = `r:${room.id}`;
      const ours = Boolean(sunBefore.runs?.[id]);
      const held = input.holds?.[room.id] && !holdOver(input.holds[room.id], own, now);
      if (!items.length || cooling || !electric(room)) return [];
      if (held || own.fixed || own.mode !== 'Confort' || goal === null) return [];
      if (temp?.t == null || temp.estimated || windows[room.id]?.open) return [];
      if (
        temp.t < goal - config.hysteresis ||
        temp.t >= goal + (ours ? 1 + config.hysteresis : 0.5)
      )
        return [];
      const seen = new Set();
      const used = items.reduce((sum, i) => {
        const r = readings[i.id];
        if (!r?.on || seen.has(i.dev)) return sum;
        seen.add(i.dev);
        return sum + (r.power ?? powerOf(i, learned.power ?? {}));
      }, 0);
      const power = heatPower(house, items, learned.power);
      return [{ id, room, power, used, ours, busy: usedBy(room).length > 0, rank: room.rk }];
    });
    return able.sort((a, b) => b.ours - a.ours || b.busy - a.busy || a.rank - b.rank)[0] ?? null;
  }

  // Reste de la maison = compteur - circuits pilotés mesurés.
  // Deux chauffages sur le même contacteur donnent la même mesure : elle ne compte qu'une fois.
  const rest = houseRest({
    circuits: circuitsOf({ house, readings, tanks, learned: learned.power ?? {} }),
    meter,
    meterAt: input.meterAt,
    delay,
    lag: input.lag ?? null,
    balance: input.balance,
    now,
  });
  // Appareils seulement mesurés : le compteur général les voit déjà.
  const plugs =
    meter === null
      ? Object.values(input.plugs ?? {}).reduce((sum, p) => sum + (p.power ?? 0), 0)
      : 0;
  const other = rest.keep + plugs;
  const margin = meter === null ? blindMargin(house, config, learned, other) : config.margin;
  // Appareil injoignable ou resté allumé sans mesure : sa puissance est considérée comme prise.
  const limit = config.max_power - margin;
  let left = limit - other - (water.needs && !water.sun ? water.power : 0);
  // Un nouveau départ doit tenir même si le compteur n'a pas encore vu les derniers changements.
  const doubt = rest.start - rest.keep;
  // Juste éteint, à la main ou non : il se repose d'abord, comme un chauffage.
  const resting = (tank) => {
    const rested = (now - (tank.reading?.changedAt ?? 0)) / MIN;
    return tank.real === false && tank.reading.changedAt && rested < config.min_off
      ? `Repos encore ${Math.ceil(config.min_off - rested)} min`
      : null;
  };
  // Le premier chauffe-eau passe toujours : sa puissance reste réservée pendant son repos. Les suivants
  // ne démarrent que s'il en reste assez.
  if (water.needs && resting(water))
    Object.assign(water, { on: false, needs: false, why: resting(water), waiting: true });
  const serve = (tank, lacks) => {
    const wait = resting(tank) ?? (tank.power > left - (tank.real ? 0 : doubt) ? lacks : null);
    if (wait) Object.assign(tank, { on: false, needs: false, why: wait, waiting: true });
    else left -= tank.power;
  };
  // Un seul passe avant les chauffages : le premier, sinon celui qui chauffe déjà, sinon celui qui
  // devait partir le plus tôt. Une marche forcée, choisie à la main, passe aussi.
  const asking = tanks.filter((t) => t.needs || t.waiting);
  const leader =
    asking.find((t) => t === water && !t.sun) ??
    asking.find((t) => t.real) ??
    asking.at(-1) ??
    null;
  const chosen = (t) => (t === leader && !t.sun) || t.asked || t.why === 'Marche forcée';
  const extra = asking.filter((t) => t.sun || (t !== water && !chosen(t)));
  for (const tank of tanks.slice(1))
    if (tank.needs && chosen(tank)) serve(tank, 'Attend son tour : pas assez de puissance');

  const boost =
    config.off_peak_boost && phase.phase === 'none' && (home || why.startsWith('Arrivée probable'))
      ? minutesToEnd(config.ranges, now)
      : null;
  const rate = (t) => rateAt(config, input.days, t);
  const rises = storeHeat({
    now,
    left: boost,
    price,
    chance: (t) => presenceAt(house, input.habits ?? {}, t, now),
    threshold: ahead.threshold,
    tau: Math.min(60, ...Object.values(learned.cooling ?? {}).filter((v) => v > 0)),
  });
  const dear = rate(now).dear && phase.phase !== 'restart';
  const circuitsToDecide = new Map();
  const rooms = {};
  const doors = input.doors ?? [];
  // Seulement pour les portes ouvertes : ce que chaque pièce chauffée viserait, portes fermées.
  const targets = Object.fromEntries(
    (doors.some((d) => d.open) ? house.rooms : [])
      .filter((r) => itemsOf(house, r, 'heater').length)
      .map((r) => [r.id, usualTarget(r, ownOf(r))]),
  );
  const leaks = [];
  /** Le type d'une clim vient de l'appareil, pas d'un choix. */
  const ofType = (item) => (clims.has(item.id) ? { ...item, ty: 'clim' } : item);
  /**
   * Radiateur à accumulation : il se charge aux heures creuses pour la journée, avec 1 °C d'avance, et pas le reste du
   * temps, sauf contre le gel. Sans heures creuses, il suit la pièce comme les autres.
   */
  const storeTarget = (room, own, target) =>
    !config.ranges?.length || !['Confort', 'Nuit', 'Éco'].includes(own.mode)
      ? target
      : inRanges(config.ranges, now)
        ? room.t[LEVEL[own.fixed ? own.mode : 'Confort']] + 1
        : room.t[4];
  for (const room of house.rooms) {
    const temp = temps[room.id] ?? { t: null };
    const own = ownOf(room);
    let target = usualTarget(room, own);
    const hold = input.holds?.[room.id];
    const held = Boolean(hold) && holdable(own) && !holdOver(hold, own, now);
    if (held) target = hold.t;
    rooms[room.id] = {
      ...own,
      state: stateOf(own),
      usual: usualTarget(room, own),
      hold: held ? { t: hold.t, until: hold.until, mode: hold.mode ?? null } : null,
    };
    const stopped = held && hold.t === null;
    const airing = Boolean(windows[room.id]?.open);
    // Courant en trop : 1 °C d'avance, gardé dans les murs.
    if (sunRoom?.room === room && sun.runs[`r:${room.id}`]) {
      target += 1;
      rooms[room.id].why += '. 1 °C de plus : courant en trop des panneaux';
    } else if (
      !held &&
      !own.fixed &&
      !own.cool &&
      target !== null &&
      own.mode === 'Confort' &&
      rises &&
      electric(room)
    ) {
      target += 1;
      rooms[room.id].why += '. 1 °C de plus avant la fin des heures creuses';
    } else if (!held && own.cool && target !== null && own.mode === 'Confort' && rises) {
      target -= 1;
      rooms[room.id].why += '. 1 °C de moins avant la fin des heures creuses';
    }
    // Jour rouge ou pointe : un peu moins chaud, sans descendre sous la consigne d'absence.
    const saves =
      dear &&
      config.dear_drop > 0 &&
      electric(room) &&
      !held &&
      target !== null &&
      ['Confort', 'Nuit', 'Éco'].includes(own.mode);
    if (saves) {
      const lower = own.cool
        ? target + config.dear_drop
        : Math.min(target, Math.max(room.t[3], target - config.dear_drop));
      if (own.cool) rooms[room.id].why += `. ${rate(now).name} : un peu moins frais`;
      else if (lower < target) rooms[room.id].why += `. ${rate(now).name} : un peu moins chaud`;
      target = lower;
    }
    // Porte ouverte vers une pièce moins chauffée : chauffer plus qu'elle ne sert qu'à la chauffer, elle. Jamais
    // sous la consigne Éco de la pièce, et une température choisie à la main passe devant.
    const leak =
      held || own.cool || target === null ? null : leakOf(room, { doors, house, targets, temps });
    if (leak) {
      const lower = Math.min(target, Math.max(room.t[2], leak.level));
      const eco = config.door_mode !== 'warn';
      leaks.push({ id: room.id, room: room.name, to: leak.to });
      rooms[room.id].leak = { to: leak.to, since: leak.since, eco: eco && lower < target };
      if (eco && lower < target) {
        rooms[room.id].why += `. Porte ouverte vers ${leak.to} : chauffage réduit`;
        target = lower;
      } else rooms[room.id].why += `. Porte ouverte vers ${leak.to} : la chaleur s’en va`;
    }
    let lowTrust = false;
    const sure = target; // pour un appareil qui se règle avec son propre capteur
    if (
      !own.cool &&
      target !== null &&
      temp.estimated &&
      temp.confidence < 30 &&
      target > room.t[4]
    ) {
      target = room.t[4];
      lowTrust = true;
    }
    // Fenêtre ouverte : on garde seulement la protection contre le gel.
    if (airing && target !== null && !own.cool) target = Math.min(target, room.t[4]);
    const mean = { target, lowTrust };
    const { cool = false } = own;
    for (const item of itemsOf(house, room, 'heater')) {
      // Sans température sûre, l'appareil se règle avec son propre capteur.
      const alone = isSoft(readings[item.id], item);
      const banded = Boolean(typeOf(ofType(item)).band) && temp.t !== null && !mean.lowTrust;
      const soft = alone && !banded;
      // Dans une pièce que la clim refroidit, les autres chauffages sont coupés.
      const off = own.mode === 'Arrêt' || (cool && !clims.has(item.id));
      const trusts = soft && mean.lowTrust;
      target = off ? null : trusts ? sure : mean.target;
      if (trusts && airing && target !== null && !cool) target = Math.min(target, room.t[4]);
      lowTrust = mean.lowTrust && !soft;
      if (item.ty === 'accu' && !off && !held && target !== null)
        target = storeTarget(room, own, target);
      const gap =
        trusts || temp.t === null || target === null
          ? null
          : cool
            ? temp.t - target
            : target - temp.t;
      const key = item.dev || item.id;
      const same = circuitsToDecide.get(key);
      if (!same)
        circuitsToDecide.set(key, {
          items: [item],
          rooms: [room],
          room,
          target,
          gap,
          lowTrust,
          airing,
          stopped,
          soft,
          off,
          cool,
        });
      else {
        same.items.push(item);
        if (!same.rooms.includes(room)) same.rooms.push(room);
        // Un contacteur partagé suit la pièce qui a le plus besoin de chaleur.
        if ((same.stopped && !stopped) || (gap !== null && (same.gap === null || gap > same.gap)))
          Object.assign(same, { room, target, gap, lowTrust, airing, stopped, off, cool });
      }
    }
  }
  const byStove = warmedByStove(house, (item) => readings[item.id]?.on);
  const heaters = [...circuitsToDecide.values()].map((circuit) => {
    const forced = Boolean(house.stops?.[circuit.items[0].dev]);
    const c = forced ? { ...circuit, gap: null, target: null, lowTrust: false } : circuit;
    const known = c.items.map((i) => virtual[i.id]).filter(Boolean);
    const before = known.sort((a, b) => b.since - a.since)[0] ?? { on: false, since: 0 };
    const age = (now - before.since) / MIN;
    const pace = paceOf(c.items.map(ofType), config, learned.coasts?.[c.room.id]);
    const refused = refusesSwitch(c.items[0], readings[c.items[0].id]?.drive);
    // Chaleur encore en route : elle arrive seule, inutile de rallumer pour elle.
    const coming = !before.on && before.since > 0 && age < pace.wait ? pace.cut : 0;
    // Un poêle allumé à côté réchauffe déjà cette pièce : il passe d'abord.
    const near = !c.cool && c.rooms.some((r) => byStove.has(r.id)) ? NEAR_STOVE : 0;
    const [starts, ends] = pace.band ?? [
      config.hysteresis + coming + near,
      config.hysteresis - pace.cut,
    ];
    const sign = c.cool ? -1 : 1;
    const blind = c.gap === null && c.target !== null && !c.soft;
    const turn = before.on ? age < BLIND.on : !before.since || age >= Math.max(BLIND.off, pace.off);
    return {
      ...c,
      pace,
      refused,
      bounds: c.target === null ? null : [c.target - sign * starts, c.target + sign * ends],
      forced,
      item: c.items[0],
      blind,
      power: circuitPower(c.items.map(ofType), learned.power ?? {}),
      before,
      age,
      wants: blind
        ? turn
        : c.soft
          ? // Il se rallume seul : la place lui est gardée tant qu'il en est proche.
            c.target !== null && !(c.cool && c.airing) && (c.gap === null || c.gap > -EARLY)
          : c.gap !== null && !(c.cool && c.airing) && c.gap > (before.on ? -ends : starts),
    };
  });

  const waiting = heaters.some((h) => h.wants && !h.before.on && !h.pace.free);
  /** Se règle seul, et déjà à température : il passe après ceux qui ont froid. */
  const calm = (h) => h.soft && h.gap !== null && h.gap <= 0;
  /**
   * Durée minimale de marche. Une fenêtre ouverte passe devant, sauf pour un poêle : l'arrêter en plein allumage
   * l'encrasse.
   */
  const stays = (h) =>
    h.before.on &&
    h.age < h.pace.on &&
    h.gap !== null &&
    (!h.airing || h.item.ty === 'poele') &&
    !calm(h);
  const rank = (h) => {
    if (h.blind) return h.wants ? 0 : 4; // chauffe courte : elle ne doit pas attendre son tour sans fin
    if (stays(h)) return 0;
    if (h.before.on && h.age >= config.max_on && waiting && !h.pace.free) return 3; // laisse son tour
    return h.wants ? 1 : 4;
  };
  const steps = (h) =>
    Math.round((h.gap ?? 0) * 2) +
    (h.rooms.some((r) => usedBy(r).length) ? OCCUPIED : 0) +
    (h.before.on && h.wants && !calm(h) ? KEEP : 0);
  heaters.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      steps(b) - steps(a) ||
      a.room.rk - b.room.rk ||
      a.before.since - b.before.since,
  );

  // Les autres chauffe-eau prennent ce que les chauffages laissent. S'il n'en reste jamais assez, c'est
  // chacun son tour, sauf si une pièce est vraiment froide.
  const freezing = heaters.some((h) => h.wants && h.gap >= COLD);
  const firsts = extra.filter((t) => {
    const minutes = (now - (t.changedAt ?? 0)) / MIN;
    return !t.sun && !freezing && (t.real ? minutes < config.max_on : minutes >= config.max_on);
  });
  for (const tank of firsts) serve(tank, LEAVES);

  const next = {};
  const result = [];
  let used = 0;
  for (const h of heaters) {
    let on = false;
    let rest = false;
    let state;
    const reading = readings[h.item.id];
    const heats =
      reading?.on && (reading.power === null ? reading.idle === false : reading.power >= 50);
    const mustStay = stays(h);
    const mustRest = !h.before.on && h.before.since > 0 && h.age < h.pace.off;
    const lights = (input.lights?.[h.item.dev]?.list ?? []).filter(
      (t) => now - t < 24 * HOUR,
    ).length;
    const most = h.item.stove?.most ?? 3;
    // Un poêle s'use à chaque allumage. Près du gel, il s'allume quand même.
    const enough =
      h.item.ty === 'poele' &&
      !h.before.on &&
      lights >= most &&
      h.target !== null &&
      h.target - (h.gap ?? 0) > h.room.t[4] + 1;
    if (!h.item.dev) state = 'Aucun contacteur choisi';
    else if (h.forced)
      state = reading?.on ? 'Arrêt forcé, encore allumé' : 'Arrêt forcé (maintenance)';
    else if (h.refused) state = 'Poêle sur une prise : jamais coupé par Thermopilote';
    else if (mode === 'Arrêt' || h.off)
      state = config.summer || cooling ? 'Doit rester coupé : c’est l’été' : 'Arrêt demandé';
    else if (h.cool && h.target === null) state = 'Clim éteinte : personne à rafraîchir';
    else if (h.stopped) state = 'Arrêt choisi pour cette pièce';
    else if (h.gap === null && !h.blind && !h.soft) state = 'Température inconnue';
    else if (h.blind && !h.wants)
      state = h.before.on ? 'Fin de la chauffe courte' : 'Pause entre deux chauffes courtes';
    else if (!h.wants && !mustStay) {
      state = h.airing
        ? `Fenêtre ouverte : ${h.cool ? 'clim' : 'chauffage'} en pause`
        : h.cool
          ? 'Assez frais'
          : 'Assez chaud';
      // Son thermostat attend déjà : inutile de changer sa température. S'il chauffe quand même, il est coupé.
      on = rest = h.soft && !heats && !stopsByMode(reading, h.item);
    } else if (mustRest) state = `Repos encore ${Math.ceil(h.pace.off - h.age)} min`;
    else if (enough) state = `Déjà ${lights} allumages en 24 h : le poêle attend`;
    else if (h.pace.free || h.power <= left - (h.before.on ? 0 : doubt)) {
      on = true;
      left -= h.power;
      used += h.power;
      const fine = h.cool ? 'Assez frais' : 'Assez chaud';
      state = calm(h)
        ? fine
        : !h.wants
          ? `${fine}, marche minimale encore ${Math.ceil(h.pace.on - h.age)} min`
          : config.control
            ? h.cool
              ? 'Froid demandé'
              : 'Chauffage demandé'
            : h.cool
              ? 'Devrait refroidir'
              : 'Devrait chauffer';
    } else if (h.before.on) state = 'À couper : puissance dépassée';
    else
      state =
        h.power <= left
          ? 'Attend la mesure du compteur'
          : 'Attend son tour : pas assez de puissance';
    const after = on === h.before.on ? h.before : { on, since: now };
    for (const item of h.items) next[item.id] = after;
    result.push({
      id: h.item.id,
      ids: h.items.map((i) => i.id),
      room: h.room.id,
      rooms: h.rooms.map((r) => r.id),
      usedBy: [...new Set(h.rooms.flatMap(usedBy))],
      on,
      state: h.lowTrust
        ? `${state} (température trop incertaine : protection contre le gel)`
        : h.blind && h.item.dev && !h.refused && mode !== 'Arrêt'
          ? `${state} (température inconnue : ${BLIND.on} min par heure)`
          : state,
      power: h.power,
      cool: h.cool,
      free: h.pace.free,
      refused: h.refused,
      water: h.item.ty === 'eau',
      // Températures où il repartira et s'arrêtera.
      bounds: h.bounds,
      ...(reading?.drive
        ? {
            drive: reading.drive,
            raw: reading.raw,
            rest,
            // Il se règle seul, et il est assez chaud pour lui : allumé, mais en pause.
            paused: Boolean(h.soft && reading.on && !heats && (reading.idle || calm(h))),
            set: orderOf({
              reading,
              item: h.item,
              room: h.room,
              on,
              stop: h.forced || h.stopped || h.off || mode === 'Arrêt',
              target: h.target,
            }),
            modeDev: reading.modeDev ?? null,
            devs: reading.devs ?? null,
            byMode: stopsByMode(reading, h.item),
            acMode: acModeOf(reading, h.cool),
            hasMode: reading.acMode ?? null,
            fahrenheit: reading.fahrenheit ?? false,
          }
        : {}),
      target: h.target,
      unknown: h.blind,
      forced: h.forced,
      real: reading?.on ?? null,
      // Sans mesure, mais on sait qu'il ne chauffe pas en ce moment.
      realPower: reading?.power ?? (reading?.on && reading.idle ? 0 : null),
      readAt: reading?.power == null && reading?.idle ? now : (reading?.powerAt ?? null),
      changedAt: reading?.changedAt ?? null,
    });
  }

  for (const tank of extra) if (!firsts.includes(tank)) serve(tank, LEAVES);
  // Son thermostat peut le rallumer sans prévenir : sans place pour lui, la maison dépasserait sa puissance.
  for (const tank of tanks) {
    if (!tank.dev || !tank.spare || !tank.on || tank.needs) continue;
    const off = tank.real === false ? (now - (tank.changedAt ?? 0)) / MIN : Infinity;
    if (off >= config.max_on && tank.power <= left - (tank.real ? 0 : doubt)) left -= tank.power;
    else
      Object.assign(tank, {
        on: false,
        held: true,
        why: 'Ballon déjà chaud : la puissance va aux chauffages',
      });
  }
  const tankPower = tanks.reduce((sum, t) => sum + (t.needs ? t.power : 0), 0);

  return {
    at: now,
    mode,
    why,
    home,
    trip,
    tripLock: trip && lockTrip(trip, phase),
    phase,
    water,
    waters: tanks,
    rooms,
    ahead: { ...ahead, early },
    // Chauffes lancées en avance, à garder pour le passage suivant.
    started: {
      home: started,
      rooms: Object.fromEntries(
        Object.entries(rooms)
          .filter(([, r]) => r.started)
          .map(([id, r]) => [id, r.started]),
      ),
    },
    likely,
    cooling,
    cools,
    heaters: result,
    leaks,
    power: {
      max: config.max_power,
      limit,
      meter,
      other,
      water: tankPower,
      heaters: used,
      total: other + tankPower + used,
      left: Math.max(0, left - doubt),
      // Sans la réserve prise en attendant le compteur : seulement pour l'affichage.
      guess: Math.max(0, left),
      late: rest.late,
      delay,
      over: other + tankPower > limit,
    },
    virtual: next,
    balance: rest.balance,
    sun: input.sun
      ? { net: input.sun.net, room: (sunRoom && sun.runs[sunRoom.id] && sunRoom.room.id) || null }
      : null,
    sunState: sun,
  };
}
