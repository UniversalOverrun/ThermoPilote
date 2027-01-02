import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createObserver } from '../src/observateur.js';
import { planOrders, realStates } from '../src/commande.js';
import { needsReset } from '../src/rearmement.js';
import { MIN } from '../src/temps.js';
import { drawHouse } from '../src/vue.js';
import { at, maison } from './aide.js';

const silent = { info() {}, warn() {}, error() {}, debug() {} };
const POWER = { 'c-salon': 1400, 'c-cuisine': 900, 'c-chambre': 1500, 'c-eau': 2300 };
const ROOM = { 'c-salon': 'salon', 'c-cuisine': 'cuisine', 'c-chambre': 'chambre' };

/**
 * Une fausse maison qui réagit : température, puissances lues toutes les 3 min, compteur en retard.
 * `lose(dev, on, t)` : cet ordre se perd-il ?
 */
async function vie({
  config = {},
  house = {},
  start = '2026-12-30T12:00',
  lose = () => false,
  mute = [],
  more = {},
}) {
  const WATTS = { ...POWER, ...more };
  const w = {
    now: new Date(start).getTime(),
    on: { 'c-salon': false, 'c-cuisine': false, 'c-chambre': false, 'c-eau': false },
    t: { salon: 16, cuisine: 16, chambre: 15 },
    other: 300,
    down: false,
    dead: {}, // contacteur allumé sans rien consommer : 'defaut' (guéri par une coupure) ou 'froid'
    mute,
    orders: [],
    changed: {},
    peak: 0,
    log: [],
  };
  const seen = { power: {}, at: w.now, meter: 300, meterAt: w.now };
  const f = (selector, category, type, last_value, at) => ({
    name: type,
    selector,
    category,
    type,
    last_value,
    read_only: false,
    last_value_changed: new Date(at).toISOString(),
  });
  const total = () =>
    w.other +
    Object.keys(WATTS).reduce((sum, d) => sum + (w.on[d] && !w.dead[d] ? WATTS[d] : 0), 0);
  const devices = () => [
    ...Object.entries(w.t).map(([room, t]) => ({
      name: room,
      selector: `d-${room}`,
      features: w.mute.includes(room)
        ? []
        : [f(`t-${room}`, 'temperature-sensor', 'decimal', t, w.now)],
    })),
    ...Object.keys(WATTS).map((dev) => ({
      name: dev,
      selector: `d-${dev}`,
      features: [
        f(dev, 'switch', 'binary', w.on[dev] ? 1 : 0, w.changed[dev] ?? w.now - 36e5),
        f(`p-${dev}`, 'switch', 'power', seen.power[dev] ?? 0, seen.at),
      ],
    })),
    {
      name: 'Compteur',
      selector: 'd-compteur',
      features: [f('compteur', 'energy-sensor', 'power', seen.meter, seen.meterAt)],
    },
    // Panneaux solaires : `w.sun(heure)` donne leur production, l'appareil dit l'échange avec le réseau.
    ...(w.sun
      ? [
          {
            name: 'Réseau',
            selector: 'd-reseau',
            features: [f('reseau', 'grid-sensor', 'power', seen.grid ?? 0, seen.gridAt ?? w.now)],
          },
        ]
      : []),
    ...(w.window
      ? [
          {
            name: 'Fenêtre',
            selector: 'd-fenetre',
            features: [f('fenetre', 'opening-sensor', 'binary', w.window.v, w.window.at)],
          },
        ]
      : []),
  ];
  const fetcher = async (url, { method, body }) => {
    const path = new URL(url).pathname;
    const reply = (value) => ({ ok: true, status: 200, json: async () => value });
    if (w.down) throw new Error('coupé');
    if (w.slow) await new Promise((r) => setTimeout(r, w.slow));
    if (path.endsWith('/login')) return reply({ access_token: 'j', firstname: 'x' });
    if (path.endsWith('/api_key')) return reply({ api_key: 'k', session_id: 's' });
    if (path.endsWith('/user')) return reply([]);
    if (path.endsWith('/aggregated_states')) return reply([]);
    const order = /device_feature\/(.+)\/value$/.exec(path);
    if (order) {
      assert.equal(method, 'POST');
      const dev = order[1];
      const on = JSON.parse(body).value === 1;
      w.orders.push({ at: w.now, dev, on });
      if (!lose(dev, on, w) && w.on[dev] !== on) {
        if (on && w.dead[dev] === 'defaut' && w.now - w.changed[dev] >= 0.9 * MIN)
          delete w.dead[dev];
        w.on[dev] = on;
        w.changed[dev] = w.now;
        w.log.push({ at: w.now, dev, on });
      }
      w.peak = Math.max(w.peak, total());
      return reply({});
    }
    return reply(devices());
  };
  const data = {};
  const create = () =>
    createObserver({
      store: { read: async (k, d) => data[k] ?? d, write: async (k, v) => (data[k] = v) },
      base: 'http://gladys',
      fetcher,
      clock: () => w.now,
      log: silent,
    });
  const past = [];
  let observer = create();
  await observer.load();
  const settings = {
    control: true,
    off_peak_boost: false,
    max_power: 3500,
    margin: 200,
    wh_power_mode: 'man',
    wh_power: 2300,
    ...config,
  };
  await observer.setConfig(settings);
  await observer.link('a@b.c', 'x');
  await observer.setHouse(maison(house));
  w.run = async (minutes, each = () => {}) => {
    for (let i = 0; i < minutes * 2; i++) {
      w.now += MIN / 2;
      for (const [dev, room] of Object.entries(ROOM))
        w.t[room] += w.on[dev] && !w.dead[dev] ? 2 / 120 : -0.6 / 120;
      if (i % 6 === 0) {
        seen.at = w.now;
        for (const d of Object.keys(WATTS)) seen.power[d] = w.on[d] && !w.dead[d] ? WATTS[d] : 0;
      }
      past.push(total() + (w.noise ? (i * 7) % 23 : 0));
      // `w.lag` : âge de la valeur, en demi-minutes ; `w.every` : une valeur toutes les… demi-minutes.
      if (i % (w.every ?? 4) === 0)
        Object.assign(seen, { meter: past.at(-1 - (w.lag ?? 0)) ?? past[0], meterAt: w.now });
      if (w.sun && !w.blind && i % 2 === 0) {
        Object.assign(seen, { grid: total() - w.sun(w.now), gridAt: w.now });
        seen.meter = Math.max(0, seen.grid);
      }
      each(i);
      await observer.refresh();
      w.peak = Math.max(w.peak, total());
    }
  };
  w.glance = () => Object.assign(seen, { meter: total(), meterAt: w.now });
  // Redémarrage, comme après une mise à jour : tout vient des fichiers.
  w.restart = async () => {
    for (const key of Object.keys(data)) data[key] = JSON.parse(JSON.stringify(data[key]));
    observer = create();
    await observer.load();
    await observer.setConfig(settings);
    return observer;
  };
  w.files = data;
  return { w, observer, total, faults: () => observer.snapshot().live.faults.map((x) => x.text) };
}

