import { planTrip } from '../src/absence.js';
import { learnCooling, learnOffsets, offsetOf, rateOf, replayRate } from '../src/apprentissage.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { forGood, holdOver, newHold } from '../src/consigne.js';
import { decide, stopOf } from '../src/decision.js';
import { roomState } from '../src/widgets.js';
import {
  closestType,
  estimates,
  guessTypes,
  hoursOf,
  learnWords,
  typesOf,
  unknownRooms,
} from '../src/usages.js';
import { HOUR, MIN, parseRanges } from '../src/temps.js';
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';

const on = (d) =>
  d.heaters
    .filter((h) => h.on)
    .map((h) => h.id)
    .sort();
const absent = [{ id: 'a', in: false }];
const HC = at('2026-12-30T14:00');

test('la puissance totale ne dépasse jamais la limite', () => {
  for (const max of [1000, 2000, 3000, 4000, 6000]) {
    for (const meter of [0, 500, 1500, 5000]) {
      const d = decide(entree({ config: config({ max_power: max }), meter, now: HC }));
      if (!d.power.over)
        assert.ok(d.power.total <= max - 200, `${max}/${meter} : ${d.power.total}`);
      else assert.deepEqual(on(d), []);
    }
  }
});

test('le chauffe-eau est servi avant les pièces', () => {
  // 6000 - 200 - 2300 = 3500 W : chambre 1500 et salon 1400 passent, cuisine 900 attend.
  const temps = { salon: { t: 17 }, cuisine: { t: 18 }, chambre: { t: 16 } };
  const d = decide(entree({ now: HC, temps }));
  assert.equal(d.power.water, 2300);
  assert.equal(d.power.heaters, 2900);
  assert.equal(on(d).length, 2);
  assert.match(d.heaters.find((h) => !h.on).state, /pas assez de puissance/);
});

test('la pièce la plus loin de sa consigne passe d’abord', () => {
  const temps = { salon: { t: 18.5 }, cuisine: { t: 15 }, chambre: { t: 18.5 } };
  const d = decide(entree({ temps, config: config({ max_power: 1200 }) }));
  assert.deepEqual(on(d), ['h2']);
});

test('un chauffage garde sa durée minimale de marche, sauf dépassement', () => {
  const now = at('2026-12-30T10:00');
  const virtual = { h2: { on: true, since: now - 2 * MIN } };
  const temps = { salon: { t: 12 }, cuisine: { t: 20 }, chambre: { t: 12 } };
  const garde = decide(entree({ virtual, temps, now, config: config({ max_power: 1700 }) }));
  assert.deepEqual(on(garde), ['h2']);
  const coupe = decide(
    entree({ virtual, temps, now, meter: 1200, config: config({ max_power: 1700 }) }),
  );
  assert.deepEqual(on(coupe), []);
});

test('un chauffage respecte son repos minimal', () => {
  const now = at('2026-12-30T10:00');
  const d = decide(entree({ now, virtual: { h1: { on: false, since: now - 2 * MIN } } }));
  assert.match(d.heaters.find((h) => h.id === 'h1').state, /Repos encore 3 min/);
});

test('le tour passe à une autre pièce après la durée maximale', () => {
  const now = at('2026-12-30T10:00');
  const virtual = { h1: { on: true, since: now - 31 * MIN } };
  const d = decide(entree({ now, virtual, config: config({ max_power: 1700 }) }));
  assert.ok(!on(d).includes('h1'));
  assert.equal(on(d).length, 1);
  // Seul à demander : il continue.
  const temps = { salon: { t: 17 }, cuisine: { t: 21 }, chambre: { t: 21 } };
  assert.deepEqual(on(decide(entree({ now, virtual, temps }))), ['h1']);
});

test('aucune température : 15 min de chauffe par heure ; une estimation douteuse protège du gel', () => {
  const temps = {
    salon: { t: null },
    cuisine: { t: 15, estimated: true, confidence: 20 },
    chambre: { t: 25 },
  };
  const now = at('2026-12-30T10:00');
  const run = (before, more = {}) =>
    decide(entree({ temps, now, virtual: before ? { h1: before } : {}, ...more }));
  const since = (minutes) => now - minutes * MIN;
  const first = run(null);
  assert.deepEqual(on(first), ['h1']);
  assert.equal(first.heaters.find((h) => h.id === 'h2').target, 7);
  assert.match(first.heaters.find((h) => h.id === 'h1').state, /15 min par heure/);
  assert.deepEqual(on(run({ on: true, since: since(14) })), ['h1']);
  assert.deepEqual(on(run({ on: true, since: since(15) })), []);
  assert.deepEqual(on(run({ on: false, since: since(44) })), []);
  assert.deepEqual(on(run({ on: false, since: since(45) })), ['h1']);
  // L'été et la puissance maximale passent avant.
  assert.deepEqual(on(run(null, { config: config({ summer: true }) })), []);
  assert.deepEqual(on(run(null, { meter: 5900 })), []);
});

test('compteur muet : marge agrandie', () => {
  assert.equal(decide(entree({ meter: null })).power.limit, 5500);
});

test('modes : présence, nuit, absence et manuel', () => {
  assert.equal(decide(entree()).mode, 'Confort');
  assert.equal(decide(entree({ now: at('2026-12-30T23:00') })).mode, 'Nuit');
  assert.equal(decide(entree({ people: absent })).mode, 'Absence');
  const manuel = { house: maison({ manual: 'Éco' }), config: config({ auto: false }) };
  assert.equal(decide(entree(manuel)).mode, 'Éco');
  const arret = { house: maison({ manual: 'Arrêt' }), config: config({ auto: false }) };
  assert.deepEqual(on(decide(entree(arret))), []);
});

test('été : aucun chauffage, quoi qu’il arrive, mais le chauffe-eau continue', () => {
  const froid = { salon: { t: 3 }, cuisine: { t: 3 }, chambre: { t: 3 } };
  const now = at('2026-12-30T10:00');
  const allume = { on: true, since: now - 60e3 };
  const base = {
    now,
    temps: froid,
    config: config({ summer: true, wh_mode: 'force' }),
    virtual: { h1: allume, h2: allume, h3: allume },
    holds: { salon: { t: 25, until: now + 36e5 } },
  };
  const parti = { on: true, d1: '2026-12-29', h1: '10:00', d2: '2027-01-05', h2: '18:00' };
  const cas = [
    {},
    { people: absent },
    { house: maison({ abs: { ...parti, how: 'frost' } }) },
    { house: maison({ abs: { ...parti, d2: '2026-12-30', h2: '10:30' } }) },
    {
      house: maison({ manual: 'Confort' }),
      config: config({ summer: true, auto: false, wh_mode: 'force' }),
    },
    { house: maison({ rooms: maison().rooms.map((r) => ({ ...r, fix: 'Confort' })) }) },
    { house: maison({ rooms: maison().rooms.map((r) => ({ ...r, types: ['living'] })) }) },
  ];
  for (const [i, over] of cas.entries()) {
    const d = decide(entree({ ...base, ...over }));
    assert.deepEqual(on(d), [], `cas ${i}`);
    assert.equal(d.mode, 'Arrêt');
    assert.ok(
      d.heaters.every((h) => h.target === null && h.state === 'Doit rester coupé : c’est l’été'),
    );
    assert.ok(Object.values(d.rooms).every((r) => r.hold === null));
    assert.equal(d.water.on, true);
  }
  // Sans l'été, les mêmes entrées font bien chauffer : l'essai ci-dessus prouve quelque chose.
  assert.ok(on(decide(entree({ ...base, config: config() }))).length > 0);
});

