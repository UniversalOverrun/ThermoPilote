import { costAt, money, pricesSigned } from '../src/argent.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, maison } from './aide.js';
import {
  hoursInside,
  inRanges,
  parseRanges,
  peakNow,
  startForHours,
  HOUR,
  MIN,
} from '../src/temps.js';
import {
  chillShare,
  estimate,
  heatShare,
  lessonOf,
  neighbours,
  roomOf,
  sharedFloor,
} from '../src/maison.js';
import {
  confirmPresence,
  habitsReady,
  learnPresence,
  nextArrival,
  readPeople,
} from '../src/presence.js';
import {
  circuitsUsed,
  countUse,
  emptyUse,
  priceUse,
  joinSpans,
  readPast,
  readSpans,
  useOf,
} from '../src/consommation.js';
import {
  GRAPHS,
  STATE_GRAPHS,
  drawGraph,
  drawState,
  drawStateGraph,
  houseRows,
  drawHouseGraph,
} from '../src/graphes.js';
import { LOOKS } from '../src/styles.js';
import { findFaults } from '../src/defauts.js';
import {
  learnOffsets,
  offsetOf,
  trustOf,
  learnPower,
  learnRate,
  learnWater,
  trackPauses,
} from '../src/apprentissage.js';
import {
  indexDevices,
  readHeater,
  readMeter,
  readTemperature,
  trackChanges,
} from '../src/lectures.js';
import { houseRest, learnDelay, meterDelay } from '../src/puissance.js';
import { dropLimit, readWindows } from '../src/fenetres.js';
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';
import { CONTRACTS } from '../src/tarif.js';

const now = at('2026-12-30T12:00');

test('heures creuses, y compris après minuit et avec une faute de frappe', () => {
  const r = parseRanges('22:00-06:00, 14h00-17h00, bidon, 25:00-26:00');
  assert.equal(r.length, 2);
  assert.ok(inRanges(r, at('2026-12-30T23:00')) && inRanges(r, at('2026-12-30T05:59')));
  assert.ok(!inRanges(r, at('2026-12-30T06:00')));
  assert.equal(hoursInside(r, at('2026-12-30T12:00'), at('2026-12-30T18:00')), 3);
  assert.equal(startForHours(r, at('2026-12-30T12:00'), 99, at('2026-12-30T11:00')), null);
});

test('estimation : voisine par la porte, écart appris, pas de voisine', () => {
  const house = maison();
  const cuisine = house.rooms[1];
  const e = estimate(house, cuisine, { measured: { salon: 20 }, heats: { cuisine: 1 } });
  assert.equal(e.from, 'Salon');
  assert.ok(Math.abs(e.t - 20.1) < 1e-9, String(e.t));
  const appris = estimate(house, cuisine, {
    measured: { salon: 20 },
    offsets: { 'cuisine>salon': { v: -1.5, n: 1e4 } },
    heats: { cuisine: 0.3 },
  });
  assert.equal(appris.t, 18.5);
  assert.ok(appris.confidence > e.confidence);
  // L'écart appris (-1,5 °C) remplace peu à peu celui de départ : plus de mesures, plus de poids.
  const after = [1, 72, 400, 1000].map((n) => {
    const offsets = { 'cuisine>salon': { v: -1.5, n } };
    return estimate(house, cuisine, { measured: { salon: 20 }, offsets, heats: { cuisine: 0.3 } })
      .t;
  });
  assert.ok(
    after.every((t, i) => !i || t < after[i - 1]),
    after.join(' '),
  );
  assert.ok(after[0] > 19 && after[3] === 18.5, after.join(' '));
  assert.equal(estimate(house, cuisine, { measured: {} }), null);
});

test('présence : le délai évite les fausses absences', () => {
  const memory = {};
  const step = (value, t) =>
    confirmPresence([{ id: 'a', how: 'device', in: value }], memory, t, 10)[0].in;
  assert.equal(step(true, now), true);
  assert.equal(step(false, now + MIN), true);
  assert.equal(step(null, now + 5 * MIN), true);
  assert.equal(step(false, now + 12 * MIN), false);
  assert.equal(step(true, now + 13 * MIN), true);
});

test('présence : utilisateur Gladys, appareil et horaires', () => {
  const people = [
    { id: 'a', how: 'user', ref: 'papa' },
    { id: 'b', how: 'device', ref: 'tel' },
    { id: 'c', how: 'hours', a: '17:00', b: '08:00' },
  ];
  const index = { features: { tel: { value: 0 } } };
  assert.deepEqual(
    readPeople(people, index, ['papa'], now).map((p) => p.in),
    [true, false, false],
  );
  assert.equal(readPeople(people, index, null, now)[0].in, null);
});

test('habitudes : apprises après quatre semaines', () => {
  const habits = {};
  const start = at('2026-11-02T00:00');
  for (let t = start; t < start + 35 * 24 * HOUR; t += 15 * MIN)
    learnPresence(habits, new Date(t).getHours() >= 18, t);
  const day = start + 35 * 24 * HOUR;
  assert.ok(habitsReady(habits, day));
  const house = maison({ habit: 'auto' });
  assert.equal(new Date(nextArrival(house, habits, day + 14 * HOUR, 0.55).at).getHours(), 18);
  assert.equal(nextArrival(house, habits, day + 8 * HOUR, 0.55), null);
  assert.equal(nextArrival(house, { since: day }, day, 0.55), null);
});

test('apprentissage de la puissance : 0 W ne compte pas', () => {
  const m = {};
  learnPower(m, 'h', { on: true, power: 0, powerAt: 2, changedAt: 1 });
  assert.equal(m.h, undefined);
  learnPower(m, 'h', { on: true, power: 1400, powerAt: 2, changedAt: 1 });
  learnPower(m, 'h', { on: true, power: 0, powerAt: 2, changedAt: 1 });
  learnPower(m, 'h', { on: false, power: 900, powerAt: 2, changedAt: 1 });
  assert.equal(m.h, 1400);
});

test('apprentissage de la vitesse de chauffe et du ballon', () => {
  const rates = {};
  const runs = {};
  const learn = (minutes) => {
    for (let i = 0; i <= minutes; i += 1)
      learnRate(rates, runs, 's', { heating: true, temperature: 17 + (i / 60) * 2 }, now + i * MIN);
  };
  // Une seule courte chauffe ne suffit pas à croire une vitesse ; plusieurs heures, oui.
  learn(20);
  assert.ok(rates.s > 1 && rates.s < 1.3, String(rates.s));
  delete runs.s;
  learn(600);
  assert.ok(Math.abs(rates.s - 2) < 0.2);
  const w = {};
  for (let i = 0; i <= 120; i += 1) learnWater(w, { on: true, power: 2300 }, now + i * MIN);
  for (let i = 121; i < 130; i += 1) learnWater(w, { on: true, power: 0 }, now + i * MIN);
  assert.equal(w.hours, 2);
  assert.equal(w.hot, true);
  // Le thermostat rallume 3 minutes pour garder l'eau chaude : la durée apprise ne bouge pas.
  for (let i = 130; i <= 133; i += 1) learnWater(w, { on: true, power: 2300 }, now + i * MIN);
  for (let i = 134; i < 142; i += 1) learnWater(w, { on: true, power: 0 }, now + i * MIN);
  assert.equal(w.hours, 2);
  assert.equal(w.hot, true);
});

test('écarts entre pièces', () => {
  const m = {};
  for (let i = 0; i < 50; i += 1)
    learnOffsets(m, [['a', 'b']], { a: 18, b: 20 }, now + i * 10 * MIN);
  assert.equal(m.v['a>b'].v, -2);
});

const device = (name, features) => ({
  name,
  features: features.map((f) => ({
    last_value_changed: new Date(now).toISOString(),
    read_only: false,
    name: f.type,
    ...f,
  })),
});

