// Fil pilote, thermostat connecté, maison sans aucune mesure, mesure donnée par un autre appareil, appareils seulement
// mesurés. Une fausse maison chauffe et refroidit, et répond aux ordres comme Gladys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, maison } from './aide.js';
import { createObserver } from '../src/observateur.js';
import { watchUnheated } from '../src/defauts.js';
import { graphSvg } from '../src/dessins.js';
import { indexDevices } from '../src/lectures.js';
import { allowed, driveOf, orderOf, readDrive, valueFor } from '../src/reglables.js';
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';
import { keepKnown, refsOf } from '../src/partage.js';
import { roomFacts } from '../src/vue.js';
import { thermostatOf } from '../src/widgets.js';
import { HOUR, MIN } from '../src/temps.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const ROOMS = { h1: 'salon', h2: 'cuisine', h3: 'chambre' };
const WATTS = 1500;

/** `kinds` : { h1: 'switch' | 'pilot' | 'target', ... }. `power` : chaque chauffage mesure sa puissance. */
async function home({
  kinds,
  power = false,
  meter = false,
  state = false,
  settings = {},
  house = {},
  more = () => [],
  broken = [],
}) {
  const w = {
    now: at('2026-12-30T10:00'),
    t: { salon: 16, cuisine: 16.5, chambre: 17 },
    raw: {},
    since: {},
    sent: [],
    base: 300,
    most: 0,
    plug: 120,
  };
  for (const [id, kind] of Object.entries(kinds)) w.raw[id] = kind === 'target' ? 15 : 0;
  const limit = (id) => {
    const raw = w.raw[id];
    if (kinds[id] === 'switch') return raw ? 30 : 0;
    if (kinds[id] === 'target') return raw;
    return { 5: 22, 4: 20, 3: 21, 2: 17.5, 1: 7 }[raw] ?? 0;
  };
  const heats = (id) => w.t[ROOMS[id]] < limit(id);
  w.watts = () => Object.keys(kinds).reduce((s, id) => s + (heats(id) ? WATTS : 0), 0);
  const feature = (selector, category, type, last_value, extra = {}) => ({
    name: type,
    selector,
    category,
    type,
    last_value,
    read_only: false,
    last_value_changed: new Date(w.since[selector] ?? w.now).toISOString(),
    ...extra,
  });
  const own = {
    switch: (id) => feature(`c-${id}`, 'switch', 'binary', w.raw[id]),
    pilot: (id) => feature(`c-${id}`, 'heater', 'pilot-wire-mode', w.raw[id], { min: 0, max: 5 }),
    target: (id) =>
      feature(`c-${id}`, 'thermostat', 'target-temperature', w.raw[id], {
        min: 5,
        max: 30,
        unit: 'celsius',
      }),
  };
  const devices = () => [
    ...Object.entries(w.t).map(([room, t]) => ({
      name: `Capteur ${room}`,
      features: [feature(`t-${room}`, 'temperature-sensor', 'decimal', t, { read_only: true })],
    })),
    ...Object.entries(kinds).map(([id, kind]) => ({
      name: `Chauffage ${id}`,
      features: [
        own[kind](id),
        ...(power ? [feature(`p-${id}`, 'switch', 'power', heats(id) ? WATTS : 0)] : []),
        ...(state && kind === 'target'
          ? [feature(`o-${id}`, 'thermostat', 'operating-state', heats(id) ? 1 : 0)]
          : []),
      ],
    })),
    ...(meter
      ? [
          {
            name: 'Compteur',
            features: [feature('compteur', 'energy-sensor', 'power', w.base + w.watts())],
          },
        ]
      : []),
    ...more(w, feature),
  ];
  const json = (value) => ({
    ok: true,
    status: 200,
    json: async () => value,
    text: async () => JSON.stringify(value),
  });
  const fetcher = async (url, options = {}) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/login')) return json({ access_token: 'x', session_id: 's', role: 'admin' });
    if (path.endsWith('/api_key')) return json({ api_key: 'k', session_id: 's' });
    const order = path.match(/device_feature\/(.+)\/value$/);
    if (order && options.method === 'POST') {
      const { value } = JSON.parse(options.body);
      const id = order[1].slice(2);
      w.sent.push([order[1], value, w.now]);
      if (order[1].startsWith('c-') && !broken.includes(id)) {
        if (w.raw[id] !== value) w.since[order[1]] = w.now;
        w.raw[id] = value;
      }
      return json({ success: true });
    }
    if (path === '/api/v1/device') {
      // Gladys ne rend que les appareils demandés.
      const asked = new URL(url).searchParams.get('device_feature_selectors')?.split(',');
      const all = devices().map((d) => ({ ...d, selector: d.name }));
      return json(
        asked ? all.filter((d) => d.features.some((f) => asked.includes(f.selector))) : all,
      );
    }
    return json([]);
  };
  const data = {};
  const observer = createObserver({
    store: { read: async (k, d) => data[k] ?? d, write: async (k, v) => (data[k] = v) },
    base: 'http://gladys',
    fetcher,
    clock: () => w.now,
    log: silent,
  });
  await observer.load();
  await observer.setConfig({
    control: true,
    off_peak_boost: false,
    max_power: 4000,
    margin: 200,
    ...settings,
  });
  await observer.link('a@b.c', 'x');
  const plan = maison({ meter: meter ? 'compteur' : '', wh: { dev: '' }, people: [] });
  await observer.setHouse({
    ...plan,
    auto: false,
    manual: 'Confort',
    ...house,
    items: plan.items.map((i) =>
      i.k === 'heater' ? { ...i, dev: `c-${i.id}`, w: WATTS, ...house.each?.[i.id] } : i,
    ),
  });
  w.run = async (minutes, each = () => {}) => {
    for (let i = 0; i < minutes * 2; i++) {
      w.now += MIN / 2;
      for (const [id, room] of Object.entries(ROOMS))
        w.t[room] += (heats(id) ? 1.6 / 120 : 0) - ((w.t[room] - 5) * 0.03) / 120;
      await each(w);
      await observer.refresh(true);
      w.most = Math.max(w.most, w.watts());
    }
  };
  return Object.assign(w, {
    observer,
    heater: (id) => observer.snapshot().live.decision.heaters.find((h) => h.id === id),
  });
}
const near = (w, aim, gap = 0.9) => {
  for (const [room, t] of Object.entries(w.t))
    assert.ok(Math.abs(t - aim) <= gap, `${room} : ${t.toFixed(1)} au lieu de ${aim}`);
};