test('anticipation : horaires fixes et avance de 5 minutes', () => {
  const house = maison({
    habit: 'fix',
    adv: 'fix',
    advMin: 5,
    people: [{ id: 'e', how: 'hours', a: '17:00', b: '08:00' }],
  });
  const people = [{ id: 'e', in: false }];
  assert.equal(decide(entree({ house, people, now: at('2026-12-30T16:50') })).mode, 'Absence');
  const d = decide(entree({ house, people, now: at('2026-12-30T16:56') }));
  assert.equal(d.mode, 'Confort');
  assert.match(d.why, /17h00/);
});

test('anticipation auto : l’avance suit la vitesse de chauffe', () => {
  const house = maison({
    habit: 'fix',
    adv: 'auto',
    people: [{ id: 'e', how: 'hours', a: '17:00', b: '08:00' }],
  });
  const people = [{ id: 'e', in: false }];
  const learned = { rates: { salon: 2, cuisine: 2, chambre: 2 } }; // 2 °C à gagner = 1 h
  assert.equal(
    decide(entree({ house, people, learned, now: at('2026-12-30T15:50') })).mode,
    'Absence',
  );
  assert.equal(
    decide(entree({ house, people, learned, now: at('2026-12-30T16:05') })).mode,
    'Confort',
  );
});

test('retour habituel en Éco : lancé plus tard, même en heures creuses, et Éco partout', () => {
  const house = maison({
    people: [{ id: 'e', name: 'Enfant', how: 'hours', a: '17:00', b: '07:00' }],
  });
  const given = {
    house,
    people: [{ id: 'e', in: false }],
    learned: { rates: { salon: 2, cuisine: 2, chambre: 2 } },
  };
  const plan = (time, back_mode) =>
    decide(
      entree({
        ...given,
        now: at(`2026-12-30T${time}`),
        temps: { salon: { t: 16 } },
        config: config({ off_peak_boost: false, back_mode }),
      }),
    );
  const [comfort, eco] = ['comfort', 'eco'].map((mode) => plan('12:00', mode).ahead);
  assert.ok(eco.start > comfort.start);
  const running = plan('16:55', 'eco'); // heures creuses jusqu'à 17h
  assert.equal(running.mode, 'Éco');
  assert.ok(Object.values(running.rooms).every((r) => r.mode !== 'Confort'));
});

const abs = { on: true, d1: '2026-12-31', h1: '10:00', d2: '2027-01-02', h2: '15:00', how: 'auto' };

test('absence prévue : attend que tout le monde soit parti', () => {
  const house = maison({ abs });
  const now = at('2026-12-31T12:00');
  assert.equal(decide(entree({ house, now })).mode, 'Confort');
  const parti = decide(entree({ house, now, people: absent }));
  assert.equal(parti.mode, 'Hors-gel');
  assert.equal(parti.water.on, false);
  assert.match(parti.trip.why, /^Hors-gel utile/);
});

test('chauffe-eau : rien juste avant un départ d’un jour ou plus', () => {
  const water = (h1, time, more = {}) =>
    decide(
      entree({ house: maison({ abs: { ...abs, h1, ...more } }), now: at(`2026-12-31T${time}`) }),
    ).water;
  const soon = water('16:00', '14:10');
  assert.equal(soon.on, false);
  assert.match(soon.why, /^Départ .*16h00/);
  // Départ après la plage, ou absence courte : l'eau peut servir.
  assert.equal(water('18:00', '14:10').on, true);
  assert.equal(water('16:00', '14:10', { d2: '2026-12-31', h2: '23:00' }).on, true);
});

test('chauffe-eau : une seule chauffe quand une autre est prévue avant le retour', () => {
  const ranges = '01:30-06:30, 13:30-15:30';
  const now = at('2026-12-31T14:37');
  const night = at('2026-12-31T05:00');
  const short = { ...abs, h1: '16:00', d2: '2027-01-01', h2: '12:00' }; // 20 h d'absence
  const water = (memory, more = {}, over = {}) =>
    decide(
      entree({
        house: maison({ abs: { ...short, ...more } }),
        config: config({ off_peak: ranges, wh_time: 'free' }),
        learned: { water: memory },
        now,
        ...over,
      }),
    ).water;
  const skipped = water({ heatAt: night });
  assert.equal(skipped.on, false);
  assert.match(skipped.why, /Départ .*16h00.*chauffera pendant l’absence/);
  // Tout le monde est parti en avance : pareil.
  assert.equal(water({ heatAt: night }, {}, { people: absent, emptyHours: 1 }).on, false);
  // Ballon froid ou inconnu : il chauffe, et ne s'arrête pas dès la première minute.
  assert.equal(water({}).on, true);
  assert.equal(water({ heatAt: now - MIN, heatBefore: now - 72 * HOUR }).on, true);
  // Retour avant la nuit, ou départ bien plus tard : l'eau chauffe maintenant.
  assert.equal(water({ heatAt: night }, { d2: '2026-12-31', h2: '23:00' }).on, true);
  assert.equal(water({ heatAt: night }, { h1: '20:00' }).on, true);
  // Pendant l'absence, la chauffe de la nuit a bien lieu.
  const later = { people: absent, emptyHours: 10, now: at('2027-01-01T06:00') };
  assert.equal(water({ heatAt: night }, {}, later).on, true);
});

test('absence prévue : relance avant le retour, puis fin', () => {
  const house = maison({ abs });
  const back = at('2027-01-02T15:00');
  const cold = { salon: { t: 9 }, cuisine: { t: 9 }, chambre: { t: 9 } };
  let tripLock = null;
  const pass = (now, temps) => {
    const d = decide(entree({ house, people: absent, now, tripLock, ...(temps && { temps }) }));
    tripLock = d.tripLock;
    return d;
  };
  const first = pass(at('2026-12-31T10:05'));
  assert.equal(first.mode, 'Hors-gel');
  const { trip } = pass(at('2027-01-01T20:00'), cold);
  assert.ok(trip.start < back - 2 * 60 * MIN && trip.start > at('2027-01-01T20:00'));
  assert.equal(pass(trip.start - 10 * MIN, cold).mode, 'Hors-gel');
  assert.equal(pass(back - 2 * 60 * MIN, cold).mode, 'Confort'); // plus une minute à perdre
  // La pièce a tiédi : la relance commencée ne s'arrête plus.
  assert.equal(pass(back - 60 * MIN).mode, 'Confort');
  assert.equal(pass(back + 4 * 60 * MIN).mode, 'Absence');
  // 3 h pour un ballon vide : une partie dès 14h, et le reste avant 6h.
  assert.equal(new Date(trip.water).getHours(), 4);
  tripLock = null;
  assert.equal(pass(trip.water, cold).water.on, true);
});