test('deux jours de commande : puissance jamais dépassée, durées tenues, pièces chaudes', async () => {
  const { w, faults } = await vie({});
  await w.run(48 * 60);
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
  assert.ok(w.t.salon > 17.5 && w.t.chambre > 15.5, JSON.stringify(w.t));
  assert.ok(w.log.some((l) => l.dev === 'c-eau' && l.on));
  const last = {};
  for (const l of w.log) {
    const before = last[l.dev];
    if (before && l.dev !== 'c-eau')
      assert.ok(l.at - before.at >= 4.5 * MIN, `${l.dev} : ${(l.at - before.at) / MIN} min`);
    last[l.dev] = l;
  }
  // Chaque ordre envoyé change vraiment quelque chose : rien n'est répété pour rien.
  assert.equal(w.orders.length, w.log.length);
  assert.deepEqual(faults(), []);
});

test('un arrêt perdu : rien ne s’allume à sa place, l’ordre est renvoyé puis signalé', async () => {
  let lost = false;
  const { w, observer, faults } = await vie({ lose: (dev, on) => lost && !on });
  await w.run(30);
  assert.ok(Object.values(w.on).some(Boolean));
  lost = true;
  await observer.setConfig({ ...observer.config, wh_mode: 'force' });
  await w.run(20);
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
  assert.equal(w.on['c-eau'], false);
  assert.ok(faults().some((t) => /ne répond pas à la demande d’arrêt/.test(t)));
  lost = false;
  await w.run(25);
  assert.equal(w.on['c-eau'], true);
  assert.ok(w.peak <= 3500);
  assert.ok(!faults().some((t) => /ne répond pas/.test(t)));
});

test('Gladys coupée : aucun ordre, puis la commande reprend seule', async () => {
  const { w, observer } = await vie({});
  await w.run(30);
  const count = w.orders.length;
  w.down = true;
  await w.run(60);
  assert.equal(w.orders.length, count);
  assert.match(observer.snapshot().error, /ne répond pas/);
  w.down = false;
  await w.run(60);
  assert.equal(observer.snapshot().error, null);
  assert.ok(w.orders.length > count);
  assert.ok(w.peak <= 3500);
});

test('capteurs absents un instant : ni alerte, ni chauffe courte, la dernière température sert encore', async () => {
  const { w, observer, faults } = await vie({});
  await w.run(20);
  const before = observer.snapshot().live.temps.salon.t;
  const orders = w.orders.length;
  w.mute = ['salon', 'cuisine', 'chambre'];
  await w.run(2, () => {
    const { salon } = observer.snapshot().live.temps;
    assert.ok(Math.abs(salon.t - before) < 1);
    assert.ok(!faults().some((t) => /aucune température/.test(t)));
  });
  w.mute = [];
  await w.run(1);
  assert.equal(observer.snapshot().live.temps.salon.estimated, undefined);
  assert.ok(w.orders.length - orders <= 2);
});

test('aucune température : jamais allumé sans fin, chauffe courte chaque heure et alerte', async () => {
  const { w, faults } = await vie({});
  w.mute = ['salon', 'cuisine', 'chambre'];
  w.on['c-salon'] = true;
  w.changed['c-salon'] = w.now;
  await w.run(5);
  const minutes = Object.fromEntries(Object.keys(ROOM).map((dev) => [dev, 0]));
  let longest = 0;
  let row = 0;
  await w.run(240, () => {
    for (const dev of Object.keys(ROOM)) if (w.on[dev]) minutes[dev] += 0.5;
    row = w.on['c-salon'] ? row + 0.5 : 0;
    longest = Math.max(longest, row);
  });
  assert.ok(longest <= 18, `${longest} min de suite`);
  for (const [dev, m] of Object.entries(minutes)) assert.ok(m >= 45 && m <= 80, `${dev} ${m} min`);
  assert.ok(w.peak <= 3500);
  assert.ok(faults().some((t) => /aucune température, même estimée/.test(t)));
});