for (const kind of ['switch', 'pilot', 'target'])
  for (const kit of [{}, { power: true }, { meter: true }, { power: true, meter: true }])
    test(`${kind}, ${Object.keys(kit).join(' et ') || 'aucune mesure'} : les pièces chauffent, sans dépasser la limite`, async () => {
      const settings = { reserve_mode: 'man', reserve: 300 };
      const w = await home({ kinds: { h1: kind, h2: kind, h3: kind }, settings, ...kit });
      await w.run(8 * 60);
      near(w, 19);
      // 4000 W moins la marge et ce qui est gardé : deux chauffages de 1500 W au plus.
      assert.ok(w.most <= 3000, `${w.most} W en même temps`);
      const last = w.sent.filter(([, , t]) => t > w.now - 2 * HOUR).length;
      assert.ok(last <= 30, `${last} ordres en deux heures`);
    });

test('fil pilote réglé par le radiateur : Confort, Éco ou Hors-gel suivant la pièce, sans ordres répétés', async () => {
  const each = Object.fromEntries(Object.keys(ROOMS).map((id) => [id, { by: 'rad', lo: 'off' }]));
  const w = await home({
    kinds: { h1: 'pilot', h2: 'pilot', h3: 'pilot' },
    house: { each },
    settings: { max_power: 9000 },
  });
  await w.run(4 * 60);
  // « Confort » du radiateur est réglé à 22 °C dans cette fausse maison : il s'arrête tout seul, pas Thermopilote.
  assert.deepEqual(Object.values(w.raw), [5, 5, 5]);
  const { length } = w.sent;
  for (const room of Object.values(ROOMS))
    await w.observer.setMode(room, { mode: 'Éco', how: 'hours', hours: 12 });
  await w.run(6 * 60);
  for (const id of Object.keys(ROOMS))
    assert.ok([0, 2].includes(w.raw[id]), `${id} : ${w.raw[id]}`);
  assert.ok(Object.values(w.raw).includes(2));
  assert.ok(w.sent.length - length <= 12, `${w.sent.length - length} ordres`);
  assert.deepEqual(w.observer.snapshot().live.faults, []);
});

test('un réglage changé à la main sur le thermostat vaut jusqu’au prochain changement de mode', async () => {
  const w = await home({
    kinds: { h1: 'target', h2: 'target', h3: 'target' },
    power: true,
    settings: { max_power: 9000 },
  });
  await w.run(90);
  w.raw.h1 = 20.5;
  w.since['c-h1'] = w.now + 1;
  await w.run(10);
  const room = w.observer.snapshot().live.decision.rooms.salon;
  assert.equal(room.hold?.t, 20.5);
  assert.equal(w.raw.h1, 20.5);
  await w.observer.setTemperature('salon', { how: 'normal' });
  await w.run(5);
  assert.equal(w.raw.h1, 19);
});