test('absence prévue : consignes, vitesse et prix changent la relance', () => {
  const ranges = parseRanges('01:30-06:30, 14:22-16:30');
  const dates = { ...abs, h1: '16:00', h2: '12:00' };
  const plan = (room = {}, how = 'auto', outside = 5) =>
    planTrip({ ...dates, how }, ranges, {
      home: {
        rooms: [
          { t: 18.5, comfort: 19, away: 17, frost: 15, power: 1.5, rate: null, tau: null, ...room },
        ],
        outside,
        limit: 5,
      },
      now: at('2026-12-31T13:00'),
    });
  const back = at('2027-01-02T12:00');
  // Jamais la veille à 14 h 35 : le maintien au chaud coûterait plus que les heures creuses gagnées.
  assert.ok(plan().start > at('2027-01-02T00:00'));
  assert.ok(plan({ rate: 0.4 }).start < plan().start);
  assert.ok(plan({ frost: 7 }).saved > plan().saved);
  assert.equal(plan({ tau: 150 }).frost, false); // la maison garde sa chaleur : rien à gagner
  assert.ok(plan({ rate: 0.4 }, 'frost').start < plan({ rate: 3 }, 'frost').start);
  assert.ok(plan({}, 'abs').start < back);
  assert.match(
    plan({ rate: 0.8 }).basis,
    /5 °C dehors et la vitesse de chauffe connue dans 1 pièce/,
  );
});

test('vitesse de chauffe : automatique, ou choisie à la main', () => {
  const house = maison();
  const ahead = (learned) =>
    decide(entree({ house, learned })).ahead.rooms.find((r) => r.id === 'salon').rate;
  assert.equal(ahead({}), 1);
  assert.equal(ahead({ rates: { salon: 0.6 } }), 0.6);
  Object.assign(
    house.rooms.find((r) => r.id === 'salon'),
    { rm: 'man', rv: 2 },
  );
  assert.equal(ahead({ rates: { salon: 0.6 } }), 2);
});

/** Une pièce qui perd `speed` °C par heure, 5 °C dehors. `spans` : [minutes, au repos, température connue]. */
const cool = (spans, { speed = 0.25, t = 19, runs = {}, memory = {}, from = 1e6 } = {}) => {
  let minute = from;
  for (const [minutes, resting, known = true] of spans)
    for (const end = minute + minutes; minute < end; minute += 5) {
      // Juste après l'arrêt, l'air se refroidit vite : cela ne doit pas compter.
      t += resting ? -speed / 12 : 0;
      learnCooling(
        memory,
        runs,
        'a',
        { resting, temperature: known ? t : null, outside: 5 },
        minute * MIN,
      );
    }
  return { memory, runs, minute, t };
};

test('refroidissement : plusieurs arrêts courts s’additionnent', () => {
  const stop = [70, true];
  const heat = [20, false];
  assert.equal(cool([stop, heat, stop, heat]).memory.a, undefined);
  const { memory } = cool([stop, heat, stop, heat, stop, heat, stop, heat]);
  assert.ok(Math.abs(memory.a - 54) < 4, `${memory.a} h`); // 13,5 °C d'écart, 0,25 °C par heure
  // Un arrêt de moins d'une heure ne dit rien.
  assert.equal(
    cool(
      Array(20)
        .fill([[50, true], heat])
        .flat(),
    ).memory.a,
    undefined,
  );
});

test('refroidissement : une pièce qui se réchauffe seule n’apprend rien', () => {
  assert.equal(cool([[20 * 60, true]], { speed: -0.1 }).memory.a, undefined);
});

test('refroidissement : mesure manquante, redémarrage court ou long, ancien format', () => {
  // Cinq minutes sans température : l'arrêt continue.
  const gap = [
    [90, true],
    [5, true, false],
    [70, true],
  ];
  assert.ok(cool(gap).memory.a);
  const before = cool([[100, true]]);
  const again = (pause) =>
    cool([[70, true]], {
      runs: structuredClone(before.runs),
      from: before.minute + pause,
      t: before.t,
    }).memory.a;
  assert.ok(again(20));
  // Deux heures d'arrêt : ce qui s'est passé n'est pas connu, l'arrêt d'avant ne compte plus.
  assert.equal(again(120), undefined);
  const old = { a: { at: 0, t: 19, wait: false, seen: 0 } };
  assert.ok(cool([[3 * 60, true]], { runs: old }).memory.a);
});

test('absence prévue : choix manuel et dates impossibles', () => {
  const jamais = decide(
    entree({
      house: maison({ abs: { ...abs, how: 'abs' } }),
      people: absent,
      now: at('2026-12-31T12:00'),
    }),
  );
  assert.equal(jamais.mode, 'Absence');
  const faux = decide(
    entree({
      house: maison({ abs: { ...abs, d2: '2026-12-30' } }),
      people: absent,
      now: at('2026-12-31T12:00'),
    }),
  );
  assert.equal(faux.trip, null);
  assert.equal(faux.mode, 'Absence');
});

test('chauffe-eau : les cinq modes', () => {
  const water = (over, extra = {}) =>
    decide(entree({ config: config(over), now: HC, ...extra })).water.on;
  assert.equal(water({}), true);
  assert.equal(water({}, { now: at('2026-12-30T10:00') }), false);
  assert.equal(water({}, { people: absent, emptyHours: 5 }), true);
  assert.equal(water({}, { people: absent, emptyHours: 24 }), false);
  assert.equal(water({ wh_empty_hours: 48 }, { people: absent, emptyHours: 24 }), true);
  assert.equal(water({ wh_mode: 'auto' }, { people: absent }), false);
  assert.equal(water({ wh_mode: 'hc' }, { people: absent, emptyHours: 99 }), true);
  assert.equal(water({ wh_mode: 'off' }), false);
  assert.equal(water({ wh_mode: 'force' }, { now: at('2026-12-30T10:00') }), true);
});

test('un ballon déjà chaud ne bloque plus les pièces', () => {
  const learned = { water: { hot: true, hotAt: HC - 10 * MIN } };
  const d = decide(entree({ now: HC, learned, whReading: { on: true, power: 0 } }));
  assert.equal(d.power.water, 0);
  assert.equal(on(d).length, 3);
});

test('puissance mesurée automatiquement ou choisie à la main', () => {
  const house = maison();
  house.items.find((i) => i.id === 'h1').pm = 'auto';
  const d = decide(entree({ house, learned: { power: { h1: 1234, h2: 5 } } }));
  assert.equal(d.heaters.find((h) => h.id === 'h1').power, 1234);
  assert.equal(d.heaters.find((h) => h.id === 'h2').power, 900);
});

test('deux chauffages sur un contacteur : une seule décision, une seule mesure', () => {
  const house = maison();
  const [h1, h2, h3] = house.items.filter((i) => i.k === 'heater');
  Object.assign(h2, { dev: h1.dev, x: 4, pm: 'auto' });
  Object.assign(h1, { pm: 'auto' });
  const reading = { known: true, on: true, power: 1400, measure: 'p' };
  const input = {
    house,
    meter: 2000,
    readings: { [h1.id]: reading, [h2.id]: { ...reading } },
    learned: { power: { [h1.id]: 1400, [h2.id]: 1400 } },
  };
  const d = decide(entree(input));
  assert.equal(d.heaters.length, 2);
  const shared = d.heaters.find((h) => h.ids.includes(h2.id));
  assert.deepEqual(shared.ids, [h1.id, h2.id]);
  assert.equal(shared.power, 1400);
  assert.equal(d.power.other, 600);
  assert.equal(d.power.heaters, 1400 + h3.w);
  assert.equal(d.virtual[h1.id], d.virtual[h2.id]);

  // Avant la première mesure, les watts saisis de chaque chauffage s'ajoutent.
  const first = decide(entree({ ...input, learned: {} }));
  assert.equal(first.heaters.find((h) => h.ids.includes(h2.id)).power, h1.w + h2.w);
});