test('lecture des appareils Gladys', () => {
  const index = indexDevices([
    device('Contacteur salon', [
      { selector: 'c', category: 'switch', type: 'binary', last_value: 1 },
      { selector: 'cp', category: 'switch', type: 'power', last_value: 1.4, unit: 'kilowatt' },
    ]),
    device('Capteur', [
      { selector: 't', category: 'temperature-sensor', type: 'decimal', last_value: 19.5 },
    ]),
    device('Compteur', [
      { selector: 'm', category: 'energy-sensor', type: 'power', last_value: 2500 },
    ]),
  ]);
  assert.equal(index.choices.heater[0].power, true);
  const h = readHeater(index, 'c');
  assert.equal(h.on, true);
  assert.equal(h.power, 1400);
  assert.equal(readTemperature(index, 't', now, 12).value, 19.5);
  assert.equal(readTemperature(index, 't', now + 9 * 24 * HOUR, 12).days, 9);
  assert.equal(readMeter(index, 'm', now), 2500);
  assert.equal(readMeter(index, 'm', now + 11 * MIN), null);
  assert.equal(readHeater(index, 'inconnu').known, false);
});

test('les réglages venus du navigateur sont bornés', () => {
  const house = normalizeHouse({
    rooms: [{ id: '<x>', name: 'a'.repeat(99), t: [99, 'x'] }],
    items: [{ k: 'virus' }, { k: 'heater', w: 1e9 }],
    people: 'non',
  });
  assert.equal(house.rooms[0].id, 'piece0');
  assert.equal(house.rooms[0].name.length, 24);
  assert.deepEqual(house.rooms[0].t.slice(0, 2), [25, 17]);
  assert.equal(house.items.length, 1);
  assert.equal(house.items[0].w, 9000);
  assert.deepEqual(house.people, []);
  assert.equal(normalizeConfig({ max_power: 'abc', min_on: -4 }).max_power, 6000);
  assert.equal(normalizeConfig({ min_on: -4 }).min_on, 1);
});

test('une petite pièce posée sur le coin d’une grande lui donne une forme en L', () => {
  for (const flip of [false, true]) {
    const salon = { id: 's', name: 'Salon', l: 0, x: 0, y: 0, w: 7, h: 5 };
    const wc = { id: 'w', name: 'Toilette', l: 0, x: 5, y: 0, w: 2, h: 3 };
    const garage = { id: 'g', name: 'Garage', l: 0, x: 7, y: 0, w: 4, h: 5 };
    const rooms = flip ? [garage, wc, salon] : [salon, wc, garage];
    const door = { id: 'd', k: 'door', l: 0, x: 6, y: 3, v: 0 };
    const front = { id: 'e', k: 'door', l: 0, x: 7, y: 4, v: 1 };
    const heater = { id: 'h', k: 'heater', l: 0, x: 6, y: 1 };
    const house = { rooms, items: [door, front, heater] };
    assert.equal(roomOf(house, heater), wc);
    assert.equal(roomOf(house, { l: 0, x: 6, y: 4 }), salon);
    const of = (room) => neighbours(house, room).map((n) => [n.room.id, n.wall, n.link]);
    assert.deepEqual(of(wc), [
      ['s', 5, 'door'],
      ['g', 3, 'wall'],
    ]);
    assert.deepEqual(of(salon), [
      ['w', 5, 'door'],
      ['g', 2, 'door'],
    ]);
    const got = estimate(house, wc, { measured: { s: 17.8 } });
    assert.equal(got.from, 'Salon');
  }
});

test('escalier et ouverture : passages de chaleur plus forts qu’une porte', () => {
  const salon = { id: 's', name: 'Salon', l: 0, x: 0, y: 0, w: 6, h: 5 };
  const palier = { id: 'p', name: 'Palier', l: 1, x: 0, y: 0, w: 3, h: 3 };
  const chambre = { id: 'c', name: 'Chambre', l: 1, x: 3, y: 0, w: 4, h: 4 };
  const cuisine = { id: 'k', name: 'Cuisine', l: 0, x: 6, y: 0, w: 3, h: 3 };
  const stairs = { id: 'e', k: 'stairs', l: 0, x: 1, y: 1, v: 0, to: '' };
  const open = { id: 'o', k: 'open', l: 0, x: 6, y: 1, v: 1 };
  const house = { rooms: [salon, palier, chambre, cuisine], items: [stairs, open] };
  const of = (room) => neighbours(house, room).map((n) => [n.room.id, n.link]);
  assert.deepEqual(of(salon), [
    ['k', 'open'],
    ['p', 'stairs'],
    ['c', 'floor'],
  ]);
  assert.deepEqual(of(palier), [
    ['s', 'stairs'],
    ['c', 'wall'],
  ]);
  assert.ok(Math.abs(estimate(house, cuisine, { measured: { s: 20 } }).t - 19.5) < 1e-6);
  const both = estimate(house, palier, { measured: { s: 20, c: 15 } });
  assert.equal(both.from, 'Salon et Chambre');
  assert.ok(both.sources[0].share > 0.7 && both.t > 18, JSON.stringify(both));
  // Les étages ne sont pas toujours dessinés au même endroit : la pièce se choisit.
  stairs.to = 'c';
  assert.deepEqual(of(chambre)[0], ['s', 'stairs']);
  assert.equal(normalizeHouse({ items: [stairs] }).items[0].to, 'c');
});

test('salon sans capteur : cuisine ouverte et palier par l’escalier comptent ensemble', () => {
  const salon = { id: 's', name: 'Salon', l: 0, x: 0, y: 0, w: 6, h: 5 };
  const cuisine = { id: 'k', name: 'Cuisine', l: 0, x: 6, y: 0, w: 3, h: 3 };
  const palier = { id: 'p', name: 'Palier', l: 1, x: 0, y: 0, w: 3, h: 3 };
  const house = {
    rooms: [salon, cuisine, palier],
    items: [
      { id: 'e', k: 'stairs', l: 0, x: 1, y: 1, v: 0, to: '' },
      { id: 'o', k: 'open', l: 0, x: 6, y: 1, v: 1 },
    ],
  };
  const guess = (measured, over) => estimate(house, salon, { measured, ...over });
  const alone = guess({ k: 19 });
  const agree = guess({ k: 19, p: 18.5 });
  const fight = guess({ k: 19, p: 13 });
  assert.equal(alone.from, 'Cuisine');
  assert.equal(agree.from, 'Cuisine et Palier');
  assert.ok(agree.sources[0].name === 'Cuisine' && agree.sources[0].share > 0.5);
  assert.ok(Math.abs(agree.t - 18.5) < 0.01, String(agree.t));
  assert.ok(agree.confidence > alone.confidence, 'les deux se confirment');
  assert.ok(fight.confidence < alone.confidence, 'les deux se contredisent');
  assert.ok(fight.t > 16 && fight.t < 18.5, String(fight.t));
  // Jamais sous le seuil qui mettrait la pièce en protection contre le gel.
  assert.ok(guess({ k: 22, p: 10 }, { silentDays: 300 }).confidence >= 30);
  // Écarts appris : le salon est d'habitude 3 °C plus chaud que le palier.
  const offsets = { 's>k': { v: 0.5, n: 1e4 }, 's>p': { v: 3, n: 1e4 } };
  const learned = guess({ k: 19, p: 16.5 }, { offsets });
  assert.ok(Math.abs(learned.t - 19.5) < 0.01 && learned.confidence > agree.confidence);
  // Cuisine fenêtre ouverte : son air froid ne trompe pas le salon.
  assert.equal(guess({ k: 12, p: 18 }, { airing: (r) => r.id === 'k' }).from, 'Palier');
  assert.equal(guess({ k: 12 }, { airing: (r) => r.id === 'k' }).from, 'Cuisine');
  // La chaleur monte : à mesure égale, l'étage est estimé plus frais que le bas de l'escalier.
  const up = estimate(house, palier, { measured: { s: 19 } });
  const down = guess({ p: 19 });
  assert.ok(up.t < down.t && up.confidence > down.confidence);
});