test('été : tout est éteint et le reste, même rallumé par ailleurs ; l’autre commande est signalée', async () => {
  const { w, observer, faults } = await vie({});
  await w.run(20);
  await observer.setConfig({ ...observer.config, summer: true });
  await w.run(5);
  for (const dev of Object.keys(ROOM)) assert.equal(w.on[dev], false, dev);
  await w.run(40, (i) => {
    if (i % 20 === 0) {
      w.on['c-salon'] = true;
      w.changed['c-salon'] = w.now;
    }
  });
  assert.equal(w.on['c-salon'], false);
  assert.ok(faults().some((t) => /sans Thermopilote/.test(t)));
});

test('four allumé : les chauffages sont coupés, puis le chauffe-eau en dernier recours', async () => {
  const { w, observer, total } = await vie({ config: { wh_mode: 'force' } });
  await w.run(20);
  assert.equal(w.on['c-eau'], true);
  w.other = 2600;
  await w.run(25);
  assert.equal(w.on['c-eau'], false);
  assert.ok(total() <= 3500);
  assert.match(observer.snapshot().live.decision.water.wait, /En pause|Attend/);
  w.other = 300;
  await w.run(40);
  assert.equal(w.on['c-eau'], true);
});

test('commande décochée : plus aucun ordre', async () => {
  const { w, observer } = await vie({});
  await w.run(20);
  const count = w.orders.length;
  await observer.setConfig({ ...observer.config, control: false });
  await w.run(120);
  assert.equal(w.orders.length, count);
});

test('réglages effacés par la page de Gladys : la commande et l’été reviennent seuls', async () => {
  const saved = [];
  const data = {};
  const observer = createObserver({
    store: { read: async (k, d) => d, write: async (k, v) => (data[k] = v) },
    base: '',
    log: silent,
    saveConfig: async (change) => {
      saved.push(change);
    },
  });
  await observer.load();
  const labels = { control: { label: 'c' }, summer: { label: 's' }, max_power: { label: 'm' } };
  await observer.setConfig({ control: true, summer: true, max_power: 9000 });
  let before = observer.config;
  await observer.setConfig({});
  await observer.noteConfig(before, labels);
  assert.deepEqual(saved, [{ control: true, summer: true }]);
  // Décoché seul, à la main : on ne le remet pas.
  await observer.setConfig({ control: true, max_power: 9000 });
  before = observer.config;
  await observer.setConfig({ max_power: 9000 });
  await observer.noteConfig(before, labels);
  assert.equal(saved.length, 1);
});

test('page de Gladys aux valeurs par défaut, commande recochée à la main : les autres réglages sont proposés', async () => {
  const observer = createObserver({
    store: { read: async (k, d) => d, write: async () => {} },
    base: '',
    log: silent,
  });
  await observer.load();
  const labels = Object.fromEntries(
    ['control', 'look', 'max_power', 'margin', 'min_on', 'min_off'].map((k) => [k, { label: k }]),
  );
  const mine = { control: true, look: 'epure', max_power: 9000, min_on: 11, min_off: 12 };
  const pass = async (change) => {
    await observer.setConfig(mine);
    const before = observer.config;
    await observer.setConfig(change);
    await observer.noteConfig(before, labels);
    const { lost } = observer.snapshot();
    await observer.settleLost(false);
    return lost?.lines.length ?? 0;
  };
  assert.equal(await pass({ control: true }), 4);
  // Un ou deux réglages remis par défaut exprès : rien à proposer.
  assert.equal(await pass({ ...mine, look: undefined }), 0);
  assert.equal(await pass({ ...mine, min_on: undefined, min_off: undefined }), 0);
});

test('ordre en cours : il compte comme l’état réel, le temps d’être confirmé', () => {
  const now = Date.now();
  const house = maison();
  const readings = { h1: { on: false, changedAt: now - 60 * MIN } };
  const orders = {
    'c-salon': { want: true, ok: false, first: now - MIN, at: now - MIN, tries: 1 },
  };
  const s = realStates({ house, readings, orders, virtual: {}, now });
  assert.equal(s.h1.on, true);
  const old = realStates({ house, readings, orders, virtual: {}, now: now + 5 * MIN });
  assert.equal(old.h1.on, false);
  assert.equal(typeof planOrders, 'function');
});

test('cuisine sans capteur : elle chauffe pour de bon, et s’arrête aussi', async () => {
  // Même consigne la nuit ou non : l'essai ne dépend pas de l'heure où il est lancé.
  const rooms = maison().rooms.map((r) => ({ ...r, t: [19, 19, 19, 16, 7] }));
  for (const learned of [false, true]) {
    const { w } = await vie({
      config: { max_power: 9000 },
      house: { rooms },
      mute: learned ? [] : ['cuisine'],
    });
    // Écart appris avec un capteur qui marchait, ou jamais appris.
    if (learned) await w.run(60);
    w.mute = ['cuisine'];
    const from = learned ? w.now : 0;
    await w.run(10 * 60, () => {
      w.t.salon = 19.1;
    });
    const runs = w.log.filter((l) => l.dev === 'c-cuisine' && l.at >= from);
    const lengths = runs.flatMap((l, i) => (!l.on && i ? [(l.at - runs[i - 1].at) / MIN] : []));
    assert.ok(lengths.length >= 2, `appris ${learned} : ${JSON.stringify(runs)}`);
    assert.ok(Math.min(...lengths) >= 10, `appris ${learned} : ${lengths.join()}`);
  }
});