test('un contacteur partagé entre deux pièces suit la plus froide', () => {
  const house = maison();
  const [h1, h2] = house.items.filter((i) => i.k === 'heater');
  h2.dev = h1.dev;
  const d = decide(
    entree({ house, temps: { salon: { t: 25 }, cuisine: { t: 15 }, chambre: { t: 25 } } }),
  );
  const shared = d.heaters.find((h) => h.id === h1.id);
  assert.equal(shared.on, true);
  assert.equal(shared.room, 'cuisine');
  assert.deepEqual(shared.rooms, ['salon', 'cuisine']);
});

test('compteur en retard : aucun nouveau chauffage ne part, aucun n’est coupé', () => {
  const now = at('2026-12-30T10:00');
  const old = now - 60 * MIN;
  const heater = (on, power, changedAt) => ({ on, power, powerAt: now, changedAt });
  const base = {
    now,
    config: config({ off_peak_boost: false, max_power: 3700 }),
    temps: { salon: { t: 17 }, cuisine: { t: 18 }, chambre: { t: 20 } },
    virtual: { h1: { on: true, since: old + 45 * MIN } },
  };
  // Le salon vient de s'éteindre en vrai, le compteur le compte encore : 2400 = 1000 + 1400.
  const late = decide(
    entree({
      ...base,
      meter: 2400,
      meterAt: now - 3 * MIN,
      readings: { h1: heater(false, 0, now - MIN), h2: heater(false, 0, old) },
      balance: { rest: 1000, at: now - MIN, past: [] },
    }),
  );
  assert.deepEqual(on(late), ['h1']);
  assert.equal(late.heaters.find((h) => h.id === 'h2').state, 'Attend la mesure du compteur');
  assert.equal(late.power.over, false);
  // Dix minutes plus tard, tout concorde : la cuisine part.
  const fresh = decide(
    entree({
      ...base,
      meter: 1000,
      meterAt: now,
      readings: { h1: heater(false, 0, old), h2: heater(false, 0, old) },
    }),
  );
  assert.deepEqual(on(fresh).sort(), ['h1', 'h2']);
});

test('le ballon garde sa puissance réservée tant que sa mesure n’est pas arrivée', () => {
  const learned = { water: { hot: true, hotAt: HC - 10 * MIN } };
  const reading = (changedAt) => ({ on: true, power: 0, powerAt: HC, changedAt });
  const water = (r) => decide(entree({ now: HC, learned, whReading: r })).power.water;
  assert.equal(water(reading(HC - MIN)), 2300);
  assert.equal(water(reading(HC - 20 * MIN)), 0);
  assert.equal(water({ on: false, power: 0, powerAt: HC, changedAt: 0 }), 2300);
});

test('fenêtre ouverte : pause tout de suite, hors-gel gardé', () => {
  const now = at('2026-12-30T10:00');
  const input = {
    now,
    windows: { salon: { open: true } },
    virtual: { h1: { on: true, since: now - 2 * MIN } },
  };
  const d = decide(entree(input));
  assert.ok(!on(d).includes('h1'));
  assert.match(d.heaters.find((h) => h.id === 'h1').state, /Fenêtre ouverte/);
  assert.ok(on(d).includes('h2'));
  const temps = { salon: { t: 5 }, cuisine: { t: 20 }, chambre: { t: 20 } };
  assert.deepEqual(on(decide(entree({ ...input, temps }))), ['h1']);
});

test('mode par pièce : occupants, activité et horaires', () => {
  const people = [
    { id: 'a', name: 'Ana', in: true },
    { id: 'b', name: 'Bob', in: false },
  ];
  const use = (act, over = {}) => ({ act, who: [], how: 'auto', days: 'all', ...over });
  const run = (time, uses, over = {}) => {
    const house = normalizeHouse({ ...maison(), people });
    for (const [id, list] of Object.entries(uses)) house.rooms.find((r) => r.id === id).uses = list;
    return decide(entree({ house, people, now: at(time), ...over })).rooms;
  };
  const night = '2026-12-30T23:30';
  const uses = {
    salon: [use('live')],
    chambre: [use('sleep', { who: ['a'] })],
    cuisine: [use('sleep', { who: ['b'] })],
  };
  const r = run(night, uses);
  assert.equal(r.chambre.mode, 'Nuit');
  assert.match(r.chambre.why, /Dormir : Ana/);
  assert.equal(r.cuisine.mode, 'Absence');
  assert.match(r.cuisine.why, /Bob/);
  assert.equal(r.salon.mode, 'Éco');
  // Sans activité, la pièce suit la maison.
  assert.equal(run('2026-12-30T10:00', {}).salon.mode, 'Confort');
  // Horaires choisis, chauffés en avance, et jours de la semaine (le 30/12/2026 est un mercredi).
  const work = (days) => ({ salon: [use('work', { how: 'man', h: [['10:00', '12:00']], days })] });
  const temps = { salon: { t: 18 }, cuisine: { t: 18 }, chambre: { t: 18 } };
  assert.equal(run('2026-12-30T10:30', work('week')).salon.mode, 'Confort');
  assert.equal(run('2026-12-30T10:30', work('end')).salon.mode, 'Éco');
  assert.match(run('2026-12-30T09:10', work('all'), { temps }).salon.why, /vers 10h00/);
  for (const minute of ['09:11', '09:33', '09:56', '09:59'])
    assert.match(
      run(`2026-12-30T${minute}`, work('all'), { temps }).salon.why,
      /vers 10h00/,
      minute,
    );
  assert.equal(run('2026-12-30T08:30', work('all'), { temps }).salon.mode, 'Éco');
  // Un mode par plage : sans choix, celui de l'activité. Deux plages en même temps : le Confort passe devant.
  const mixed = (over = {}) => ({
    salon: [
      use('live', {
        how: 'man',
        h: [
          ['08:00', '12:00'],
          ['11:00', '15:00', 'Éco'],
          ['15:00', '18:00', 'Nuit'],
          ['18:00', '20:00', 'Confort'],
        ],
        ...over,
      }),
    ],
  });
  const warm = { temps: { salon: { t: 19 }, cuisine: { t: 18 }, chambre: { t: 18 } } };
  const modeAt = (time) => run(`2026-12-30T${time}`, mixed(), warm).salon.mode;
  assert.deepEqual(['09:00', '11:30', '13:00', '16:00', '19:00'].map(modeAt), [
    'Confort',
    'Confort',
    'Éco',
    'Nuit',
    'Confort',
  ]);
  // La plage Confort du soir est chauffée en avance, pendant la plage Nuit.
  const ahead = run('2026-12-30T17:10', mixed(), { temps }).salon;
  assert.equal(ahead.mode, 'Confort');
  assert.match(ahead.why, /vers 18h00/);
  // Une température tapée passe avant celle du mode.
  assert.equal(run('2026-12-30T13:00', mixed({ t: 20 }), warm).salon.t, 20);
  const kept = normalizeHouse({
    ...maison(),
    rooms: [{ ...maison().rooms[0], ...{ uses: mixed().salon } }],
  });
  assert.deepEqual(kept.rooms[0].uses[0].h[1], ['11:00', '15:00', 'Éco']);
  assert.deepEqual(kept.rooms[0].uses[0].h[0], ['08:00', '12:00']);
  // Une nuit de semaine commencée le vendredi continue le samedi matin.
  const sleep = { chambre: [use('sleep', { how: 'man', h: [['22:00', '07:00']], days: 'week' })] };
  assert.equal(run('2027-01-02T03:00', sleep).chambre.mode, 'Nuit');
  assert.equal(run('2027-01-03T03:00', sleep).chambre.mode, 'Éco');
  // Un mode choisi à la main passe avant tout.
  const manual = { config: config({ auto: false }) };
  assert.equal(run(night, uses, manual).salon.mode, 'Confort');
});