test('palier et salle de bain sans capteur : chambre, puis salon par l’escalier', () => {
  const room = (id, l, x, y, w, h) => ({ id, l, name: id, x, y, w, h });
  const house = {
    rooms: [
      room('salon', 0, 0, 0, 6, 6),
      room('cuisine', 0, 6, 0, 4, 6),
      room('palier', 1, 0, 0, 4, 3),
      room('bain', 1, 4, 0, 3, 3),
      room('chambre', 1, 0, 3, 6, 4),
    ],
    items: [
      { id: 'o', k: 'open', l: 0, x: 6, y: 3, v: 1 },
      { id: 'e', k: 'stairs', l: 0, x: 1, y: 1, v: 0, to: 'palier' },
      { id: 'd', k: 'door', l: 1, x: 2, y: 3, v: 0 },
      { id: 'f', k: 'door', l: 1, x: 4, y: 1.5, v: 1 },
    ],
  };
  const measured = { salon: 19, cuisine: 19, chambre: 17 };
  const guess = (id, over) =>
    estimate(
      house,
      house.rooms.find((r) => r.id === id),
      { measured, ...over },
    );
  const palier = guess('palier');
  const bain = guess('bain');
  assert.deepEqual(
    palier.sources
      .slice(0, 2)
      .map((s) => s.name)
      .sort(),
    ['chambre', 'salon'],
  );
  assert.ok(palier.t > 16 && palier.t < 18.5, String(palier.t));
  // Le salon n'est pas voisin de la salle de bain : il compte, mais moins que la chambre.
  assert.equal(bain.sources[0].name, 'chambre');
  assert.ok(bain.sources.some((s) => s.name === 'salon'));
  // La cuisine n'est qu'en partie sous la salle de bain : elle compte encore moins.
  const shareOf = (name) => bain.sources.find((s) => s.name === name)?.share ?? 0;
  assert.ok(shareOf('cuisine') < shareOf('salon') && shareOf('cuisine') < 0.2);
  assert.ok(bain.confidence >= 30 && bain.confidence < palier.confidence);
  // Seul le rez-de-chaussée répond encore : la salle de bain reste estimée.
  const far = guess('bain', { measured: { salon: 19 } });
  assert.equal(far.from, 'salon');
  assert.ok(far.confidence >= 30 && far.t < 19);
  // Écart appris avec une pièce éloignée.
  const known = guess('bain', {
    measured: { salon: 19 },
    offsets: { 'bain>salon': { v: 1, n: 1e4 } },
  });
  assert.equal(known.t, 20);
  // La seule pièce proche est chauffée par autre chose : elle sert quand même, plutôt que rien.
  const trio = { rooms: [0, 1, 2].map((i) => room('r' + i, 0, i * 3, 0, 3, 3)), items: [] };
  const spoiled = estimate(trio, trio.rooms[0], {
    measured: { r1: 21, r2: 18 },
    airing: (r) => r.id === 'r1',
  });
  assert.equal(spoiled?.from.startsWith('r1'), true);
  // Deux murs à traverser : trop loin, mieux vaut la chauffe courte et l'alerte.
  const row = { rooms: [0, 1, 2].map((i) => room('r' + i, 0, i * 3, 0, 3, 3)), items: [] };
  assert.equal(estimate(row, row.rooms[0], { measured: { r2: 20 } }), null);
});

test('pièces superposées : surface commune, sens, et étages mal alignés', () => {
  const low = { id: 'b', name: 'Bas', l: 0, x: 0, y: 0, w: 4, h: 4 };
  const high = { id: 'h', name: 'Haut', l: 1, x: 0, y: 0, w: 4, h: 4 };
  const house = { rooms: [low, high], items: [] };
  assert.equal(sharedFloor(house, low, high), 16);
  const up = estimate(house, high, { measured: { b: 20 } });
  assert.equal(up.from, 'Bas');
  high.x = 2;
  assert.equal(sharedFloor(house, low, high), 8);
  // À moitié superposée, et seule source : trop peu pour estimer.
  assert.equal(estimate(house, high, { measured: { b: 20 } }), null);
  // Avec une vraie voisine, la superposition ne compte que pour une petite part.
  house.rooms.push({ id: 'v', name: 'Voisine', l: 1, x: 6, y: 0, w: 4, h: 4 });
  house.items.push({ id: 'o', k: 'open', l: 1, x: 6, y: 2, v: 1 });
  const share = (x) => {
    high.x = x;
    high.w = 6 - x;
    return estimate(house, high, { measured: { b: 20, v: 18 } }).sources.find(
      (s) => s.name === 'Bas',
    ).share;
  };
  assert.ok(share(0) < 0.3 && share(3) < share(0));
  // L'escalier arrive ailleurs qu'à sa verticale : les étages ne sont pas alignés dans le dessin.
  house.items.push({ id: 'e', k: 'stairs', l: 0, x: 1, y: 1, v: 0, to: 'v' });
  assert.equal(sharedFloor(house, low, high), 0);
});

test('écart appris : l’effet du chauffage est séparé, une ancienne mémoire sert encore', () => {
  const memory = { v: { 'a>b': { v: 1, n: 40 } } };
  assert.deepEqual(offsetOf(memory.v['a>b']), { offset: 1, gain: null, usual: 0.3 });
  for (let i = 1; i <= 400; i += 1) {
    const heat = i % 40 < 12 ? 2 : 0;
    learnOffsets(memory, [['a', 'b']], { a: 17 + 1.5 * heat, b: 18 }, now + i * 10 * MIN, {
      a: heat,
    });
  }
  const { offset, gain } = offsetOf(memory.v['a>b']);
  assert.ok(Math.abs(offset + 1) < 0.05 && Math.abs(gain - 1.5) < 0.05, `${offset} ${gain}`);
  // Jamais chauffée pendant l'apprentissage : effet par défaut, sans division par zéro.
  const cold = {};
  for (let i = 1; i <= 60; i += 1)
    learnOffsets(cold, [['a', 'b']], { a: 17, b: 18 }, now + i * 10 * MIN);
  assert.deepEqual(offsetOf(cold.v['a>b']), { offset: -1, gain: 0.8, other: 0.8 });
});

test('chauffage par petits coups : il compte, et la pièce d’à côté sans capteur en profite un peu', () => {
  let heat;
  for (let m = 0; m < 12 * 60; m += 1) heat = heatShare(heat, m % 6 < 2, now + m * MIN);
  assert.ok(heat.v > 0.8 && heat.v < 1.2, String(heat.v));
  const house = maison();
  const [, cuisine, chambre] = house.rooms;
  assert.ok(chambre);
  const guess = (heats) => estimate(house, cuisine, { measured: { salon: 18 }, heats }).t;
  const [idle, own, other] = [{}, { cuisine: 1 }, { chambre: 1 }].map(guess);
  assert.ok(own > idle + 0.5 && other >= idle && other < own);
});

test('fenêtre ouverte sans capteur de température : l’estimation baisse, puis remonte', () => {
  const house = maison();
  const cuisine = house.rooms[1];
  let chill;
  let t = now;
  const wait = (minutes, open) => {
    for (let i = 0; i < minutes; i += 1) chill = chillShare(chill, open, (t += MIN));
    return estimate(house, cuisine, {
      measured: { salon: 20 },
      outside: 5,
      chills: { cuisine: chill.v },
      airing: (r) => open && r === cuisine,
    });
  };
  const before = wait(5, false);
  const short = wait(10, true);
  const long = wait(50, true);
  assert.equal(before.chill, 0);
  assert.ok(short.chill > 0.7 && short.chill < 1.5, String(short.chill));
  assert.ok(long.t < short.t - 2 && long.t > 12, String(long.t));
  const after = wait(30, false);
  assert.ok(after.t > long.t + 1 && after.t < before.t - 1);
  assert.ok(Math.abs(wait(6 * 60, false).t - before.t) < 0.1);
  // Plus chaud dehors : l'estimation ne monte pas.
  const summer = { measured: { salon: 20 }, chills: { cuisine: 0.4 } };
  assert.equal(estimate(house, cuisine, { ...summer, outside: 28 }).chill, 0);
});