test('fenêtre : vue tout de suite, coupée après le délai choisi, sans clignoter', async () => {
  const items = [
    ...maison().items,
    { id: 'f1', k: 'window', l: 0, x: 0, y: 2, v: 1, dev: 'fenetre' },
  ];
  const { w, observer } = await vie({ config: { max_power: 9000 }, house: { items } });
  const move = (v) => (w.window = { v, at: w.now });
  move(1);
  await w.run(20);
  assert.equal(w.on['c-salon'], true);
  // Traversée en 3 secondes : rien ne se passe.
  move(0);
  await observer.peek();
  assert.equal(w.on['c-salon'], true);
  w.now += 3000;
  move(1);
  await observer.peek();
  assert.equal(w.on['c-salon'], true);
  // Ouverte pour de bon : coupée au bout de 5 secondes, même en marche depuis peu.
  move(0);
  await observer.peek();
  w.now += 4000;
  await observer.refresh();
  assert.equal(w.on['c-salon'], true);
  w.now += 1000;
  await observer.refresh();
  assert.equal(w.on['c-salon'], false);
  assert.equal(w.on['c-cuisine'], true);
  // Refermée aussitôt : le radiateur se repose d'abord.
  move(1);
  const count = w.log.length;
  await observer.peek();
  await w.run(3);
  assert.equal(w.log.slice(count).filter((l) => l.dev === 'c-salon').length, 0);
  await w.run(5);
  assert.equal(w.on['c-salon'], true);
  // Délai choisi : 2 minutes.
  await observer.setConfig({ ...observer.config, window_delay: 120 });
  move(0);
  await w.run(1.5);
  assert.equal(w.on['c-salon'], true);
  await w.run(1);
  assert.equal(w.on['c-salon'], false);
});

test('arrêt forcé : éteint tout de suite, jamais rallumé, gardé après un redémarrage', async () => {
  const { w, observer } = await vie({ config: { max_power: 9000 } });
  await w.run(20);
  w.t.salon = 14;
  await w.run(20);
  assert.equal(w.on['c-salon'], true);
  assert.match(await observer.setStop('h1', true), /^Salon : arrêt forcé.*disjoncteur/);
  assert.equal(w.on['c-salon'], false); // sans attendre la durée minimale de marche
  const count = w.orders.filter((o) => o.dev === 'c-salon' && o.on).length;
  const other = await w.restart();
  // Hors-gel, page ouverte avant, mode de la pièce : rien ne le lève.
  w.t.salon = 3;
  await other.setHouse({ ...other.house, stops: {} });
  await other.setTemperature('salon', { t: 25, how: 'change' });
  await w.run(24 * 60);
  assert.equal(w.orders.filter((o) => o.dev === 'c-salon' && o.on).length, count);
  const { live } = other.snapshot();
  assert.deepEqual(live.faults, []); // pièce froide et 0 W : normal, pas d'alerte
  assert.equal(live.decision.heaters.find((h) => h.id === 'h1').forced, true);
  assert.ok(w.log.some((l) => l.dev === 'c-chambre' && l.on)); // les autres continuent
  await other.setStop('salon', false);
  await w.run(15);
  assert.equal(w.on['c-salon'], true);
});

test('arrêt forcé : rallumé par ailleurs, l’arrêt est renvoyé et signalé dès la première fois', async () => {
  const { w, observer, faults } = await vie({});
  await w.run(20);
  await observer.setStop('h3', true);
  await w.run(5);
  w.on['c-chambre'] = true;
  w.changed['c-chambre'] = w.now;
  await w.run(2);
  assert.equal(w.on['c-chambre'], false);
  assert.ok(
    faults().some((t) => /Chambre : rallumé sans Thermopilote pendant l’arrêt forcé/.test(t)),
  );
});

test('arrêt forcé non confirmé : signalé, et sa puissance ne bloque pas les autres', async () => {
  let lost = false;
  const { w, observer, faults } = await vie({ lose: (dev, on) => lost && dev === 'c-eau' && !on });
  await observer.setConfig({ ...observer.config, wh_mode: 'force' });
  await w.run(10);
  assert.equal(w.on['c-eau'], true);
  lost = true;
  await observer.setStop('wh', true);
  await w.run(10);
  assert.ok(
    faults().some((t) => /Chauffe-eau : arrêt forcé demandé, mais Gladys ne confirme pas/.test(t)),
  );
  assert.equal(observer.snapshot().live.decision.water.on, false); // la marche forcée ne passe pas
  assert.equal(observer.snapshot().live.decision.power.water, 0);
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
});

test('arrêt forcé d’un contacteur partagé : les deux pièces sont nommées', async () => {
  const items = maison().items.map((i) => (i.id === 'h2' ? { ...i, dev: 'c-salon' } : i));
  const { w, observer } = await vie({ house: { items } });
  await w.run(20);
  assert.match(await observer.setStop('h1', true), /^Salon et Cuisine \(2 chauffages\)/);
  await w.run(5);
  assert.equal(w.on['c-salon'], false);
  assert.deepEqual(Object.keys(observer.house.stops), ['c-salon']);
});

test('deux chauffe-eau : jamais ensemble si la puissance manque, chacun ses réglages', async () => {
  const tanks = [
    {
      id: 'wh2',
      name: 'Cumulus',
      dev: 'c-eau2',
      wh_power_mode: 'man',
      wh_power: 1800,
      wh_mode: 'force',
    },
  ];
  const { w, observer } = await vie({
    house: { tanks },
    more: { 'c-eau2': 1800 },
    config: { wh_mode: 'force' },
  });
  await w.run(60);
  assert.equal(w.on['c-eau'], true);
  assert.ok(!w.on['c-eau2']);
  assert.match(observer.snapshot().live.decision.waters[1].why, /pas assez de puissance/);
  await observer.setStop('wh', true);
  await w.run(20);
  assert.equal(w.on['c-eau'], false);
  assert.equal(w.on['c-eau2'], true); // la place libérée lui sert
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
  assert.ok(observer.snapshot().use.wh2.today.kwh > 0);
  // Assez de puissance pour les deux : ils chauffent ensemble.
  await observer.setStop('wh', false);
  await observer.setConfig({ ...observer.config, max_power: 6000 });
  await w.run(20);
  assert.ok(w.on['c-eau'] && w.on['c-eau2']);
  // Au-dessus de la limite : un seul est mis en pause, le dernier.
  w.other = 2500;
  await w.run(8);
  assert.equal(w.on['c-eau2'], false);
  assert.equal(w.on['c-eau'], true);
});