test('mode par pièce : la chambre est chauffée avant le retour habituel de son occupant', () => {
  const now = at('2026-12-30T16:30');
  const people = [{ id: 'b', name: 'Bob', how: 'hours', a: '17:00', b: '08:00', in: false }];
  const house = normalizeHouse({ ...maison(), people });
  house.rooms[0].uses = [{ act: 'live', who: ['b'], how: 'auto', days: 'all' }];
  const temps = { salon: { t: 18 }, cuisine: { t: 18 }, chambre: { t: 18 } };
  const mode = (time) => decide(entree({ house, people, temps, now: time })).rooms.salon.mode;
  assert.equal(mode(now), 'Confort');
  assert.equal(mode(now - HOUR), 'Absence');
  // L'heure est passée et personne n'est venu : on ne chauffe pas une pièce vide.
  assert.equal(mode(now + HOUR), 'Absence');
});

test('pièce estimée : priorité quand la puissance manque, sans changer les modes', () => {
  const people = [{ id: 'a', name: 'Ana', in: true }];
  const run = (time, over = {}) => {
    const house = normalizeHouse({ ...maison(), people });
    house.rooms.forEach((r, i) => (r.types = [['living'], ['kitchen'], ['office']][i]));
    return decide(entree({ house, people, now: at(time), ...over }));
  };
  const place = (time) => run(time).likely.a?.rooms;
  assert.deepEqual(place('2026-12-30T10:00'), ['chambre']); // travail en journée
  assert.deepEqual(place('2026-12-30T12:10'), ['cuisine']);
  assert.deepEqual(place('2026-12-30T21:00'), ['salon']);
  // 1700 W au plus : une seule pièce. L'occupée passe, sauf si une autre est bien plus froide.
  const tight = { config: config({ off_peak_boost: false, max_power: 1700 }) };
  const noon = (salon, cuisine) =>
    on(
      run('2026-12-30T12:10', {
        ...tight,
        temps: { salon: { t: salon }, cuisine: { t: cuisine }, chambre: { t: 20 } },
      }),
    );
  assert.deepEqual(noon(17, 18), ['h2']);
  assert.deepEqual(noon(15, 18), ['h1']);
  const modes = (time) => Object.values(run(time).rooms).map((r) => r.mode);
  assert.deepEqual(modes('2026-12-30T12:10'), ['Confort', 'Confort', 'Confort']);
});

test('une courte pause ne change pas le mode d’une pièce', () => {
  const people = [{ id: 'a', name: 'Ana', in: true }];
  const house = normalizeHouse({ ...maison(), people });
  const auto = (act) => [{ act, who: [], how: 'auto', days: 'all' }];
  house.rooms[1].uses = auto('cook');
  house.rooms[2].uses = auto('sleep');
  const temps = { salon: { t: 19 }, cuisine: { t: 19 }, chambre: { t: 19 } };
  const mode = (time) => decide(entree({ house, people, temps, now: at(time) })).rooms;
  assert.equal(mode('2026-12-30T10:00').cuisine.mode, 'Confort');
  assert.match(mode('2026-12-30T10:00').cuisine.why, /Courte pause/);
  assert.equal(mode('2026-12-30T10:00').chambre.mode, 'Éco');
});

test('type de pièce : choisi dans la liste, sinon deviné seulement s’il est évident', () => {
  assert.deepEqual(guessTypes('Salon Salla A Manger'), ['living', 'dining']);
  assert.deepEqual(guessTypes('SdB étage'), ['bath']);
  assert.deepEqual(guessTypes('Séjour'), ['living']);
  for (const name of ['Cuisne', 'Le QG de Léo', 'Chamonix', ''])
    assert.deepEqual(guessTypes(name), []);
  const room = (over) => normalizeHouse({ rooms: [{ name: 'Cuisine', ...over }] }).rooms[0];
  assert.equal(room({}).types, null);
  assert.deepEqual(typesOf(room({})), ['kitchen']);
  assert.deepEqual(typesOf(room({ types: ['bedroom', 'bidon'] })), ['bedroom']);
  assert.deepEqual(typesOf(room({ types: [] })), []);
});

test('nom inconnu : demandé, puis retenu pour les pièces suivantes', () => {
  const house = (names, words = {}) =>
    normalizeHouse({ rooms: names.map((n, i) => ({ id: `r${i}`, ...n })), words });
  const ask = (h) => unknownRooms(h).map((u) => [u.id, u.near]);
  const names = [{ name: 'Le QG de Léo' }, { name: 'Cuisne' }, { name: 'Salon' }, { name: '12' }];
  assert.deepEqual(ask(house(names)), [
    ['r0', null],
    ['r1', 'kitchen'],
  ]);
  const words = learnWords(house([{ ...names[0], types: ['office'] }]).rooms, {});
  assert.deepEqual(words, { qg: ['office'] });
  assert.deepEqual(guessTypes('QG de Zoé', words), ['office']);
  assert.deepEqual(guessTypes('Léo', words), []);
  assert.deepEqual(ask(house([{ name: 'QG 2' }], words)), []);
  // Un nom déjà clair ne change pas de sens, même si son type a été corrigé.
  assert.deepEqual(learnWords(house([{ name: 'Salon', types: ['office'] }]).rooms, {}), {});
  assert.equal(closestType('Chamonix'), null);
  assert.deepEqual(house([], { 'x"<': ['office'], ok: ['bidon'] }).words, { ok: [] });
});

test('sans rien remplir, les activités estimées règlent le mode de chaque pièce', () => {
  const people = [{ id: 'a', name: 'Ana', in: true }];
  const run = (time, types, over = {}) => {
    const house = normalizeHouse({ ...maison(), people });
    house.rooms.forEach((r, i) => (r.types = types[i]));
    const temps = { salon: { t: 19 }, cuisine: { t: 19 }, chambre: { t: 19 } };
    const { rooms } = decide(entree({ house, people, temps, now: at(time), ...over }));
    return Object.values(rooms).map((r) => r.mode);
  };
  const types = [['living'], ['kitchen'], ['bedroom']];
  assert.deepEqual(run('2026-12-30T10:00', types), ['Confort', 'Confort', 'Éco']);
  // Tout l'après-midi, la cuisine garde son mode entre les deux repas.
  assert.deepEqual(run('2026-12-30T16:00', types), ['Confort', 'Confort', 'Éco']);
  assert.deepEqual(run('2026-12-30T23:30', types), ['Éco', 'Éco', 'Nuit']);
  // Lieu de passage, type « Autre », type inconnu.
  assert.deepEqual(run('2026-12-30T10:00', [['hall'], ['other'], []]), [
    'Éco',
    'Confort',
    'Confort',
  ]);
  const gone = [{ id: 'a', name: 'Ana', in: false }];
  assert.deepEqual(run('2026-12-30T10:00', types, { people: gone }), [
    'Absence',
    'Absence',
    'Absence',
  ]);
  const manual = { config: config({ auto: false }) };
  assert.deepEqual(run('2026-12-30T10:00', types, manual), ['Confort', 'Confort', 'Confort']);
});