test('VMC : pièce estimée plus fraîche s’il fait froid dehors, sauf si l’écart est déjà appris', () => {
  const house = maison();
  const cuisine = house.rooms[1];
  const guess = (over) =>
    estimate(house, cuisine, { measured: { salon: 20 }, outside: 5, ...over }).t;
  const without = guess();
  cuisine.vmc = true;
  assert.ok(Math.abs(without - guess() - 0.75) < 1e-9);
  assert.ok(guess({ outside: -15 }) >= without - 1.5 && guess({ outside: -15 }) < guess());
  assert.equal(guess({ outside: 25 }), without);
  assert.ok(guess({ outside: null }) < without);
  const offsets = { 'cuisine>salon': { v: -1, n: 1e4 } };
  assert.equal(guess({ offsets }), 19);
  assert.equal(normalizeHouse(house).rooms[1].vmc, true);
  assert.equal(normalizeHouse(house).rooms[0].vmc, false);
});

test('puissance : une mesure basse ne fait pas oublier la puissance habituelle', () => {
  const m = { h: 1400 };
  const seen = {};
  const read = (power, t) =>
    learnPower(m, 'h', { on: true, power, powerAt: now + t * MIN, changedAt: now }, seen);
  for (let i = 1; i < 30; i += 1) read(106, i);
  assert.equal(m.h, 1400);
  for (let i = 0; i < 9; i += 1) read(1300, 40);
  assert.equal(m.h, 1395); // la même mesure relue n'apprend qu'une fois
  read(700, 60);
  read(700, 60 + 73 * 60);
  assert.ok(m.h < 1395);
});

test('compteur en retard : allumage, extinction, puis tout à jour', () => {
  const run = (circuit, meter, meterAt, t, balance) =>
    houseRest({ circuits: [circuit], meter, meterAt, delay: 5, balance, now: t });
  const off = { on: false, power: 0, powerAt: now, changedAt: now - HOUR, expected: 1400 };
  let r = run(off, 1000, now, now);
  assert.deepEqual([r.keep, r.start, r.late], [1000, 1000, false]);

  // Allumé, mesuré par son contacteur, mais le compteur dit encore 1000 W : rien ne se libère.
  const t1 = now + MIN;
  const on = { on: true, power: 1400, powerAt: t1, changedAt: t1, expected: 1400 };
  r = run(on, 1000, now, t1, r.balance);
  assert.deepEqual([r.keep, r.start, r.late], [1000, 1000, false]);
  // Le compteur arrive : tant qu'on n'est pas sûr, un départ compte le pire cas.
  r = run(on, 2400, now + 4 * MIN, now + 4 * MIN, r.balance);
  assert.deepEqual([r.keep, r.start], [1000, 2400]);
  r = run(on, 2400, now + 9 * MIN, now + 9 * MIN, r.balance);
  assert.deepEqual([r.keep, r.start, r.late], [1000, 1000, false]);

  // Éteint, mais le compteur contient encore le chauffage : pas de surcharge imaginaire.
  const t2 = now + 10 * MIN;
  const cut = { on: false, power: 1400, powerAt: t2 - MIN, changedAt: t2, expected: 1400 };
  r = run(cut, 2400, now + 9 * MIN, t2, r.balance);
  assert.deepEqual([r.keep, r.start], [1000, 2400]);
  const done = { ...cut, power: 0, powerAt: t2 + MIN };
  r = run(done, 1000, t2 + MIN, t2 + 2 * MIN, r.balance);
  r = run(done, 1000, t2 + 5 * MIN, t2 + 6 * MIN, r.balance);
  r = run(done, 1000, t2 + 8 * MIN, t2 + 8 * MIN, r.balance);
  assert.deepEqual([r.keep, r.start, r.late], [1000, 1000, false]);
});

test('compteur rapide : un appareil qui s’allume se voit même si un radiateur vient de s’éteindre', () => {
  const run = (lag, meterAt) =>
    houseRest({
      circuits: [
        { on: true, power: 1000, powerAt: now, changedAt: now - HOUR, expected: 1000 },
        // Éteint il y a une minute : sa dernière mesure date d'avant.
        { on: false, power: 1500, powerAt: now - 2 * MIN, changedAt: now - MIN, expected: 1500 },
      ],
      meter: 4000,
      meterAt,
      delay: 1,
      lag,
      balance: { rest: 300, at: now - MIN, past: [] },
      now,
    }).keep;
  assert.equal(run(null, now), 1500);
  assert.equal(run(0.6, now), 3000);
  assert.equal(run(0.6, now - MIN + 5e3), 1500); // valeur trop proche du changement
});

test('retard du compteur appris, sauf choix à la main', () => {
  const m = {};
  const c = { key: 'p', on: false, changedAt: now, expected: 1400 };
  learnDelay(m, { circuits: [c], meter: 500, meterAt: now, now });
  assert.equal(meterDelay({}, m), 5);
  for (let i = 1; i <= 3; i += 1) {
    const t = now + i * HOUR;
    const change = { ...c, on: i % 2 === 1, changedAt: t };
    const after = i % 2 === 1 ? 1900 : 500;
    learnDelay(m, { circuits: [change], meter: 2400 - after, meterAt: t - MIN, now: t });
    learnDelay(m, { circuits: [change], meter: after, meterAt: t + 6 * MIN, now: t + 6 * MIN });
  }
  assert.deepEqual(m.samples, [6, 6, 6]);
  assert.equal(meterDelay({}, m), 8);
  assert.equal(meterDelay({ meter_delay_mode: 'man', meter_delay: 3 }, m), 3);
});

test('une valeur reçue de nouveau n’est pas un changement', () => {
  const memory = {};
  const read = (value, at) => {
    const index = { features: { c: { value, at } } };
    trackChanges(index, ['c'], memory);
    return index.features.c.since;
  };
  assert.equal(read(1, 10), 10);
  assert.equal(read(1, 20), 10);
  assert.equal(read(0, 30), 30);
});

test('fenêtre : capteur, capteur en panne, chute rapide', () => {
  const room = { id: 'c', name: 'Chambre', l: 0, x: 0, y: 0, w: 4, h: 4 };
  const pane = { id: 'f', k: 'window', l: 0, x: 2, y: 0, v: 0, dev: 'o' };
  const house = { rooms: [room], items: [pane] };
  const conf = normalizeConfig();
  const memory = {};
  const sensor = (value, over = {}) => ({
    features: { o: { value, at: 0, since: 0, alive: now, talks: true, opening: true, ...over } },
  });
  const look = (index, t, m = 0) =>
    readWindows({
      house,
      index,
      measured: t === null ? {} : { c: t },
      memory,
      config: conf,
      now: now + m * MIN,
    });
  assert.equal(look(sensor(0), 19).rooms.c.by, 'capteur');
  assert.deepEqual(look(sensor(1), 19).rooms, {});
  // Capteur sûr et fermé : une chute de température ne suffit pas.
  look(sensor(1), 19, 1);
  assert.deepEqual(look(sensor(1), 17, 5).rooms, {});
  // Pile vide, muet, ou absent : la chute prend le relais.
  for (const index of [
    sensor(1, { battery: true }),
    sensor(0, { alive: now - 3 * 24 * HOUR }),
    { features: {} },
  ]) {
    memory.c = {};
    assert.equal(look(index, 19, 10).sensors[0].ok, false);
    assert.deepEqual(look(index, 18.6, 14).rooms, {});
    assert.equal(look(index, 17.9, 18).rooms.c.by, 'chute');
    assert.ok(look(index, 17.2, 25).rooms.c);
    assert.deepEqual(look(index, 17.5, 30).rooms, {}); // elle remonte : refermée
  }
  // Un refroidissement normal ne compte pas, et la pause finit toute seule.
  memory.c = {};
  pane.dev = '';
  const none = { features: {} };
  for (let i = 0; i < 180; i += 5) assert.deepEqual(look(none, 19 - i / 120, i).rooms, {});
  assert.ok(look(none, 15, 182).rooms.c);
  assert.ok(look(none, 15, 200).rooms.c);
  assert.deepEqual(look(none, 15, 212).rooms, {});
});