test('deux chauffe-eau et des heures creuses trop courtes : les pièces restent chaudes', async () => {
  const tanks = [{ id: 'wh2', name: 'Cumulus', dev: 'c-eau2' }];
  const { w } = await vie({
    house: { tanks },
    more: { 'c-eau': 2200, 'c-eau2': 2200 },
    start: '2026-12-30T20:00',
    config: {
      max_power: 6000,
      off_peak: '01:00-05:00',
      night: '00:00-00:01',
      wh_mode: 'hc',
      wh_time: 'man',
      wh_power: 2200,
    },
  });
  await w.run(5 * 60);
  const used = { 'c-eau': 0, 'c-eau2': 0 };
  await w.run(4 * 60, () => {
    for (const dev of Object.keys(used)) used[dev] += w.on[dev] ? 1 / 120 : 0;
    assert.ok(Math.min(...Object.values(w.t)) > 18.3, JSON.stringify(w.t));
  });
  assert.ok(used['c-eau'] > 2.5 && used['c-eau2'] > 2.3, JSON.stringify(used));
  assert.ok(w.peak <= 6000, `pic ${w.peak}`);
});

test('mise à jour avec un seul chauffe-eau : fichiers d’avant repris à l’identique', async () => {
  const abs = {
    on: true,
    d1: '2026-12-31',
    h1: '16:00',
    d2: '2027-01-01',
    h2: '12:00',
    how: 'auto',
  };
  const { w, observer: vieux } = await vie({ house: { abs }, start: '2026-12-31T13:00' });
  await w.run(60);
  await vieux.persist();
  await w.restart();
  // Les fichiers de la 0.1.20 ne connaissent ni les autres chauffe-eau, ni l'arrêt forcé.
  const { maison: plan, memoire } = w.files;
  delete plan.tanks;
  delete plan.stops;
  delete plan.wh.name;
  delete memoire.waters;
  const before = JSON.parse(JSON.stringify({ plan, water: memoire.water, power: memoire.power }));
  const orders = w.orders.length;
  const observer = await w.restart();
  const { house, live } = observer.snapshot();
  const { tanks, stops, ...same } = house;
  assert.deepEqual([tanks, stops], [[], {}]);
  assert.deepEqual({ ...same, wh: { dev: same.wh.dev } }, before.plan);
  assert.equal(live.decision.trip.back, new Date('2027-01-01T12:00').getTime());
  assert.equal(live.decision.waters.length, 1);
  assert.ok(w.orders.length - orders <= 1); // pas de rafale d'ordres au redémarrage
  await observer.persist();
  assert.deepEqual(w.files.memoire.water.full, before.water.full);
  assert.deepEqual(w.files.memoire.power, before.power);
  await w.run(5);
  assert.equal(observer.config.control, true);
});

test('départ bientôt, juste après une mise à jour : le chauffe-eau en marche s’arrête tout de suite', async () => {
  const abs = {
    on: true,
    d1: '2026-12-31',
    h1: '16:00',
    d2: '2027-01-01',
    h2: '12:00',
    how: 'auto',
  };
  const plain = { ...abs, on: false };
  const run = async (night) => {
    const { w, observer } = await vie({
      start: '2026-12-31T01:00',
      house: { abs: plain },
      config: { off_peak: '01:30-06:30, 13:30-15:30', max_power: 6000, wh_time: 'free' },
    });
    if (!night) await observer.setStop('wh', true);
    await w.run(13 * 60);
    if (!night) await observer.setStop('wh', false);
    await w.run(35); // 14h35
    assert.equal(w.on['c-eau'], true);
    // Fichiers de la version d'avant : l'heure des chauffes n'y est pas, sauf dans les graphiques.
    await observer.persist();
    for (const key of ['heatAt', 'heatBefore', 'heatRange']) delete w.files.memoire.water[key];
    w.files.maison.abs = abs;
    const again = await w.restart();
    w.now += MIN / 2;
    await again.refresh();
    return { w, water: again.snapshot().live.decision.water };
  };
  const { w, water } = await run(true);
  assert.match(water.why, /chauffera pendant l’absence/);
  assert.equal(w.on['c-eau'], false);
  assert.equal((await run(false)).water.on, true); // rien depuis 24 h : il chauffe
});

test('chauffe-eau arrêté puis relancé : il attend l’arrêt minimal, sa puissance reste réservée', async () => {
  const { w, observer } = await vie({});
  const mode = (wh_mode) => observer.setConfig({ ...observer.config, wh_mode });
  await mode('force');
  await w.run(20);
  assert.equal(w.on['c-eau'], true);
  await mode('off');
  await w.run(0.5);
  assert.equal(w.on['c-eau'], false);
  await mode('force');
  assert.match(observer.snapshot().live.decision.water.why, /Repos encore 5 min/);
  await w.run(4);
  assert.equal(w.on['c-eau'], false);
  await w.run(2);
  assert.equal(w.on['c-eau'], true);
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
});