test('avance calculée : la même que celle qui décide', () => {
  const house = maison({ people: [{ id: 'a', how: 'hours', a: '18:00', b: '08:00' }] });
  const now = at('2026-12-30T10:00');
  const { ahead } = decide(
    entree({
      house,
      people: [{ id: 'a', in: false }],
      learned: { rates: { salon: 2 } },
      now,
    }),
  );
  assert.equal(ahead.threshold, 0.55);
  assert.equal(ahead.chance, 0);
  assert.equal(ahead.arrival.at, at('2026-12-30T18:00'));
  assert.deepEqual(
    ahead.rooms.map((r) => [r.id, r.minutes, r.learned]),
    [
      ['salon', 60, true],
      ['cuisine', 120, false],
      ['chambre', 120, false],
    ],
  );
  assert.equal(ahead.start, at('2026-12-30T16:00'));
});

test('température par horaire, et température choisie pour un temps', () => {
  const now = at('2026-12-30T10:00');
  const use = { act: 'live', who: [], how: 'man', h: [['08:00', '12:00']], days: 'all', t: 20.5 };
  const base = maison();
  const house = { ...base, rooms: base.rooms.map((r, i) => (i ? r : { ...r, uses: [use] })) };
  const run = (over = {}) => decide(entree({ house, now, ...over }));
  const target = (d) => d.heaters.find((h) => h.room === 'salon').target;
  const d = run();
  assert.equal(target(d), 20.5);
  const own = d.rooms.salon;

  const hours = { salon: newHold({ t: 22, hours: 2 }, own, now) };
  assert.equal(target(run({ holds: hours })), 22);
  assert.equal(target(run({ holds: hours, now: now + 2 * HOUR + MIN })), 17); // 12:01, pause courte ou Éco
  const change = { salon: newHold({ t: 21.4, hours: null }, own, now) };
  assert.equal(target(run({ holds: change })), 21.5);
  assert.equal(holdOver(change.salon, run({ now: at('2026-12-30T12:05') }).rooms.salon, now), true);
  // Tout le monde part : la pièce passe quand même en Absence.
  const gone = run({ holds: hours, people: [{ id: 'a', in: false }] });
  assert.equal(target(gone), 16);
  assert.equal(gone.rooms.salon.hold, null);
  // Fenêtre ouverte : le hors-gel reste prioritaire.
  assert.equal(target(run({ holds: hours, windows: { salon: { open: true } } })), 7);

  assert.equal(forGood(house, 'salon', own, 19.5).rooms[0].uses[0].t, 19.5);
  const plain = d.rooms.cuisine;
  assert.equal(forGood(house, 'cuisine', plain, 20).rooms[1].t[0], 20);
  assert.throws(() => newHold({ t: 40, hours: 2 }, own, now), /entre 5 et 25/);
  assert.throws(() => newHold({ t: 20, hours: 0 }, own, now), /durée/);
});

test('horaires choisis : plusieurs plages, estimation si rien n’est choisi, anciens réglages gardés', () => {
  const uses = (list) => maison({ rooms: [{ id: 'r', name: 'x', uses: list }] }).rooms[0].uses;
  const [many, old, auto, kept] = uses([
    {
      act: 'eat',
      how: 'man',
      h: [
        ['07:00', '08:00'],
        ['12:00', '13:00'],
        ['tard', '1'],
      ],
    },
    { act: 'eat', how: 'man', a: '18:00', b: '22:00' },
    { act: 'eat', how: 'auto', a: '18:00', b: '22:00' },
    { act: 'eat', how: 'auto', a: '11:00', b: '12:00' },
  ]);
  assert.deepEqual(many.h, [
    ['07:00', '08:00'],
    ['12:00', '13:00'],
  ]);
  assert.deepEqual([old.h, auto.h, kept.h], [[['18:00', '22:00']], [], [['11:00', '12:00']]]);
  assert.deepEqual(
    hoursOf(many, []).ranges.map((r) => r.from),
    [420, 720],
  );
  const night = [{ from: 1380, to: 420 }];
  const all = estimates(night);
  assert.deepEqual(all.sleep.h, [['23:00', '07:00']]);
  assert.equal(all.eat.h.length, 3);
  assert.equal(all.work.days, 'week');
  assert.deepEqual(hoursOf({ act: 'eat', how: 'man', h: [] }, night), hoursOf(auto, night));
});

test('mode fixe : ni les activités ni la nuit ne le changent, mais l’absence oui', () => {
  const base = maison();
  const run = (room, over = {}) => {
    const rooms = base.rooms.map((r, i) => (i ? r : { ...r, types: ['bath'], ...room }));
    const house = normalizeHouse({ ...base, rooms });
    return decide(entree({ house, ...over })).rooms.salon;
  };
  const eco = { fix: 'Éco' };
  for (const time of ['07:00', '14:00', '20:00', '23:30'])
    assert.equal(run(eco, { now: at(`2026-12-30T${time}`) }).mode, 'Éco', time);
  assert.equal(run({}, { now: at('2026-12-30T07:00') }).mode, 'Confort');
  assert.equal(run(eco, { people: absent }).mode, 'Absence');
  assert.equal(run({ fix: 'Hors-gel' }, { people: absent }).mode, 'Hors-gel');
  assert.equal(normalizeHouse({ rooms: [{ fix: 'Tropical' }] }).rooms[0].fix, '');
  // Une fenêtre ouverte garde la priorité.
  const rooms = base.rooms.map((r) => ({ ...r, fix: 'Confort' }));
  const open = decide(
    entree({ house: { ...base, rooms }, windows: { salon: { open: true } }, now: HC }),
  );
  assert.equal(open.heaters.find((h) => h.room === 'salon').target, 7);
  assert.equal(open.heaters.find((h) => h.room === 'cuisine').target, 19);
});

test('vitesse de chauffe : retrouvée dans l’historique, radiateur coupé non compté', () => {
  // Une vraie matinée : quelques minutes de chauffe avant 9 h, pleine puissance jusqu'à 10 h 50, arrêt,
  // puis reprise à 11 h 30. La pièce passe de 13,9 à 16,9 °C pendant la chauffe pleine.
  const day = [
    [6, 12.9],
    [7.75, 12.9],
    [9, 13.9],
    [10.83, 16.9],
    [11.5, 17],
    [12, 17.3],
  ];
  const at = (h) => {
    const i = Math.max(
      1,
      day.findIndex(([t]) => t >= h),
    );
    const [[a, x], [b, y]] = [day[i - 1], day[i]];
    return x + ((h - a) / (b - a)) * (y - x);
  };
  const [temps, powers] = [[], []];
  for (let m = 6 * 60; m <= 12 * 60; m += 5) {
    const hot = (m >= 460 && m < 540 && m % 40 < 10) || (m >= 540 && m < 650) || m >= 690;
    temps.push([m * MIN, Math.round(at(m / 60) * 10) / 10]);
    powers.push([m * MIN, hot ? 1450 : 0]);
  }
  const sum = { rise: 0, hours: 0 };
  replayRate(sum, temps, powers, 1450);
  assert.ok(rateOf(sum) > 1.3 && rateOf(sum) < 1.9, String(rateOf(sum)));
  const none = { rise: 0, hours: 0 };
  replayRate(none, temps, [], 1450);
  assert.equal(rateOf(none), null);
});

