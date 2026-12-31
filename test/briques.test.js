import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, maison } from './aide.js';
import { hoursInside, inRanges, parseRanges, startForHours, HOUR, MIN } from '../src/temps.js';
import { estimate, neighbours, roomOf } from '../src/maison.js';
import {
  confirmPresence,
  habitsReady,
  learnPresence,
  nextArrival,
  readPeople,
} from '../src/presence.js';
import { learnOffsets, learnPower, learnRate, learnWater } from '../src/apprentissage.js';
import { indexDevices, readHeater, readMeter, readTemperature } from '../src/lectures.js';
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';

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
  const e = estimate(house, cuisine, { measured: { salon: 20 }, heatedRecently: true });
  assert.equal(e.from, 'Salon');
  assert.equal(e.t, 19.8);
  const appris = estimate(house, cuisine, {
    measured: { salon: 20 },
    offsets: { 'cuisine>salon': { v: -1.5, n: 9 } },
    heatedRecently: true,
  });
  assert.equal(appris.t, 18.5);
  assert.ok(appris.confidence > e.confidence);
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
  for (let i = 0; i <= 40; i += 1)
    learnRate(rates, runs, 's', { heating: true, temperature: 17 + (i / 60) * 2 }, now + i * MIN);
  assert.ok(Math.abs(rates.s - 2) < 0.2);
  const w = {};
  for (let i = 0; i <= 120; i += 1) learnWater(w, { on: true, power: 2300 }, now + i * MIN);
  for (let i = 121; i < 130; i += 1) learnWater(w, { on: true, power: 0 }, now + i * MIN);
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
  assert.equal(readTemperature(index, 't', now + 25 * 24 * HOUR, 12).days, 25);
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
  ]);
  assert.deepEqual(of(palier), [
    ['s', 'stairs'],
    ['c', 'wall'],
  ]);
  assert.equal(estimate(house, cuisine, { measured: { s: 20 } }).t, 19.5);
  assert.equal(estimate(house, palier, { measured: { s: 20, c: 15 } }).from, 'Salon');
  // Les étages ne sont pas toujours dessinés au même endroit : la pièce se choisit.
  stairs.to = 'c';
  assert.deepEqual(of(chambre)[0], ['s', 'stairs']);
  assert.equal(normalizeHouse({ items: [stairs] }).items[0].to, 'c');
});