test('mesure donnée par un autre appareil, ou refusée ; l’automatique reste par défaut', async () => {
  const more = (w, feature) => [
    { name: 'Pince', features: [feature('pince', 'energy-sensor', 'power', 1234)] },
  ];
  const w = await home({ kinds: { h1: 'switch', h2: 'switch' }, power: true, more });
  await w.run(1);
  assert.equal(w.heater('h1').realPower, 0);
  await w.observer.setHouse({ ...w.observer.house, gauges: { 'c-h1': 'pince', 'c-h2': 'none' } });
  await w.run(1);
  assert.equal(w.heater('h1').realPower, 1234);
  assert.equal(w.heater('h2').realPower, null);
  const devices = [{ name: 'A', features: [] }];
  assert.deepEqual(indexDevices(devices).choices.heater, []);
  // La mesure choisie a disparu de Gladys : aucune mesure, pas celle d'à côté.
  await w.observer.setHouse({ ...w.observer.house, gauges: { 'c-h1': 'partie' } });
  await w.run(1);
  assert.equal(w.heater('h1').realPower, null);
});

test('appareil seulement mesuré : compté dans la maison, jamais commandé', async () => {
  const more = (w, feature) => [
    {
      name: 'Ordinateur',
      features: [
        feature('pc-on', 'switch', 'binary', 1),
        feature('pc-w', 'switch', 'power', w.plug),
      ],
    },
  ];
  // Caché des statistiques, il reste compté dans la limite de puissance.
  const plugs = [{ id: 'pl1', name: 'Ordinateur', dev: 'pc-w', show: false }];
  const w = await home({ kinds: { h1: 'switch' }, more, house: { plugs } });
  w.plug = 400;
  await w.run(60);
  const { live } = w.observer.snapshot();
  assert.equal(live.plugs.pl1.power, 400);
  w.plug = 250; // relu à chaque passage, pas seulement à la lecture complète
  await w.run(1);
  const s = w.observer.snapshot();
  assert.equal(s.live.plugs.pl1.power, 250);
  assert.match(graphSvg(s, 'pl1', 'cadran'), />Marche aujourd’hui</);
  assert.ok(live.decision.power.other >= 400);
  assert.ok(w.sent.every(([dev]) => dev.startsWith('c-')));
});

test('sans compteur : la place gardée au reste de la maison se choisit', async () => {
  const limit = async (settings) => {
    const w = await home({ kinds: { h1: 'switch' }, settings });
    await w.run(1);
    return w.observer.snapshot().live.decision.power.limit;
  };
  // 1 500 W et la marge, dès 6 000 W ; le quart de la puissance au-dessous.
  assert.equal(await limit({ max_power: 6000 }), 4300);
  assert.equal(await limit({ max_power: 9000 }), 7300);
  assert.equal(await limit({ max_power: 4000 }), 2800);
  // Petit abonnement : le plus gros appareil (1 500 W) peut toujours démarrer, mais 500 W restent gardés.
  assert.equal(await limit({ max_power: 2200 }), 1500);
  assert.equal(await limit({ max_power: 1800 }), 1300);
  assert.equal(await limit({ reserve_mode: 'man', reserve: 1500 }), 2300);
  assert.equal(normalizeConfig({}).reserve_mode, 'auto');
});

test('petit abonnement sans compteur, avec un ordinateur : les chauffages démarrent, chacun son tour', async () => {
  const more = (w, feature) => [
    { name: 'Ordinateur', features: [feature('pc-w', 'switch', 'power', 200)] },
  ];
  const w = await home({
    kinds: { h1: 'switch', h2: 'switch', h3: 'switch' },
    more,
    settings: { max_power: 2400 },
    house: { plugs: [{ id: 'pl1', name: 'Ordinateur', dev: 'pc-w' }] },
  });
  await w.run(3 * 60);
  const started = new Set(w.sent.filter(([, value]) => value).map(([dev]) => dev));
  assert.equal(started.size, 3);
  assert.ok(w.most <= 1500, `${w.most} W`);
});

test('aucune mesure : un radiateur allumé des heures sans réchauffer la pièce est signalé', async () => {
  const w = await home({ kinds: { h1: 'switch', h2: 'switch', h3: 'switch' } });
  await w.run(5);
  assert.deepEqual(w.observer.snapshot().live.faults, []);
  const memory = {};
  let now = at('2026-12-30T10:00');
  for (let i = 0; i < 200; i++)
    watchUnheated(memory, { dev: 'a', on: true, t: 15, closed: true, now: (now += MIN) });
  assert.ok(memory.a.min >= 180);
  watchUnheated(memory, { dev: 'a', on: true, t: 15.4, closed: true, now: (now += MIN) });
  assert.equal(memory.a.min, 0);
  watchUnheated(memory, { dev: 'a', on: true, t: 15.4, closed: false, now: now + MIN });
  assert.equal(memory.a, undefined);
});