test('micro-pauses d’un radiateur : ni panne, ni place libérée, vitesse de chauffe gardée', () => {
  const pauses = {};
  const at0 = now;
  const reading = (power, m) => ({
    known: true,
    on: true,
    power,
    powerAt: at0 + m * MIN,
    changedAt: at0 - HOUR,
  });
  const heater = { id: 'h', dev: 'c', room: 'Salon', roomId: 's', eco: 17 };
  const faults = (power, m, t = 16, over = {}) =>
    findFaults({
      house: { heaters: [heater] },
      temps: { s: { t } },
      sensors: [],
      readings: { h: reading(power, m) },
      meter: null,
      config: normalizeConfig(over),
      learned: { pauses, power: { h: 1400 } },
      now: at0 + m * MIN,
    });
  const track = (power, m) => trackPauses(pauses, 'h', reading(power, m), at0 + m * MIN);
  assert.equal(track(1400, 0), true);
  for (const m of [1, 4, 8]) {
    assert.equal(track(0, m), true);
    assert.deepEqual(faults(0, m), []);
  }
  assert.equal(track(1413, 9), true);
  // Une vraie longue coupure : signalée seulement si la pièce est froide.
  for (let m = 10; m <= 45; m += 5) track(0, m);
  assert.equal(faults(0, 45).length, 1);
  assert.deepEqual(faults(0, 45, 17.5), []);
  track(1413, 46);
  assert.deepEqual(faults(1413, 46), []);
  // En été, un chauffage encore allumé est signalé, même s'il ne consomme rien.
  assert.match(faults(0, 46, 25, { summer: true })[0].text, /encore allumé dans Gladys/);

  // Pause vue par le contacteur, reprise vue d'abord par le compteur : rien n'est coupé.
  const run = (power, meter, m, balance) =>
    houseRest({
      circuits: [{ ...reading(power, m), expected: 1400 }],
      meter,
      meterAt: at0 + m * MIN,
      delay: 5,
      balance,
      now: at0 + m * MIN,
    });
  let r = run(1400, 1700, 0);
  assert.equal(r.keep, 300);
  r = run(0, 300, 1, r.balance);
  assert.equal(r.keep, 300);
  r = run(0, 1700, 2, r.balance);
  assert.deepEqual([r.keep, r.start], [300, 1700]);
  // Le contacteur confirme la reprise.
  const back = run(1400, 1700, 4, r.balance);
  assert.equal(back.keep, 300);
  // Ou il reste à 0 W : c'est autre chose qui consomme, et cela finit par compter.
  for (let m = 3; m <= 13; m += 1) r = run(0, 1700, m, r.balance);
  assert.equal(r.keep, 1700);
});

test('consommation : heures creuses, demi-heures, contacteur partagé et historique', async () => {
  const ranges = parseRanges('01:00-06:00');
  const use = emptyUse();
  const start = at('2026-12-30T05:30');
  const circuits = circuitsUsed(
    {
      a: { known: true, measure: 'p', on: true, power: 1200 },
      b: { known: true, measure: 'p', on: true, power: 1200 },
      c: { known: false },
    },
    null,
  );
  assert.deepEqual(circuits.p.items, ['a', 'b']);
  for (let m = 0; m <= 60; m += 1)
    countUse(use, circuits, { ranges, now: start + m * MIN, watts: () => 0 });
  const end = start + HOUR;
  const all = useOf(use, circuits, ['a', 'b'], end);
  assert.deepEqual(
    [all.today.hc, all.today.hp].map((v) => Math.round(v * 100)),
    [60, 60],
  );
  assert.equal(Math.round(all.today.hours * 60), 60);
  assert.deepEqual([all.dial[10], all.dial[11], all.dial[12]].map(Math.round), [0, 30, 30]);
  assert.equal(Math.round(useOf(use, circuits, ['a'], end).today.kwh * 100), 60);
  assert.equal(useOf(use, circuits, ['x'], end), null);
  // Thermopilote arrêté pendant une heure : rien n'est inventé.
  countUse(use, circuits, { ranges, now: end + HOUR, watts: () => 0 });
  assert.equal(Math.round(useOf(use, circuits, ['a', 'b'], end).today.kwh * 100), 120);

  // Historique de Gladys : 1200 W de 2 h à 3 h la veille, puis plus de nouvelle.
  const day = at('2026-12-29T02:00');
  const read = async (key, minutes, offset) => {
    const to = end - offset * MIN;
    return Array.from({ length: 13 }, (_, i) => ({
      created_at: new Date(day + i * 5 * MIN).toISOString(),
      value: 1200,
    })).filter((s) => new Date(s.created_at) > to - minutes * MIN && new Date(s.created_at) <= to);
  };
  let calls = 1;
  const cost = (t) => (t < day + 30 * MIN ? 0.1 : 0.2);
  while (await readPast(use, 'p', { ranges, cost, now: end, read })) calls += 1;
  assert.equal(calls, 30);
  const past = useOf(use, circuits, ['a', 'b'], end);
  assert.equal(Math.round(past.days.at(-2).hc * 100), 120);
  // L'historique a son coût dès sa lecture.
  assert.equal(Math.round(past.days.at(-2).cost * 1000), 180);
  assert.equal(past.since, day);
  assert.equal(past.reading, false);

  for (const kind of Object.keys(GRAPHS))
    for (const look of Object.keys(LOOKS)) {
      const svg = drawGraph(kind, { use: past, name: '<b>', ranges, now: end, look });
      assert.ok(!/NaN|undefined|<b>/.test(svg), kind);
    }
});

test('la clé d’une image ne change que pour une bonne raison', async () => {
  const { picture } = await import('../src/widgets.js');
  const start = at('2026-12-31T10:00');
  const show = (svg, minutes, now = 'plan', soon = 'éteint') =>
    picture('essai', `<svg>${svg}</svg>`, { now, soon }, start + minutes * 60e3);
  const first = show('19,1', 0);
  assert.equal(show('19,2', 1), first); // un dixième de degré attend
  assert.equal(show('19,2', 14), first);
  const later = show('19,2', 15);
  assert.notEqual(later, first);
  assert.equal(show('19,2 flamme', 17, 'plan', 'chauffe'), later); // radiateur : 5 minutes
  const lit = show('19,2 flamme', 20, 'plan', 'chauffe');
  assert.notEqual(lit, later);
  assert.notEqual(show('19,2 fenêtre', 20.5, 'fenêtre', 'chauffe'), lit); // tout de suite
});

test('une température qui a bougé d’un quart de degré se voit aussitôt, et pas un dixième', async () => {
  const { picture } = await import('../src/widgets.js');
  const start = at('2026-12-31T10:00');
  const show = (t, minutes) =>
    picture('degrés', `<svg>${t}</svg>`, { now: 'plan', temps: [t, null] }, start + minutes * 60e3);
  const first = show(19, 0);
  assert.equal(show(19.1, 1), first);
  assert.notEqual(show(19.3, 2), first);
});

