// Fil pilote, thermostat connecté, maison sans aucune mesure, mesure donnée par un autre appareil, appareils seulement
// mesurés. Une fausse maison chauffe et refroidit, et répond aux ordres comme Gladys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, maison } from './aide.js';
import { createObserver } from '../src/observateur.js';
import { watchUnheated } from '../src/defauts.js';
import { indexDevices } from '../src/lectures.js';
import { orderOf, readDrive } from '../src/reglables.js';
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';
import { keepKnown, refsOf } from '../src/partage.js';
import { WIDGETS } from '../src/widgets.js';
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
    if (path === '/api/v1/device') return json(devices());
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
    heater: (id) => observer.state().live.decision.heaters.find((h) => h.id === id),
  });
}
const near = (w, aim, gap = 0.9) => {
  for (const [room, t] of Object.entries(w.t))
    assert.ok(Math.abs(t - aim) <= gap, `${room} : ${t.toFixed(1)} au lieu de ${aim}`);
};

for (const kind of ['switch', 'pilot', 'target'])
  for (const kit of [{}, { power: true }, { meter: true }, { power: true, meter: true }])
    test(`${kind}, ${Object.keys(kit).join(' et ') || 'aucune mesure'} : les pièces chauffent, sans dépasser la limite`, async () => {
      const w = await home({ kinds: { h1: kind, h2: kind, h3: kind }, ...kit });
      await w.run(8 * 60);
      near(w, 19);
      // 4000 W moins la marge et ce qui est gardé : deux chauffages de 1500 W au plus.
      assert.ok(w.most <= 3000, `${w.most} W en même temps`);
      const last = w.sent.filter(([, , t]) => t > w.now - 2 * HOUR).length;
      assert.ok(last <= 30, `${last} ordres en deux heures`);
    });