/** Salon seul à chauffer, en défaut depuis avant que le réglage soit coché. */
async function enDefaut(kind, rule = {}) {
  const life = await vie({ config: { max_power: 9000 } });
  const { w, observer } = life;
  w.t.salon = 17;
  await w.run(6);
  w.dead['c-salon'] = kind;
  await w.run(45);
  const before = life.faults();
  w.log.length = 0;
  const on = (house) => ({
    ...house,
    items: house.items.map((i) => (i.dev === 'c-salon' ? { ...i, rs: true, ...rule } : i)),
  });
  await observer.setHouse(on(observer.snapshot().house), observer.snapshot().rev);
  return { ...life, before };
}
const cuts = (w) => w.log.filter((l) => l.dev === 'c-salon' && !l.on).length;

test('radiateur en défaut : courant coupé une minute, puis il repart', async () => {
  const { w, observer, faults, before } = await enDefaut('defaut');
  assert.ok(before.some((t) => /Salon : allumé, mais aucune puissance/.test(t)));
  await w.run(10);
  const [off, on] = w.log.filter((l) => l.dev === 'c-salon');
  assert.equal(off.on, false);
  assert.equal(on.on, true);
  const length = (on.at - off.at) / MIN;
  assert.ok(length >= 1 && length <= 2.5, `${length} min`);
  await w.run(10);
  assert.ok(!faults().some((t) => /Salon/.test(t)));
  const shot = observer.snapshot();
  assert.deepEqual(shot.resets['c-salon'], { cut: false, wins: 1 });
  assert.ok(shot.journal.some((j) => /essai 1 sur 3/.test(j.text)));
  assert.ok(shot.journal.some((j) => /chauffe de nouveau/.test(j.text)));
  assert.ok(w.peak <= 9000);
});

test('radiateur en panne : essais limités, puis alerte, et rien avant le lendemain', async () => {
  const { w, faults } = await enDefaut('froid', { rsn: 2 });
  await w.run(6 * 60);
  assert.equal(cuts(w), 2);
  assert.ok(faults().some((t) => /Salon : toujours aucune puissance après 2 coupures/.test(t)));
  await w.run(20 * 60);
  assert.ok(cuts(w) > 2);
});

test('réarmement : rien sans la case, ni redémarrage perdu, et bouton à la main', async () => {
  const none = await enDefaut('defaut', { rs: false });
  await none.w.run(60);
  assert.equal(cuts(none.w), 0);
  await none.observer.rearm('h1');
  await none.w.run(8);
  assert.equal(none.w.on['c-salon'], true);
  assert.equal(none.w.dead['c-salon'], undefined);
  await assert.rejects(none.observer.rearm('inconnu'), /Aucun contacteur/);
  await none.observer.setStop('salon', true);
  await assert.rejects(none.observer.rearm('h1'), /arrêt forcé/);
});

test('réarmement : un radiateur arrêté par son propre thermostat n’est pas coupé sans cesse', () => {
  const now = Date.now();
  const ask = (t, state) =>
    needsReset({
      state,
      rule: { minutes: 1, tries: 3 },
      reading: { on: true, power: 0 },
      zero: now - 40 * MIN,
      temp: { t },
      target: 19,
      eco: 17,
      now,
    });
  assert.equal(ask(18.7), false); // presque à la consigne
  assert.equal(ask(18.1), true);
  assert.equal(ask(18.1, { tries: 1, t: 18.1 }), false); // un essai n'a rien changé
  assert.equal(ask(17.5, { tries: 1, t: 18.1 }), true);
  assert.equal(ask(16.5, { tries: 3, t: 17 }), false);
  assert.equal(ask(null), false);
});

test('avec le seul fichier d’aide, on retrouve pourquoi un chauffage s’est coupé', async () => {
  const { w, observer } = await vie({});
  await observer.started('9.9.9');
  await observer.setConfig({ ...observer.config, min_on: 1 });
  await w.run(30);
  assert.ok(Object.values(w.on).some(Boolean));
  // Un four s'allume : la limite de puissance est dépassée.
  w.other = 3300;
  await w.run(10);
  observer.startExport('9.9.9', { kind: 'probleme', names: true });
  // Un second clic ne lance pas un second travail.
  assert.equal(observer.startExport('9.9.9', { kind: 'reglages' }).kind, 'probleme');
  while (observer.exportState.state === 'busy') await new Promise((r) => setTimeout(r, 5));
  const file = JSON.parse(observer.exported.join(''));
  const [at, text, why] = file.journal.findLast((j) => /^Commande : .+ éteint$/.test(j[1]));
  assert.ok(at > 0 && text);
  assert.match(why.why, /puissance dépassée/);
  assert.ok(why.meter > why.max, `${why.meter} W pour ${why.max} W`);
  assert.ok(why.limit <= why.max);
  assert.ok(why.t < why.aim, 'la pièce avait encore besoin de chauffer');
  const aims = file.year.flatMap((r) => Object.values(r.rooms).map((x) => x[2]));
  assert.ok(
    aims.some((x) => x > 10),
    'température visée dans les relevés',
  );
  assert.ok(file.journal.some((j) => /^Thermopilote démarré, version 9.9.9/.test(j[1])));
  assert.ok(file.journal.some((j) => /^Réglage : min_on : \d+ → 1$/.test(j[1])));
  assert.equal(file.about.zone, 'Europe/Paris');
});

test('relevés : un par quart d’heure, même si un réglage change souvent, et gardés à l’arrêt', async () => {
  const { w, observer } = await vie({});
  for (let i = 0; i < 12; i += 1) {
    await w.run(10);
    await observer.persist(); // comme après un réglage changé
  }
  await observer.close();
  const other = await w.restart();
  other.startExport('9.9.9', { kind: 'reglages' });
  while (other.exportState.state === 'busy') await new Promise((r) => setTimeout(r, 5));
  const { year } = JSON.parse(other.exported.join(''));
  const slots = year.map((r) => Math.floor(r.t / 9e5));
  const last = slots.at(-1);
  for (let slot = last - 6; slot <= last; slot += 1)
    assert.equal(slots.filter((x) => x === slot).length, 1, `relevé ${last - slot} avant la fin`);
});