test('capteur muet depuis des mois : l’estimation sert toujours', () => {
  const house = maison();
  const room = house.rooms.find((r) => r.id === 'cuisine');
  const guess = estimate(house, room, { measured: { salon: 18 }, silentDays: 300 });
  assert.ok(guess.confidence >= 30, String(guess.confidence));
});

test('périodes de chauffe : pauses courtes réunies, historique relu une fois', async () => {
  const now = at('2026-12-31T12:00');
  const m = (n) => now - n * MIN;
  assert.deepEqual(
    joinSpans(
      [
        [m(30), m(20)],
        [m(18), m(10)],
        [m(60), m(50)],
        [m(3000), m(2900)],
      ],
      now,
    ),
    [
      [m(60), m(50)],
      [m(30), m(10)],
    ],
  );
  const use = emptyUse();
  let reads = 0;
  const read = async () => {
    reads += 1;
    return [
      [m(90), 700],
      [m(87), 700],
      [m(84), 0],
      [m(20), 900],
      [m(17), 0],
    ].map(([t, value]) => ({ created_at: new Date(t).toISOString(), value }));
  };
  await readSpans(use, 'p', { now, read });
  await readSpans(use, 'p', { now, read });
  assert.equal(reads, 1);
  assert.deepEqual(use.spans.p, [
    [m(90), m(84)],
    [m(20), m(17)],
  ]);
  const points = [
    [m(300), 18],
    [m(295), 18.2],
    [m(5), 18.4],
  ];
  for (const look of Object.keys(LOOKS))
    for (const extra of [
      {},
      {
        points,
        marks: [
          [m(2000), 18, 0],
          [m(100), null, 1],
          [m(40), 19, 0],
        ],
      },
    ]) {
      const svg = drawState({ name: '<b>', spans: use.spans.p, ranges: [], now, look, ...extra });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity|<b>/);
      assert.match(svg, /Chauffe : 9 min/);
    }
});

test('heures creuses ou pleines : état et prochain changement, minuit compris', () => {
  const ranges = parseRanges('22:30-06:30, 13:30-16:30');
  const see = (hour) => {
    const p = peakNow(ranges, at(`2026-12-30T${hour}`));
    return [p.off, new Date(p.until).toTimeString().slice(0, 5)];
  };
  assert.deepEqual(see('13:29'), [false, '13:30']);
  assert.deepEqual(see('13:30'), [true, '16:30']);
  assert.deepEqual(see('16:30'), [false, '22:30']);
  assert.deepEqual(see('23:30'), [true, '06:30']);
  assert.equal(peakNow([], 0), null);
});

