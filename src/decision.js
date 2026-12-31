// Cœur de l'intégration : décide ce qu'il FAUDRAIT faire. Fonction pure, sans aucune commande.
import { MIN, HOUR, inRanges, minutesToEnd, dayClock, clock } from './temps.js';
import { MODES } from './reglages.js';
import { planTrip, tripPhase } from './absence.js';
import { nextArrival } from './presence.js';
import { itemsOf } from './maison.js';

const HYSTERESIS = 0.2;

export const powerOf = (item, learned) =>
  (item.pm !== 'man' && learned[item.id]) || Number(item.w) || 0;

/**
 * Puissance d'un contacteur et de tous ses chauffages. La mesure vaut pour l'ensemble, donc elle
 * n'est comptée qu'une fois. Les watts saisis, eux, sont ceux de chaque chauffage et s'ajoutent.
 */
export function circuitPower(items, learned) {
  const measured = items.filter((i) => i.pm !== 'man' && learned[i.id]).map((i) => learned[i.id]);
  if (measured.length) return Math.max(...measured);
  return items.reduce((sum, i) => sum + powerOf(i, {}), 0);
}

/** Mode de la maison, avec la raison en une phrase. */
export function chooseMode({ house, config, people, habits, trip, phase, temps, rates, now }) {
  const home = people.some((p) => p.in) || !people.length;
  if (phase.phase === 'away') return { mode: trip.frost ? 'Hors-gel' : 'Absence', why: phase.text };
  if (phase.phase === 'restart')
    return { mode: 'Confort', why: `${phase.text}, prévu ${dayClock(trip.back)}` };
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
  const threshold = house.probM === 'man' ? house.prob / 100 : 0.55;
  const arrival = nextArrival(house, habits, now, threshold);
  if (arrival) {
    const lead =
      house.adv === 'fix'
        ? house.advMin
        : Math.max(
            5,
            ...house.rooms
              .filter((r) => itemsOf(house, r, 'heater').length && temps[r.id]?.t != null)
              .map((r) =>
                Math.min(240, (Math.max(0, r.t[0] - temps[r.id].t) / (rates[r.id] ?? 1)) * 60),
              ),
          );
    const start = arrival.at - lead * MIN;
    // L'arrivée prévue est dépassée d'office si elle vaut « maintenant » : personne n'est venu.
    if (arrival.at > now && now >= start) {
      return {
        mode: 'Confort',
        why: `Arrivée probable vers ${clock(arrival.at)} : chauffage lancé ${Math.round(lead)} min avant`,
      };
    }
  }
  return { mode: 'Absence', why: 'Personne à la maison' };
}