test('chauffage d’appoint : rien n’est appris, et l’éteindre n’ouvre pas de fenêtre', async () => {
  const run = async (gain) => {
    const { w, observer } = await vie({
      config: { window_drop_mode: 'auto' },
      house: {
        items: [...maison().items, { id: 'passage', k: 'door', l: 0, x: 3, y: 5, v: 0 }],
      },
    });
    const learned = () => observer.snapshot().learned;
    const said = () => observer.journal.some((j) => /autre chose que son radiateur/.test(j.text));
    await w.run(6 * 60);
    assert.equal(said(), false, 'une journée normale n’est pas un appoint');
    const before = structuredClone(learned());
    await w.run(150, () => (w.t.chambre += gain / 120));
    const during = structuredClone(learned());
    const shown = observer.snapshot();
    let airing = false;
    await w.run(20, () => {
      w.t.chambre -= gain ? 4 / 120 : 0;
      airing ||= Boolean(observer.snapshot().live.windows.chambre);
    });
    return { said: said(), shown, before, during, airing, t: w.t.chambre };
  };
  const plain = await run(0);
  assert.equal(plain.said, false);
  assert.deepEqual(plain.shown.live.others, {});
  assert.doesNotMatch(drawHouse(plain.shown), /data-sign="other"/);
  const extra = await run(3.5);
  assert.deepEqual(Object.keys(extra.shown.live.others), ['chambre']);
  assert.equal(drawHouse(extra.shown, { names: 'cotes' }).match(/data-sign="other"/g).length, 1);
  assert.equal(extra.said, true);
  assert.equal(extra.airing, false);
  const pause = (run, when, id = 'chambre') => run[when].lessons.find((r) => r.id === id).pause;
  assert.equal(pause(plain, 'during'), null);
  assert.equal(pause(extra, 'during').why, 'chaleur');
  assert.equal(pause(extra, 'during').to, null);
  // Derrière la porte, une pièce moins chaude n'apprend rien non plus.
  assert.equal(pause(extra, 'during', 'salon').why, 'voisine');
  assert.equal(pause(extra, 'during', 'cuisine'), null);
  const watch = extra.during.lessons.find((r) => r.id === 'chambre').extra;
  assert.equal(watch.rise, 1);
  assert.ok(watch.now === null || watch.now >= 0);
  assert.ok(Math.abs((extra.during.rates.chambre ?? 0) - (extra.before.rates.chambre ?? 0)) < 0.3);
});

test('appoint à côté d’une pièce qui n’a encore jamais appris de chauffe : elle est en pause aussi', async () => {
  const { w, observer } = await vie({
    house: {
      items: [
        ...maison().items.filter((i) => i.dev !== 'c-salon'),
        { id: 'passage', k: 'door', l: 0, x: 3, y: 5, v: 0 },
      ],
    },
  });
  await w.run(6 * 60);
  await w.run(150, () => (w.t.chambre += 3.5 / 120));
  const salon = observer.snapshot().learned.lessons.find((r) => r.id === 'salon');
  assert.equal(salon.pause?.why, 'voisine');
  assert.equal(salon.pause.to, null);
});

test('capteur de retour, réchauffé par la main : ni écart faussé, ni fenêtre, et la pause est expliquée', async () => {
  const { w, observer } = await vie({ mute: ['cuisine'], config: { window_drop_mode: 'auto' } });
  await w.run(6 * 60);
  const lesson = () => observer.snapshot().learned.lessons.find((r) => r.id === 'cuisine');
  const real = w.t.cuisine;
  w.mute.length = 0;
  w.t.cuisine = real + 3;
  await w.run(1);
  assert.equal(lesson().pause?.why, 'capteur');
  await w.run(30, () => (w.t.cuisine -= 0.04));
  assert.equal(lesson().pause.to, null);
  assert.equal(observer.snapshot().live.windows.cuisine, undefined);
  assert.equal(lesson().count, 0, 'aucun écart appris');
  await w.run(180);
  assert.notEqual(lesson().pause.to, null);
  assert.ok(lesson().count > 0);
});

test('compteur rapide, lent, puis rapide : le retard suit, et la puissance n’est jamais dépassée', async () => {
  const { w, observer } = await vie({ house: {} });
  const delay = () => observer.snapshot().learned.delay;
  w.noise = true;
  // Par internet : une valeur par minute, vieille de 5 minutes.
  const slow = () => Object.assign(w, { every: 2, lag: 10 });
  const fast = () => Object.assign(w, { every: 1, lag: 0 });
  slow();
  await w.run(24 * 60);
  const old = delay();
  assert.ok(old >= 7, `lent : ${old}`);
  fast();
  await w.run(12);
  assert.equal(delay(), 5);
  await w.run(6 * 60);
  assert.ok(delay() <= 2, `rapide : ${delay()}`);
  // Il ralentit : l'attente remonte en deux minutes, sans attendre un nouvel essai.
  slow();
  await w.run(3);
  assert.ok(delay() >= 7, `redevenu lent : ${delay()}`);
  await w.run(12 * 60);
  fast();
  await w.run(6 * 60);
  assert.ok(delay() <= 2);
  assert.ok(w.peak <= 3500, `pic ${w.peak}`);
});