test('cadran de l’état : heures creuses, pleines et veille bien séparées', () => {
  const now = at('2026-12-31T12:00');
  const hour = (h) => now + (h - 12) * HOUR;
  const use = {
    // Hier 20 h à 21 h, puis cette nuit 5 h à 7 h avec la fin des heures creuses à 6 h.
    spans: [
      [hour(-4), hour(-3)],
      [hour(5), hour(7)],
    ],
    today: { hours: 2 },
    days: Array.from({ length: 30 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, '0')}`,
      hours: i % 5,
    })),
  };
  for (const kind of Object.keys(STATE_GRAPHS))
    for (const look of Object.keys(LOOKS)) {
      const svg = drawStateGraph(kind, {
        name: '<b>',
        use,
        ranges: parseRanges('22:00-06:00'),
        now,
        look,
      });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity|<b>/, `${kind} ${look}`);
      if (kind === 'cadran') {
        assert.match(svg, />1 h 00<.*>2 h 00</);
        assert.match(svg, /hier/);
      }
    }
});

test('fenêtre sans capteur : seuil calculé par pièce, ou choisi', () => {
  const auto = normalizeConfig();
  assert.equal(dropLimit(auto), 1); // rien d'appris
  const limit = (tau, outside = 5) => dropLimit(auto, { tau, inside: 20, outside });
  assert.equal(limit(60), 0.9);
  assert.equal(limit(15), 1.5); // pièce qui perd vite sa chaleur
  assert.equal(limit(8, -10), 2);
  assert.equal(limit(15, 20), 0.8); // doux dehors
  assert.equal(limit(15, null), 1.5);
  // Un seuil changé avant que le mode existe reste choisi à la main.
  const old = normalizeConfig({ window_drop: 0 });
  assert.equal(old.window_drop_mode, 'man');
  assert.equal(dropLimit(old, { tau: 15, inside: 20 }), 0);
  assert.equal(normalizeConfig({ window_drop: 1 }).window_drop_mode, 'auto');
});

test('fenêtre : ni le radiateur qui refroidit, ni une fenêtre jamais ouverte', () => {
  const room = { id: 'c', name: 'Palier', l: 0, x: 0, y: 0, w: 4, h: 4 };
  const pane = { id: 'f', k: 'window', l: 0, x: 2, y: 0, v: 0, dev: '' };
  const house = { rooms: [room], items: [pane] };
  const memory = {};
  const look = (t, m, on = false) =>
    readWindows({
      house,
      index: { features: {} },
      measured: { c: t },
      memory,
      config: normalizeConfig({ window_drop: 0.5 }),
      heating: { c: on },
      now: now + m * MIN,
    }).rooms.c;
  // Radiateur coupé : 20,2 puis 19,6 °C, c'est son arrêt qui se voit.
  look(20, 0, true);
  look(20.2, 5, true);
  assert.equal(look(20, 10), undefined);
  assert.equal(look(19.6, 15), undefined);
  // Une vraie fenêtre fait tomber la température bien plus, même juste après.
  assert.equal(look(18.9, 20).by, 'chute');
  // Radiateur allumé et température qui tombe : fenêtre, sans attendre.
  memory.c = {};
  look(20, 100, true);
  assert.equal(look(19.4, 105, true).by, 'chute');
  // Longtemps après la chauffe, le seuil normal revient.
  memory.c = {};
  look(20, 200, true);
  look(19.8, 265);
  assert.equal(look(19.2, 275).by, 'chute');
  // Pic de chaleur sans radiateur : la pièce revient à sa température habituelle, sans fenêtre.
  memory.c = {};
  for (let m = 300; m < 400; m += 5) look(19.7, m);
  for (const [m, t] of [
    [400, 20.1],
    [405, 20.2],
    [410, 20],
    [415, 19.8],
    [420, 19.6],
  ])
    assert.equal(look(t, m), undefined);
  assert.equal(look(19.1, 425).by, 'chute');
  pane.shut = true;
  assert.equal(look(15, 430), undefined);
  const kept = normalizeHouse({ rooms: [room], items: [pane] }).items[0];
  assert.equal(kept.shut, true);
});

test('humidité lue seulement sur le capteur de température', async () => {
  const { indexDevices } = await import('../src/lectures.js');
  const { drawThermostat } = await import('../src/thermostat.js');
  const f = (selector, category, last_value) => ({
    selector,
    category,
    type: 'decimal',
    last_value,
  });
  const devices = [
    { name: 'A', features: [f('ta', 'temperature-sensor', 18.7), f('ha', 'humidity-sensor', 60)] },
    { name: 'B', features: [f('tb', 'temperature-sensor', 19)] },
  ];
  const { features } = indexDevices(devices);
  assert.equal(features.ta.humidity, 60);
  assert.equal(features.tb.humidity, null);
  const seen = {
    name: '<b>',
    t: 18.7,
    target: 19,
    mode: 'Confort',
    state: { on: true, label: 'Chauffe' },
  };
  assert.match(drawThermostat({ ...seen, humidity: { v: 60 } }), /18,7 °C.*60 %/);
  const none = drawThermostat({ ...seen, t: null, target: null, humidity: null });
  assert.ok(!/ %|NaN|undefined|<b>/.test(none));
});

test('puissance en ce moment : partagée, éteinte, ancienne ou inconnue', async () => {
  const { powerNow } = await import('../src/widgets.js');
  const now = Date.now();
  const on = { real: true, realPower: 1400, readAt: now - MIN, changedAt: now - HOUR };
  assert.deepEqual(powerNow([on], now), { value: 1400, estimated: false, note: '' });
  assert.equal(powerNow([{ ...on, share: 0.5 }], now).value, 700);
  // Éteint : la mesure date d'avant l'arrêt. Mais un contacteur collé se voit.
  assert.equal(powerNow([{ ...on, real: false, changedAt: now }], now).value, 0);
  assert.equal(powerNow([{ ...on, real: false }], now).value, 1400);
  assert.match(powerNow([{ ...on, readAt: now - 40 * MIN }], now).note, /il y a 40 min/);
  assert.equal(powerNow([{ ...on, realPower: null }], now).value, null);
  assert.equal(powerNow([{ real: null, realPower: null }], now).value, null);
  // Vient de s'allumer ou de s'éteindre : estimé, le temps que le disjoncteur mesure.
  const fresh = {
    real: true,
    realPower: 0,
    power: 1050,
    readAt: now - 2 * MIN,
    changedAt: now - MIN,
  };
  const { value, estimated, note } = powerNow([fresh], now);
  assert.deepEqual([value, estimated], [1050, true]);
  assert.match(note, /estimée/);
  assert.equal(powerNow([{ ...fresh, realPower: 990, readAt: now }], now).estimated, false);
  const off = { ...fresh, real: false, realPower: 1050 };
  assert.deepEqual([powerNow([off], now).value, powerNow([off], now).estimated], [0, true]);
  // Toujours aucune mesure après un quart d'heure : on le dit au lieu de garder l'estimation.
  const lost = powerNow([{ ...fresh, readAt: now - HOUR, changedAt: now - 20 * MIN }], now);
  assert.equal(lost.value, null);
  assert.match(lost.note, /aucune mesure/);
});

test('humidité estimée : air de la voisine ramené à la température de la pièce, salle de bain en dernier', async () => {
  const { humidities } = await import('../src/maison.js');
  const house = maison();
  const temps = { salon: { t: 20 }, cuisine: { t: 17, estimated: true }, chambre: { t: 20 } };
  const out = humidities(house, temps, { salon: 50 });
  assert.deepEqual(out.salon, { v: 50, estimated: false });
  assert.equal(out.cuisine.from, 'Salon');
  // 50 % à 20 °C donnent environ 60 % à 17 °C.
  assert.ok(out.cuisine.v > 59 && out.cuisine.v < 62, String(out.cuisine.v));
  assert.equal(Math.round(out.chambre.v), 50);
  assert.equal(humidities(house, temps, {}).cuisine, null);
  assert.equal(humidities(house, { ...temps, cuisine: { t: null } }, { salon: 50 }).cuisine, null);
  assert.equal(humidities(house, { ...temps, cuisine: { t: 5 } }, { salon: 90 }).cuisine.v, 99);
  house.rooms.find((r) => r.id === 'cuisine').types = ['bath'];
  const both = humidities(house, temps, { cuisine: 90, chambre: 45 });
  assert.equal(both.salon.from, 'Chambre');
  // Deux voisines sèches : entre les deux.
  house.rooms.find((r) => r.id === 'cuisine').types = ['other'];
  const mixed = humidities(house, { ...temps, cuisine: { t: 20 } }, { cuisine: 60, chambre: 40 });
  assert.ok(mixed.salon.v > 45 && mixed.salon.v < 60, String(mixed.salon.v));
  assert.equal(mixed.salon.from, 'Cuisine et Chambre');
});

test('pile et signal du capteur : lus sur le même appareil, rouges si faibles, absents sinon', async () => {
  const { indexDevices } = await import('../src/lectures.js');
  const { drawThermostat } = await import('../src/thermostat.js');
  const f = (selector, category, type, last_value, over) => ({
    selector,
    category,
    type,
    last_value,
    ...over,
  });
  const { features } = indexDevices([
    {
      name: 'A',
      features: [
        f('ta', 'temperature-sensor', 'decimal', 18),
        f('ba', 'battery', 'integer', 83),
        f('sa', 'signal', 'integer', 1, { min: 0, max: 5 }),
      ],
    },
    {
      name: 'B',
      features: [
        f('tb', 'temperature-sensor', 'decimal', 18),
        f('bb', 'battery-low', 'binary', 1),
        f('sb', 'signal', 'integer', 80, { min: 0, max: 100 }),
      ],
    },
    { name: 'C', features: [f('tc', 'temperature-sensor', 'decimal', 18)] },
  ]);
  assert.deepEqual(features.ta.health, { battery: 83, low: false, signal: 1 });
  assert.deepEqual(features.tb.health, { battery: null, low: true, signal: 4 });
  assert.deepEqual(features.tc.health, { battery: null, low: false, signal: null });
  const base = {
    name: 'A',
    t: 18,
    target: 19,
    mode: 'Confort',
    state: { on: false, label: 'Éteint' },
  };
  const red = (health) => (drawThermostat({ ...base, health }).match(/#e5484d/g) ?? []).length;
  assert.match(drawThermostat({ ...base, health: features.ta.health }), /83 %/);
  assert.ok(red(features.ta.health) > 0);
  assert.equal(red({ battery: 83, low: false, signal: 4 }), 0);
  const lost = { battery: 0, low: true, signal: null, lost: 'muet 9 j' };
  assert.match(drawThermostat({ ...base, health: lost }), /muet 9 j.*0 %/);
  assert.equal(
    drawThermostat({ ...base, health: features.tc.health }),
    drawThermostat({ ...base, health: null }),
  );
});

test('pièce ouverte sans capteur : la puissance, la taille et le salon qui tient seul comptent', () => {
  const rect = (id, x, w, h) => ({
    id,
    l: 0,
    name: id,
    x,
    y: 0,
    w,
    h,
    t: [19, 17, 17, 16, 7],
    types: ['other'],
  });
  const plan = (w) =>
    normalizeHouse({
      levels: ['RDC'],
      rooms: [rect('salon', 0, 6, 5), rect('cuisine', 6, w, 3)],
      items: [{ id: 'baie', k: 'open', l: 0, x: 6, y: 1.5, v: 1 }],
    });
  const guess = (over = {}, w = 3.5) => {
    const house = plan(w);
    const input = { measured: { salon: 17 }, outside: 6, heats: { cuisine: 2, salon: 1.5 } };
    return estimate(house, house.rooms[1], { ...input, ...over }).t;
  };
  const powers = { cuisine: 725, salon: 1200 };
  // Sans puissance connue, rien ne change.
  assert.ok(Math.abs(guess() - (17 - 0.5 + 2 * 0.65)) < 0.01);
  assert.ok(guess({ powers: { ...powers, cuisine: 1500 } }) > guess({ powers }) + 0.5);
  assert.ok(guess({ powers }) > guess({ powers }, 7) + 0.1);
  // Le salon tient 17 °C sans chauffer alors que la cuisine chauffe : elle l'aide, donc elle est plus chaude.
  const alone = { powers, heats: { cuisine: 2, salon: 0 } };
  assert.ok(guess(alone) > guess({ powers }) + 0.2);
  assert.ok(guess(alone) > 17.5 && guess(alone) < 19.5);
  // Cuisine éteinte : le salon qui ne chauffe pas ne prouve rien.
  const cold = (salon) => guess({ powers, heats: { cuisine: 0, salon } });
  assert.equal(cold(0), cold(1.5));
  assert.ok(cold(0) < 17);
});

test('onglet Apprentissage : écarts, effet du chauffage et nombre de mesures', () => {
  const house = maison();
  const cuisine = house.rooms[1];
  assert.deepEqual(lessonOf(house, cuisine, {}), { count: 0, links: [], warms: null, than: null });
  // Chauffe moyenne 0,5 h, écart moyen -0,5 °C, effet 1 °C par heure de chauffe.
  const pair = { v: -0.5, n: 400, m: 1008, s: [0.5, -0.5, 0.5, 0] };
  const full = lessonOf(house, cuisine, { 'cuisine>salon': pair });
  assert.equal(full.count, 1008);
  assert.deepEqual(full.links, [{ name: 'Salon', gap: -1 }]);
  assert.ok(Math.abs(full.warms - 0.85) < 0.01 && full.than === 'Salon');
  // Chauffage qui n'a pas assez changé : son effet n'est pas encore montré.
  const flat = { ...pair, s: [0.5, -0.5, 0.25, -0.25] };
  assert.equal(lessonOf(house, cuisine, { 'cuisine>salon': flat }).warms, null);
  assert.ok(trustOf(1008) === 1 && trustOf(0) === 0 && Math.abs(trustOf(72) - 0.54) < 1e-9);
});

test('coût : prix de chaque heure, historique sans prix, prix corrigé ou changé à une date', () => {
  const config = normalizeConfig({
    contract: 'hc',
    off_peak: '01:00-06:00',
    price_hc: 0.1,
    price_hp: 0.2,
  });
  const ranges = config.ranges;
  const start = at('2026-12-30T05:00');
  const circuits = { p: { on: true, power: 1000, items: ['a'] } };
  const use = emptyUse();
  const run = (cost) => {
    for (let m = 0; m <= 120; m += 5)
      countUse(use, circuits, { ranges, cost, now: start + m * MIN, watts: () => 0 });
  };
  const end = start + 2 * HOUR;
  const today = () => {
    const { cost, costHc, costHp } = useOf(use, circuits, ['a'], end).today;
    return [cost, costHc, costHp].map((v) => v && Math.round(v * 1000) / 1000);
  };
  // Sans prix saisi : pas de coût, même à zéro.
  const none = normalizeConfig({ contract: 'hc', off_peak: '01:00-06:00' });
  run((t) => costAt(none, {}, t));
  use.past.p.left = 0; // historique relu : avant, aucun coût n'est montré
  assert.deepEqual(today(), [null, null, null]);
  // Prix saisis après coup, puis corrigés.
  priceUse(use, { ranges, cost: (t) => costAt(config, {}, t) });
  assert.deepEqual(today(), [0.3, 0.1, 0.2]);
  const fixed = { ...config, price_hp: 0.4 };
  priceUse(use, { ranges, cost: (t) => costAt(fixed, {}, t) });
  assert.deepEqual(today(), [0.3, 0.1, 0.2]);
  assert.notEqual(pricesSigned(fixed), pricesSigned(config));
  priceUse(use, { ranges, cost: (t) => costAt(fixed, {}, t), again: true });
  assert.deepEqual(today(), [0.5, 0.1, 0.4]);
  // Changement prévu le 31 : le 30 garde l'ancien prix, même recompté.
  const former = { until: '2026-12-31', contract: 'hc', prices: { price_hc: 0.1, price_hp: 0.2 } };
  priceUse(use, { ranges, cost: (t) => costAt(fixed, {}, t, former), again: true });
  assert.deepEqual(today(), [0.3, 0.1, 0.2]);
  assert.equal(costAt(fixed, {}, at('2026-12-31T12:00'), former), 0.4);
  // Tempo : une couleur inconnue n'a pas de prix, et l'ancien coût reste.
  const tempo = normalizeConfig({
    contract: 'tempo',
    ...Object.fromEntries(Object.keys(CONTRACTS.tempo.prices).map((k) => [k, 0.3])),
  });
  assert.equal(costAt(tempo, {}, end), null);
  assert.equal(costAt(tempo, { '2026-12-30': 'red' }, end), 0.3);
  priceUse(use, { ranges, cost: (t) => costAt(tempo, {}, t), again: true });
  assert.deepEqual(today(), [0.3, 0.1, 0.2]);
  assert.deepEqual(
    [money(0.214), money(0.214, '€', { long: true }), money(0.01, '€', { long: true })],
    ['21 ct', '21 centimes', '1 centime'],
  );
  assert.deepEqual(
    [money(1.5), money(0.999), money(123.4), money(0.2, '£'), money(null)],
    ['1,50 €', '1,00 €', '123 €', '20 p', ''],
  );
});

test('autre consommation : puissance de chaque demi-heure et moment le plus fort', () => {
  const noon = new Date('2027-01-15T12:00').getTime();
  const [whole, own] = [emptyUse(), emptyUse()];
  const count = (use, key, power, now) =>
    countUse(
      use,
      { [key]: { on: true, power, items: [key] } },
      {
        ranges: [],
        now,
        watts: () => 0,
        cost: () => null,
      },
    );
  // 1000 W de chauffage toute la matinée ; 300 W d'autres appareils, 2000 W de 10h à 10h30.
  for (let now = noon - 4 * 36e5; now <= noon; now += 5 * 6e4) {
    const hour = (now - 1 - new Date(noon).setHours(0, 0, 0, 0)) / 36e5;
    count(own, 'h', 1000, now);
    count(whole, 'm', 1000 + (hour >= 10 && hour < 10.5 ? 2000 : 300), now);
  }
  const use = { a: useOf(own, { h: { power: 0, items: ['a'] } }, ['a'], noon) };
  const house = { rooms: [{ id: 'a', name: 'Salon' }], wh: {} };
  const { rows } = houseRows({
    house,
    use,
    history: {},
    whole: { ...useOf(whole, { m: { power: 0, items: ['m'] } }, ['m'], noon), reading: false },
  });
  const { watts } = rows.at(-1).use;
  assert.deepEqual(
    [18, 20, 21, 30].map((i) => Math.round(watts[i])),
    [300, 2000, 300, 0],
  );
  const svg = drawHouseGraph('cadran', { rows, temps: [], ranges: [], now: noon });
  assert.match(svg, /au plus fort vers 10h00/);
});

test('appareil mesuré seulement : caché, il passe dans « Autre consommation » ; couleurs toutes différentes', () => {
  const part = (kwh, cost) => ({ hc: kwh, hp: 0, kwh, hours: 1, cost, costHc: cost, costHp: 0 });
  const of = (kwh, cost) => ({
    today: part(kwh, cost),
    week: part(kwh, cost),
    month: part(kwh, cost),
    days: [{ day: '2027-01-02', slots: {}, ...part(kwh, cost) }],
    dial: [],
    watts: [],
  });
  const rooms = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id }));
  // La pièce f n'a pas de chauffage ; pl2 n'a rien consommé : son prix n'est pas connu, il vaut zéro.
  const use = Object.fromEntries(['wh', 'a', 'b', 'c', 'd', 'e'].map((id) => [id, of(1, 0.2)]));
  Object.assign(use, { f: null, pl1: of(2, 0.4), pl2: of(0, null) });
  const rowsOf = (show, whole = of(10, 2)) =>
    houseRows({
      house: {
        rooms,
        wh: {},
        tanks: [],
        plugs: [
          { id: 'pl1', name: 'Ordinateur', show },
          { id: 'pl2', name: 'Frigo', show: true },
        ],
      },
      use,
      history: {},
      whole,
    }).rows;
  const total = (rows) => Math.round(rows.reduce((s, r) => s + r.use.today.kwh, 0) * 100) / 100;
  const [all, less] = [rowsOf(true), rowsOf(false)];
  const slots = all.filter((r) => !r.other).map((r) => r.slot % 8);
  assert.equal(new Set(slots).size, slots.length);
  assert.equal(all.find((r) => r.id === 'pl2').use.today.cost, 0);
  assert.ok(!less.some((r) => r.id === 'pl1'));
  assert.deepEqual([all.at(-1).use.today.kwh, less.at(-1).use.today.kwh], [2, 4]);
  assert.deepEqual([total(all), total(less)], [10, 10]);
  assert.deepEqual([total(rowsOf(true, null)), total(rowsOf(false, null))], [8, 6]);
});