/** Le chauffe-eau devrait-il chauffer ? */
export function decideWater({ config, home, emptyHours, trip, phase, water, now }) {
  const cheap = inRanges(config.ranges, now);
  const wait = 'Attend les prochaines heures creuses';
  if (config.wh_mode === 'off') return { on: false, why: 'Arrêt choisi à la main' };
  if (config.wh_mode === 'force') return { on: true, why: 'Marche forcée' };
  if (config.wh_mode === 'hc')
    return cheap ? { on: true, why: 'Heures creuses' } : { on: false, why: wait };
  if (config.wh_mode === 'auto') {
    if (!home) return { on: false, why: 'Personne à la maison' };
    return cheap
      ? { on: true, why: 'Heures creuses et quelqu’un est là' }
      : { on: false, why: wait };
  }
  if (phase.phase === 'away' || phase.phase === 'restart') {
    if (trip.water === null)
      return { on: false, why: 'Absence prévue : il chauffera dès le retour' };
    if (now < trip.water)
      return { on: false, why: `Absence prévue : prochaine chauffe ${dayClock(trip.water)}` };
    return cheap ? { on: true, why: 'Eau chaude prête pour le retour' } : { on: false, why: wait };
  }
  if (!home && emptyHours >= config.wh_empty_hours) {
    return { on: false, why: `Personne depuis ${Math.floor(emptyHours)} h : arrêt automatique` };
  }
  if (!cheap) return { on: false, why: wait };
  const session = water.hot && now - (water.hotAt ?? 0) < 4 * HOUR;
  if (session) return { on: true, why: 'Heures creuses, ballon déjà chaud' };
  return {
    on: true,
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
export function decide(input) {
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
    now,
  } = input;
  const home = people.some((p) => p.in) || !people.length;
  const trip = house.abs.on
    ? planTrip(house.abs, config.ranges, input.thermal, learned.water?.hours ?? 3)
    : null;
  const phase = tripPhase(
    house.abs,
    trip,
    now,
    people.some((p) => p.in),
  );
  const { mode, why } = chooseMode({ ...input, trip, phase, rates: learned.rates ?? {} });
  const water = decideWater({
    config,
    home,
    emptyHours: input.emptyHours ?? 0,
    trip,
    phase,
    water: learned.water ?? {},
    now,
  });
  const whPower =
    config.wh_power_mode === 'auto' && learned.power?.wh ? learned.power.wh : config.wh_power;
  // Ballon chaud : il reste alimenté mais ne consomme plus, sa puissance n'est pas réservée.
  const whNeeds =
    house.wh.dev && water.on && !(water.why.includes('déjà chaud') && !(whReading?.power > 50));

  // Reste de la maison = compteur - circuits pilotés mesurés.
  // Deux chauffages sur le même contacteur donnent la même mesure : elle ne compte qu'une fois.
  const circuits = new Map(
    [whReading, ...Object.values(readings)].filter(Boolean).map((r) => [r.measure ?? r, r]),
  );
  const piloted = [...circuits.values()].reduce((sum, r) => sum + Math.max(0, r.power ?? 0), 0);
  const other = meter === null ? 0 : Math.max(0, meter - piloted);
  const margin = meter === null ? Math.max(config.margin * 2, 500) : config.margin;
  // Appareil injoignable ou resté allumé sans mesure : sa puissance est considérée comme prise.
  const limit = config.max_power - margin;
  let left = limit - other - (whNeeds ? whPower : 0);

  const boost =
    config.off_peak_boost && home && phase.phase === 'none'
      ? minutesToEnd(config.ranges, now)
      : null;
  const circuitsToDecide = new Map();
  for (const room of house.rooms) {
    const temp = temps[room.id] ?? { t: null };
    let target = mode === 'Arrêt' ? null : room.t[MODES.indexOf(mode)];
    if (target !== null && mode === 'Confort' && boost !== null && boost <= 60) target += 1;
    let lowTrust = false;
    if (target !== null && temp.estimated && temp.confidence < 30 && target > room.t[4]) {
      target = room.t[4];
      lowTrust = true;
    }
    for (const item of itemsOf(house, room, 'heater')) {
      const gap = temp.t === null || target === null ? null : target - temp.t;
      const key = item.dev || item.id;
      const same = circuitsToDecide.get(key);
      if (!same)
        circuitsToDecide.set(key, { items: [item], rooms: [room], room, target, gap, lowTrust });
      else {
        same.items.push(item);
        if (!same.rooms.includes(room)) same.rooms.push(room);
        // Un contacteur partagé suit la pièce qui a le plus besoin de chaleur.
        if (gap !== null && (same.gap === null || gap > same.gap))
          Object.assign(same, { room, target, gap, lowTrust });
      }
    }
  }
  const heaters = [...circuitsToDecide.values()].map((c) => {
    const known = c.items.map((i) => virtual[i.id]).filter(Boolean);
    const before = known.sort((a, b) => b.since - a.since)[0] ?? { on: false, since: 0 };
    return {
      ...c,
      item: c.items[0],
      power: circuitPower(c.items, learned.power ?? {}),
      before,
      age: (now - before.since) / MIN,
      wants: c.gap !== null && c.gap > (before.on ? -HYSTERESIS : HYSTERESIS),
    };
  });

  const waiting = heaters.some((h) => h.wants && !h.before.on);
  const rank = (h) => {
    if (h.before.on && h.age < config.min_on && h.gap !== null) return 0; // durée minimale de marche
    if (h.before.on && h.age >= config.max_on && waiting) return 3; // laisse son tour
    return h.wants ? 1 : 4;
  };
  const steps = (h) => Math.round((h.gap ?? 0) * 2);
  heaters.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      steps(b) - steps(a) ||
      a.room.rk - b.room.rk ||
      a.before.since - b.before.since,
  );

  const next = {};
  const result = [];
  let used = 0;
  for (const h of heaters) {
    let on = false;
    let state;
    const reading = readings[h.item.id];
    const mustStay = h.before.on && h.age < config.min_on && h.gap !== null;
    const mustRest = !h.before.on && h.before.since > 0 && h.age < config.min_off;
    if (!h.item.dev) state = 'Aucun contacteur choisi';
    else if (mode === 'Arrêt') state = 'Arrêt demandé';
    else if (h.gap === null) state = 'Température inconnue';
    else if (!h.wants && !mustStay) state = 'Assez chaud';
    else if (mustRest) state = `Repos encore ${Math.ceil(config.min_off - h.age)} min`;
    else if (h.power <= left) {
      on = true;
      left -= h.power;
      used += h.power;
      state = 'Devrait chauffer';
    } else
      state = h.before.on
        ? 'À couper : puissance dépassée'
        : 'Attend son tour : pas assez de puissance';
    const after = on === h.before.on ? h.before : { on, since: now };
    for (const item of h.items) next[item.id] = after;
    result.push({
      id: h.item.id,
      ids: h.items.map((i) => i.id),
      room: h.room.id,
      rooms: h.rooms.map((r) => r.id),
      on,
      state: h.lowTrust
        ? `${state} (température trop incertaine : protection contre le gel)`
        : state,
      power: h.power,
      target: h.target,
      real: reading?.on ?? null,
      realPower: reading?.power ?? null,
    });
  }

  return {
    at: now,
    mode,
    why,
    home,
    trip,
    phase,
    water: {
      ...water,
      power: whPower,
      real: whReading?.on ?? null,
      realPower: whReading?.power ?? null,
    },
    heaters: result,
    power: {
      max: config.max_power,
      limit,
      meter,
      other,
      water: whNeeds ? whPower : 0,
      heaters: used,
      total: other + (whNeeds ? whPower : 0) + used,
      left: Math.max(0, left),
      over: other + (whNeeds ? whPower : 0) > limit,
    },
    virtual: next,
  };
}
