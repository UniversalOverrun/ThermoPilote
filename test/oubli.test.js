// Recommencer un apprentissage : seul ce qui est demandé est oublié, et le dernier oubli s'annule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnOffsets, learnRate } from '../src/apprentissage.js';
import { settling } from '../src/appoint.js';
import { forget, remember } from '../src/oubli.js';
import { at } from './aide.js';

const MIN = 60e3;
const now = at('2027-01-20T12:00');
const places = {
  rooms: [
    { id: 'a', heaters: ['ha'], sensors: [{ id: 'sa', t: 19 }] },
    { id: 'b', heaters: ['hb'], sensors: [] },
  ],
  people: ['alex', 'sam'],
  tanks: ['wh', 'w2'],
};
const room = (v) => ({ a: v, b: v });
const full = () => ({
  power: { ha: 1000, hb: 1500, wh: 2000, w2: 1200 },
  powerSeen: { ha: { at: 1 } },
  pauses: {},
  rates: room(2),
  climbs: room([[1, 2, 3]]),
  cooling: room(40),
  coasts: room({ v: 0.4, n: 4 }),
  coolRates: room(1),
  replay: room({ left: 2 }),
  offsets: {
    at: 5,
    v: { 'a>b': { v: 2 }, 'b>a': { v: -2 }, 'a>b|open': { v: 1 }, 'b>c': { v: 3 } },
  },
  ...Object.fromEntries(
    [
      ...['runs', 'coolings', 'climbing', 'others', 'nearby', 'windows', 'breaks'],
      ...['coasting', 'coolRuns'],
    ].map((k) => [k, room({ k })]),
  ),
  settling: {},
  water: { hours: 3, full: [1], short: 1, heatAt: 7, day: { used: 1 } },
  waters: { w2: { hours: 2, full: [2], heatAt: 8 } },
  habits: { since: 1, slots: { x: 1 } },
  people: { alex: { since: 1 }, sam: { since: 2 } },
  delay: { samples: [1] },
  history: room([1]),
  use: { days: 1 },
});
const cut = (target, over = {}) => {
  const memory = full();
  const kept = forget(memory, target, { ...places, ...over }, now);
  return { memory, kept };
};

test('capteur déplacé : ce qui dépend de l’endroit est oublié, et rien d’autre', () => {
  const { memory: m } = cut({ what: 'sensor', id: 'a' });
  assert.deepEqual(Object.keys(m.offsets.v), ['b>c']);
  for (const k of ['rates', 'climbs', 'cooling', 'runs', 'coolings', 'others', 'windows'])
    assert.deepEqual(Object.keys(m[k]), ['b'], k);
  assert.equal(m.replay.a.left, 0, 'l’historique d’avant n’est pas relu');
  assert.equal(m.replay.b.left, 2);
  const old = full();
  for (const k of ['power', 'water', 'waters', 'habits', 'people', 'history', 'use', 'delay'])
    assert.deepEqual(m[k], old[k], k);
  // Posé dans un air plus froid : rien n'est appris tant que la température bouge.
  const sees = (minutes, value) =>
    settling(m.settling, 'sa', { state: 'ok', value }, now + minutes * MIN);
  assert.equal(sees(5, 18.5), true);
  assert.equal(sees(40, 17.1), true);
  assert.equal(sees(65, 17.1), true);
  assert.equal(sees(71, 17.1), false);
});

test('chauffage changé, pièce, personne, chauffe-eau, maison : chacun sa part', () => {
  const heater = cut({ what: 'heater', id: 'a' }).memory;
  assert.equal(heater.power.ha, undefined);
  assert.equal(heater.rates.a, undefined);
  assert.equal(heater.cooling.a, 40);
  assert.equal(heater.offsets.v['a>b'].v, 2);

  const whole = cut({ what: 'room', id: 'a' }).memory;
  assert.deepEqual(whole.power, { hb: 1500, wh: 2000, w2: 1200 });
  assert.equal(whole.cooling.a, undefined);

  const person = cut({ what: 'person', id: 'alex' }).memory;
  assert.deepEqual(person.people, { alex: {}, sam: { since: 2 } });
  assert.equal(person.habits.since, 1);
  // Seule dans la maison : les habitudes de la maison sont les siennes.
  assert.deepEqual(cut({ what: 'person', id: 'alex' }, { people: ['alex'] }).memory.habits, {});

  const water = cut({ what: 'water', id: 'wh' }).memory;
  // L'eau déjà chaude aujourd'hui reste connue : elle n'est pas chauffée deux fois.
  assert.deepEqual(water.water, { heatAt: 7, day: { used: 1 } });
  assert.equal(water.power.wh, undefined);
  assert.equal(water.waters.w2.hours, 2);
  assert.deepEqual(cut({ what: 'water', id: 'w2' }).memory.waters.w2, { heatAt: 8 });

  const all = cut({ what: 'all' }).memory;
  for (const k of ['power', 'rates', 'cooling', 'climbs', 'habits', 'people', 'delay'])
    assert.deepEqual(all[k], {}, k);
  assert.deepEqual(all.offsets.v, {});
  assert.deepEqual(all.history, full().history);
});

test('annuler remet tout ce qui était appris, même après un redémarrage', () => {
  for (const target of [
    ...['sensor', 'heater', 'room'].map((what) => ({ what, id: 'a' })),
    { what: 'person', id: 'sam' },
    { what: 'habits' },
    { what: 'water', id: 'wh' },
    { what: 'all' },
  ]) {
    const { memory, kept } = cut(target);
    memory.rates.a = 9; // appris depuis
    const old = {
      ...full(),
      ...(['room', 'sensor', 'heater', 'all'].includes(target.what) ? {} : { rates: memory.rates }),
    };
    remember(memory, JSON.parse(JSON.stringify(kept)));
    for (const k of ['power', 'rates', 'climbs', 'cooling', 'offsets', 'water', 'waters', 'habits'])
      assert.deepEqual(memory[k], old[k], `${target.what} ${k}`);
    assert.deepEqual(memory.people, old.people);
    assert.deepEqual(memory.delay, old.delay);
  }
  assert.equal(cut({ what: 'room', id: 'zz' }).kept, null);
  assert.equal(cut({ what: 'person', id: '__proto__' }).kept, null);
  assert.equal(cut({ what: 'rates', id: 'a' }).kept, null);
});

test('après un capteur déplacé, le nouvel écart est juste dès les premières mesures', () => {
  const memory = { ...full(), offsets: {} };
  let t = now;
  const learn = (gap, n) => {
    for (let i = 0; i < n; i += 1)
      learnOffsets(memory.offsets, [['a', 'b']], { a: 18 + gap, b: 18 }, (t += 10 * MIN), {});
  };
  learn(2.3, 100);
  forget(memory, { what: 'sensor', id: 'a' }, places, t);
  learn(-1, 6);
  assert.ok(Math.abs(memory.offsets.v['a>b'].v + 1) < 0.01);
  learnRate(memory.rates, memory.runs, 'a', { heating: true, temperature: 18 }, t);
  learnRate(memory.rates, memory.runs, 'a', { heating: true, temperature: 19 }, t + 30 * MIN);
  assert.ok(memory.rates.a > 1, 'la vitesse repart de la valeur de départ');
});