test('four allumé : le compteur est lu entre deux passages, et un chauffage est coupé tout de suite', async () => {
  const { w, observer, total } = await vie({});
  w.noise = true;
  Object.assign(w, { every: 1, lag: 0 });
  await w.run(6 * 60);
  assert.ok(observer.snapshot().learned.delay <= 2);
  // `w.glance` : le compteur envoie sa valeur, puis seule la petite lecture passe.
  w.other = 300 + 3500 - total() + 200;
  assert.ok(total() > 3500);
  const count = w.log.length;
  w.now += 5000;
  w.glance();
  await observer.peek();
  assert.ok(total() <= 3500, `${total()} W`);
  assert.ok(w.log.length > count);
  // La même valeur relue, ou une valeur sous la limite, ne relance rien.
  const orders = w.orders.length;
  w.now += 5000;
  await observer.peek();
  w.glance();
  await observer.peek();
  assert.equal(w.orders.length, orders);
});

const solar = (use, over = {}) =>
  vie({
    config: { sun_use: use, off_peak: '22:00-06:00', max_power: 6000, ...over },
    start: '2026-12-30T09:00',
  });
const noon = (peak) => (now) => {
  const hour = (now - at('2026-12-30T00:00')) / (60 * MIN);
  return hour > 10 && hour < 16 ? peak : 0;
};
const daylight = (w, dev) => w.log.filter((l) => l.dev === dev && l.at < at('2026-12-30T21:00'));

test('panneaux solaires : sans ce réglage, ou sans courant en trop, rien ne change', async () => {
  for (const [use, peak] of [
    ['off', 5000],
    ['both', 900],
  ]) {
    const { w, observer } = await solar(use);
    w.t = { salon: 19, cuisine: 19, chambre: 18 };
    w.sun = noon(peak);
    await w.run(4 * 60);
    assert.deepEqual(daylight(w, 'c-eau'), [], use);
    assert.ok(
      !Object.values(observer.snapshot().live.decision.rooms).some((r) => /panneaux/.test(r.why)),
    );
  }
});

test('panneaux solaires : l’eau chauffe avec le courant en trop, et s’arrête avec lui', async () => {
  const { w, observer } = await solar('water');
  w.t = { salon: 19, cuisine: 19, chambre: 18 };
  w.sun = noon(4500);
  await w.run(3 * 60);
  assert.equal(w.on['c-eau'], true);
  const { water } = observer.snapshot().live.decision;
  assert.equal(water.why, 'Courant en trop des panneaux solaires');
  // Un petit nuage ne l'éteint pas.
  w.sun = noon(0);
  await w.run(3);
  w.sun = noon(4500);
  await w.run(20);
  assert.equal(daylight(w, 'c-eau').length, 1);
  // Mesure muette : plus rien ne dit que le soleil est là.
  w.blind = true;
  await w.run(40);
  assert.equal(w.on['c-eau'], false);
});

test('panneaux solaires : eau chaude, le reste va à une seule pièce, et la nuit reste normale', async () => {
  const { w, observer } = await solar('both');
  w.t = { salon: 19, cuisine: 19, chambre: 18 };
  w.sun = noon(5500);
  await w.run(2 * 60);
  w.dead['c-eau'] = 'chaud';
  let most = 0;
  await w.run(3 * 60, () => {
    const { rooms } = observer.snapshot().live.decision;
    most = Math.max(most, Object.values(rooms).filter((r) => /panneaux/.test(r.why)).length);
  });
  assert.equal(most, 1);
  assert.equal(w.on['c-eau'], false);
  await w.run(5 * 60);
  const late = observer.snapshot().live.decision;
  assert.ok(!Object.values(late.rooms).some((r) => /panneaux/.test(r.why)));
  await w.run(11 * 60);
  assert.ok(w.log.some((l) => l.dev === 'c-eau' && l.on && l.at > at('2026-12-30T22:00')));
});

test('panneaux solaires : nuages toutes les quelques minutes, peu d’allumages', async () => {
  const { w } = await solar('both');
  w.t = { salon: 19, cuisine: 19, chambre: 18 };
  w.sun = (now) => noon(5000)(now) * (Math.floor(now / (4 * MIN)) % 2 ? 1 : 0.3);
  await w.run(8 * 60);
  const flips = daylight(w, 'c-eau').length;
  assert.ok(flips <= 12, `${flips} changements`);
});

test('carte : la température choisie est prise tout de suite, même si Gladys est lente, et l’ordre suit', async () => {
  const { w, observer } = await vie({});
  await w.run(90);
  const rooms = () => observer.snapshot().live.decision;
  const heater = () => rooms().heaters.find((h) => h.room === 'salon');
  const asked = w.orders.length;
  w.slow = 300;
  const start = Date.now();
  // Un passage est déjà en cours, avec l'ancienne température.
  const passing = observer.refresh(true);
  await observer.setTemperature('salon', { t: 24, how: 'change', soon: true });
  await observer.setTemperature('salon', { t: 5, how: 'change', soon: true });
  const said = Date.now() - start;
  assert.ok(said < 150, `réponse en ${said} ms`);
  assert.deepEqual([rooms().rooms.salon.hold.t, heater().target, heater().on], [5, 5, false]);
  await passing;
  assert.equal(heater().target, 5, 'le passage déjà en cours ne remet pas l’ancienne');
  await observer.setTemperature('salon', { t: 24, how: 'change', soon: true });
  await new Promise((r) => setTimeout(r, 1500));
  w.slow = 0;
  await w.run(20);
  assert.equal(heater().target, 24);
  assert.ok(
    w.orders.slice(asked).some((o) => o.on),
    'le contacteur reçoit son ordre',
  );
  assert.equal(w.files.memoire.holds.salon.t, 24);
});