test('hystérésis réglable : seuils suivis, et à 0 °C pas d’allumages en rafale', () => {
  const now = at('2026-12-30T10:00');
  const chambre = (t, isOn, hysteresis) => {
    const virtual = { h3: { on: isOn, since: now - 20 * MIN } };
    const temps = { salon: { t: 25 }, cuisine: { t: 25 }, chambre: { t } };
    const d = decide(entree({ now, virtual, temps, config: config({ hysteresis }) }));
    return d.heaters.find((h) => h.id === 'h3');
  };
  const { target } = chambre(15, false, 0.2);
  for (const h of [0, 0.2, 1]) {
    assert.equal(chambre(target - h - 0.05, false, h).on, true);
    assert.equal(chambre(target - h + 0.05, false, h).on, false);
    assert.equal(chambre(target + h - 0.05, true, h).on, true);
    assert.equal(chambre(target + h + 0.05, true, h).on, false);
  }
  // Capteur qui oscille autour de la consigne, une décision toutes les 30 s pendant 4 h.
  let virtual = {};
  let last = null;
  const lengths = [];
  for (let i = 0; i < 480; i++) {
    const t = target + (i % 2 ? 0.1 : -0.1);
    const temps = { salon: { t: 25 }, cuisine: { t: 25 }, chambre: { t } };
    const time = now + i * 0.5 * MIN;
    const d = decide(entree({ now: time, virtual, temps, config: config({ hysteresis: 0 }) }));
    virtual = d.virtual;
    const { on: lit } = d.heaters.find((h) => h.id === 'h3');
    if (last && lit !== last.lit) lengths.push((time - last.time) / MIN);
    if (!last || lit !== last.lit) last = { lit, time };
  }
  assert.ok(lengths.length > 5);
  assert.ok(Math.min(...lengths) >= 5, `${Math.min(...lengths)} min`);
});

test('carte Maison : le texte dit à quelle température le chauffage changera', () => {
  const house = maison();
  const room = house.rooms.find((r) => r.id === 'chambre');
  const text = (t, real, hysteresis = 0.2, over = {}) => {
    const heater = { ids: ['h3'], room: 'chambre', rooms: ['chambre'], target: 17, on: real, real };
    const bounds = [17 - hysteresis, 17 + hysteresis];
    const heaters = [{ ...heater, bounds, state: 'Assez chaud', ...over }];
    const live = { temps: { chambre: { t } }, decision: { heaters }, faults: [], windows: {} };
    return roomState({ house, live, config: config({ hysteresis }) }, room).text;
  };
  assert.equal(text(17.1, true), 'chauffe jusqu’à 17,2°');
  assert.equal(text(17.3, true), 'chauffe, arrêt bientôt');
  assert.equal(text(17.1, false), 'éteint, repart à 16,8°');
  assert.equal(text(16.8, false), 'éteint, repart bientôt');
  assert.equal(text(17.1, true, 1), 'chauffe jusqu’à 18°');
  assert.equal(text(17.1, false, 0), 'éteint, repart à 17°');
  assert.equal(text(16, false, 0.2, { state: 'Repos encore 3 min' }), 'repart dans 3 min');
  // Contacteur partagé qui suit une autre pièce : pas de température trompeuse.
  assert.equal(text(17.1, true, 0.2, { room: 'salon' }), 'chauffe');
  assert.equal(text(17.1, true, 0.2, { unknown: true }), 'chauffe 15 min par heure');
});

test('avant un retour : Éco au choix, puis Confort quand quelqu’un rentre', () => {
  const house = maison({ abs: { ...abs, d1: '2026-12-31', h1: '10:00', h2: '15:00', how: 'abs' } });
  const back = at('2027-01-02T15:00');
  const cold = { salon: { t: 16 }, cuisine: { t: 16 }, chambre: { t: 16 } };
  const plan = (back_mode, now, people = absent) =>
    decide(entree({ house, people, now, temps: cold, config: config({ back_mode }) }));
  const early = at('2027-01-02T09:00');
  const [comfort, eco] = ['comfort', 'eco'].map((mode) => plan(mode, early).trip);
  assert.ok(eco.start > comfort.start, 'moins à chauffer : relance plus tard');
  assert.notEqual(eco.key, comfort.key); // changer le réglage en route recalcule l'heure
  const running = plan('eco', back - 10 * MIN);
  assert.equal(running.phase.phase, 'restart');
  assert.equal(running.mode, 'Éco');
  assert.ok(Object.values(running.rooms).every((r) => r.mode === 'Éco'));
  assert.equal(plan('comfort', back - 10 * MIN).mode, 'Confort');
  const home = plan('eco', back - 10 * MIN, [{ id: 'e', in: true }]);
  assert.equal(home.mode, 'Confort');
});

test('absence prévue : retour repoussé, l’heure de l’eau affichée n’est jamais passée', () => {
  const ranges = parseRanges('00:30-05:30, 13:30-16:30');
  const dates = { d1: '2026-11-18', h1: '00:00', d2: '2026-11-18', how: 'auto' };
  const plan = (h2, time) =>
    planTrip({ ...dates, h2 }, ranges, { now: at(`2026-11-18T${time}`) }, 1);
  assert.equal(plan('14:00', '10:00').water, at('2026-11-18T05:00'));
  assert.equal(plan('14:00', '10:00').waterAt, at('2026-11-18T13:30'));
  assert.equal(plan('14:00', '03:00').waterAt, at('2026-11-18T05:00'));
  assert.equal(plan('14:00', '05:10').waterAt, at('2026-11-18T05:00')); // en cours
  assert.equal(plan('12:00', '10:00').waterAt, null); // après le retour
  assert.match(plan('14:00', '10:00').why, /^Hors-gel inutile : il n’économiserait /);
});

test('chauffe-eau : la prochaine chauffe suit la date de retour, en mode automatique seulement', () => {
  const next = (d2, h2, mode = 'smart') => {
    const abs = { on: true, d1: '2026-11-17', h1: '16:00', d2, h2, how: 'abs' };
    const hours = { off_peak: '00:30-05:30, 13:30-16:30', wh_time: 'man', wh_max_hours: 3 };
    const { water } = decide(
      entree({
        house: maison({ abs }),
        people: absent,
        config: config({ ...hours, wh_mode: mode }),
        now: at('2026-11-18T00:55'),
      }),
    );
    if (mode === 'smart') assert.equal(water.on, false);
    return water.nextAt;
  };
  assert.equal(next('2026-11-18', '12:00'), at('2026-11-18T02:30'));
  assert.equal(next('2026-11-19', '15:00'), at('2026-11-19T04:00'));
  assert.equal(next('2026-11-18', '12:00', 'hc'), undefined);
});

test('absence : un temps appris plus court ne coupe pas une chauffe commencée', () => {
  const dates = {
    on: true,
    d1: '2026-11-18',
    h1: '00:00',
    d2: '2026-11-18',
    h2: '12:00',
    how: 'abs',
  };
  const water = (time, memory) =>
    decide(
      entree({
        house: maison({ abs: dates }),
        people: absent,
        config: config({ off_peak: '00:30-05:30, 13:30-16:30', wh_time: 'auto' }),
        learned: { water: memory },
        now: at(`2026-11-18T${time}`),
      }),
    ).water;
  // Dernière chauffe trop courte : elle part une heure plus tôt, soit 4 h avant la fin.
  const begun = water('02:00', { short: 1 });
  assert.equal(begun.on, true);
  // L'eau est chaude : 3 h suffisent, et la chauffe calculée ne partirait qu'à 2h30.
  assert.equal(water('02:20', { short: 0 }).on, false);
  assert.equal(water('02:20', { short: 0, run: begun.run }).on, true);
});