test('lecture et ordres : fil pilote, thermostat, degrés Fahrenheit, mode froid', () => {
  const target = { category: 'thermostat', type: 'target-temperature' };
  assert.equal(driveOf(target), 'target');
  assert.equal(driveOf({ ...target, read_only: true }), null);
  const index = { m: { value: 0 }, s: { value: 0 } };
  const read = (more) => readDrive({ drive: 'target', value: 20, min: 7, max: 28, ...more }, index);
  assert.equal(read({}).on, true);
  assert.equal(read({ value: 7 }).on, false);
  assert.equal(read({ value: null }).on, null);
  assert.deepEqual([read({ mode: 'm' }).on, read({ mode: 'm' }).modeDev], [false, 'm']);
  assert.equal(readDrive({ drive: 'target', value: 20, mode: 'm' }, { m: { value: 2 } }).on, null);
  assert.equal(read({ state: 's' }).idle, true);
  const us = read({ value: 68, min: 45, max: 86, unit: 'fahrenheit' });
  assert.equal(Math.round(us.raw), 20);
  const room = { t: [19, 17, 17, 16, 7] };
  const order = (reading, more) =>
    orderOf({ reading, item: {}, room, on: true, stop: false, target: 19.3, ...more });
  assert.equal(order(read({})), 19.5);
  assert.equal(order(read({}), { on: false }), 7);
  assert.equal(order(read({}), { target: 40 }), 28);
  assert.equal(valueFor({ on: true, set: 20, fahrenheit: true }), 68);
  assert.equal(valueFor({ on: true, set: null }), 1);
  const pilot = { drive: 'pilot' };
  const rad = (target) => order(pilot, { item: { by: 'rad' }, target });
  assert.deepEqual([rad(19), rad(17), rad(7)], [5, 2, 1]);
  assert.equal(order(pilot, { on: false, item: { lo: 'frost' } }), 1);
  assert.equal(order(pilot, { on: false, stop: true, item: { lo: 'eco' } }), 0);
  const eco = { drive: 'pilot', raw: 2, on: false };
  assert.equal(allowed(eco, { by: 'tp' }), false);
  assert.equal(allowed(eco, { by: 'rad' }), true);
  assert.equal(allowed(eco, { by: 'rad', lo: 'eco' }, { want: false, set: 2 }), false);
});

test('un thermostat assez chaud pour lui est « En pause », avec la flamme grise', async () => {
  const w = await home({ kinds: { h1: 'target' }, state: true, settings: { max_power: 9000 } });
  await w.run(5 * 60);
  w.t.salon = 21;
  await w.run(2);
  const s = {
    ...w.observer.snapshot(),
    config: w.observer.config,
    house: w.observer.house,
    now: w.now,
  };
  const room = s.house.rooms.find((r) => r.id === 'salon');
  assert.equal(roomFacts(s, room).flame, 'off');
  assert.equal(thermostatOf(s, room).state.label, 'En pause');
  w.t.salon = 17;
  await w.run(3);
  const cold = { ...s, ...w.observer.snapshot() };
  assert.equal(roomFacts(cold, room).flame, 'on');
  assert.equal(thermostatOf(cold, room).state.label, 'Chauffe');
});

test('plan enregistré, partagé et repris : mesures choisies et appareils mesurés', () => {
  const house = normalizeHouse({
    ...maison(),
    gauges: { 'c-salon': 'pince', 'c-cuisine': 'pince', 'c-chambre': 'none', 'c-eau': 'compteur' },
    plugs: [
      { id: 'pl1', name: 'Ordinateur', dev: 'pc' },
      { id: 'pl1', name: 'Deux fois', dev: 'x' },
    ],
  });
  // Une mesure ne sert qu'une fois, et jamais le compteur général.
  assert.deepEqual(house.gauges, { 'c-salon': 'pince', 'c-chambre': 'none' });
  assert.equal(house.plugs.length, 1);
  for (const ref of ['pince', 'pc', 'c-salon']) assert.ok(refsOf(house).includes(ref));
  assert.ok(!refsOf(house).includes('none'));
  const kept = keepKnown(house, new Set(['c-salon', 'pc', 'c-chambre']));
  const own = kept.house ?? kept;
  assert.deepEqual(own.gauges, { 'c-chambre': 'none' });
  assert.equal(own.plugs[0].dev, 'pc');
});