const two = (over = {}, more = {}, time = 'man') => ({
  house: maison({
    tanks: [{ id: 'wh2', name: 'Cumulus', dev: 'c-eau2', wh_time: time, wh_max_hours: 3 }],
    ...more,
  }),
  config: config({
    off_peak: '22:00-06:00',
    wh_mode: 'hc',
    wh_time: 'man',
    wh_power: 2200,
    ...over,
  }),
});
const waters = (time, given, more = {}) =>
  decide(entree({ now: at(`2026-12-30T${time}`), ...given, ...more })).waters;

test('deux chauffe-eau : l’un après l’autre si les chauffages manqueraient de puissance', () => {
  const low = two({ max_power: 6000 });
  const night = (time) => waters(time, low).map((w) => w.on);
  assert.deepEqual(night('23:30'), [false, false]);
  assert.deepEqual(night('00:30'), [false, true]); // de minuit à 3 h, puis l'autre de 3 h à 6 h
  assert.match(waters('23:30', low)[1].why, /de 00h00 à 03h00, avant le chauffe-eau suivant/);
  assert.match(waters('00:30', low)[0].why, /de 03h00 à 06h00, à la fin des heures creuses/);
  // Compteur de 13 kW : assez pour eux et pour tous les chauffages, allumés ou non.
  const high = two({ max_power: 13000 });
  assert.deepEqual(
    waters('00:30', high).map((w) => w.on),
    [false, false],
  );
  assert.deepEqual(
    waters('03:30', high).map((w) => w.on),
    [true, true],
  );
  // Premier en arrêt forcé : le second reprend la fin des heures creuses.
  const alone = two({ max_power: 6000 }, { stops: { 'c-eau': at('2026-12-29T12:00') } });
  assert.deepEqual(
    waters('00:30', alone).map((w) => w.on),
    [false, false],
  );
  assert.deepEqual(
    waters('03:30', alone).map((w) => w.on),
    [false, true],
  );
});

test('deux chauffe-eau : l’un après l’autre aussi avant un retour d’absence', () => {
  const next = (max_power) =>
    waters(
      '12:00',
      two({ off_peak: '01:00-06:00, 14:00-17:00', wh_mode: 'smart', max_power }, { abs }),
      {
        now: at('2027-01-01T12:00'),
        people: absent,
      },
    ).map((w) => w.nextAt);
  const four = at('2027-01-02T04:00');
  assert.deepEqual(next(6000), [four, at('2027-01-02T01:00')]);
  assert.deepEqual(next(13000), [four, four]);
});

test('chauffe-eau : arrêt prévu à la fin des heures creuses ou au temps du jour', () => {
  const config = normalizeConfig({ off_peak: '00:30-05:30', wh_mode: 'smart', wh_time: 'man' });
  const now = at('2027-01-01T03:30');
  const end = at('2027-01-01T05:30');
  const of = (water, more) => stopOf(water, { ...config, ...more }, now);
  assert.equal(of({ on: true }), end);
  assert.equal(of({ on: true, reserve: 4 }), end);
  assert.equal(of({ on: true, reserve: 1.02 }), at('2027-01-01T04:30'));
  assert.equal(of({ on: true, reserve: 1, full: true }), end);
  assert.equal(of({ on: true, reserve: 1 }, { wh_time: 'auto' }), end);
  assert.equal(of({ on: false }), null);
  assert.equal(of({ on: true }, { wh_mode: 'force' }), null);
});

test('écart entre deux pièces : la chauffe des deux compte, et chaque pièce dit le contraire de l’autre', () => {
  const memory = {};
  const pairs = [
    ['a', 'b'],
    ['b', 'a'],
  ];
  // Sans chauffer, a est 0,5 °C plus chaude que b. Une heure de chauffe ajoute 1 °C à a, 2 °C à b.
  for (let i = 0; i < 300; i += 1) {
    const heats = { a: i % 3 === 0 ? 1 : 0, b: i % 4 === 0 ? 1 : 0 };
    const measured = { a: 17.5 + heats.a, b: 17 + 2 * heats.b };
    learnOffsets(memory, pairs, measured, i * 10 * MIN, heats);
  }
  const [ab, ba] = pairs.map(([x, y]) => offsetOf(memory.v[`${x}>${y}`]));
  assert.ok(Math.abs(ab.offset - 0.5) < 0.05, ab.offset);
  assert.ok(Math.abs(ab.gain - 1) < 0.05 && Math.abs(ab.other - 2) < 0.05);
  assert.ok(Math.abs(ab.offset + ba.offset) < 1e-3);
  // Mesures d'avant, sans la chauffe de la voisine : elles servent encore.
  const { v, n, m, s } = memory.v['a>b'];
  assert.ok(Number.isFinite(offsetOf({ v, n, m, s }).offset));
});

test('chauffe lancée en avance : elle va au bout même si la pièce monte plus vite que prévu', () => {
  const people = [{ id: 'a', name: 'Ana', in: true }];
  const house = normalizeHouse({ ...maison(), people });
  house.rooms[0].uses = [
    { act: 'work', who: ['a'], how: 'man', h: [['12:00', '14:00']], days: 'all' },
  ];
  const play = (keep, leaves = Infinity) => {
    let [t, started, last] = [18, null, null];
    const modes = [];
    for (let m = 0; m < 300; m++) {
      const d = decide(
        entree({
          house,
          people: [{ ...people[0], in: m < leaves }],
          temps: { salon: { t }, cuisine: { t: 20 }, chambre: { t: 20 } },
          learned: { rates: { salon: 0.6 }, power: {} },
          started,
          now: at('2026-12-30T07:00') + m * MIN,
        }),
      );
      if (keep) started = d.started;
      const { mode } = d.rooms.salon;
      if (mode !== last) modes.push((last = mode));
      // La pièce monte trois fois plus vite que ce qui est appris.
      if (d.heaters.find((h) => h.room === 'salon').on) t += 1.8 / 60;
      else t = Math.max(18, t - 0.2 / 60);
    }
    return modes;
  };
  assert.deepEqual(play(true), ['Éco', 'Confort']);
  assert.ok(play(false).length > 4); // le défaut : allumages et arrêts répétés
  // Un départ arrête quand même la chauffe.
  assert.deepEqual(play(true, 240), ['Éco', 'Confort', 'Absence']);
});

test('relance avant un retour habituel : elle ne s’arrête pas quand les pièces montent vite', () => {
  const people = [{ id: 'b', name: 'Bob', how: 'hours', a: '17:00', b: '08:00', in: false }];
  const house = normalizeHouse({ ...maison(), people });
  const play = (keep) => {
    let [t, started, last] = [14, null, null];
    const modes = [];
    for (let m = 0; m < 300; m++) {
      const d = decide(
        entree({
          house,
          people,
          temps: { salon: { t }, cuisine: { t: 19 }, chambre: { t: 19 } },
          learned: { rates: { salon: 1, cuisine: 1, chambre: 1 }, power: {} },
          started,
          now: at('2026-12-30T12:00') + m * MIN,
        }),
      );
      if (keep) started = d.started;
      if (d.mode !== last) modes.push((last = d.mode));
      if (d.mode !== 'Absence') t += 3 / 60;
    }
    return modes;
  };
  assert.equal(play(true).length, 2);
  assert.ok(play(false).length > 2);
});
