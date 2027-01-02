// Exporter et importer, un an de relevés, et les défauts corrigés en 0.1.46.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { tripDone } from '../src/absence.js';
import { agree, calmRate, learnOffsets, offsetOf, rateOf } from '../src/apprentissage.js';
import { createArchive } from '../src/archive.js';
import { waterSlot } from '../src/ballon.js';
import { planOrders, trustPower } from '../src/commande.js';
import { decide } from '../src/decision.js';
import { createObserver } from '../src/observateur.js';
import { keepKnown, makeExport, mask, namesIn, readExport, readLearned } from '../src/partage.js';
import { readWindows } from '../src/fenetres.js';
import { neighbours } from '../src/maison.js';
import { offsetsNow, readDoors, withDoors } from '../src/portes.js';
import { HOUR, MIN } from '../src/temps.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const all = ['t-salon', 't-cuisine', 't-chambre', 'c-salon', 'c-cuisine', 'c-chambre', 'c-eau'];
const known = new Set([...all, 'compteur']);
const row = [1e12, 1.2, 0.8, ...Array(13).fill(null)];
const memory = () => ({
  power: { h1: 1400 },
  rates: { salon: 1.1 },
  cooling: { salon: 40 },
  coasts: { salon: { v: 0.4, n: 5 } },
  coolRates: { salon: 2 },
  season: { at: 1, t: 4, cool: false },
  climbs: { salon: [row] },
  offsets: { at: 5, v: { 'salon>chambre': { v: 0.5, n: 50, m: 50, s: [1, 2, 3, 4] } } },
  air: { at: 1, t: 4 },
  water: { hours: 2, outside: 6, full: [{ h: 2, need: 50, p: null }], day: { key: 1 } },
  waters: {},
  habits: { since: 1, slots: { '1-4': { p: 0.5, n: 3 } } },
  people: { a: { since: 2, slots: {} } },
  delay: { samples: [2, 3] },
});
const file = (over = {}) => ({
  ...makeExport({
    at: 1,
    version: '0.1.46',
    home: 'ici',
    house: maison(),
    config: config({ ui_password: 'tres-secret' }),
    memory: memory(),
  }),
  ...over,
});
const here = (over = {}) => ({ known, home: 'ici', house: maison(), config: config(), ...over });
const copy = (x) => JSON.parse(JSON.stringify(x));

test('export puis import : plan, réglages et tout l’apprentissage reviennent', () => {
  const sent = copy(file());
  assert.ok(!JSON.stringify(sent).includes('tres-secret'));
  const { house, learned, shown } = readExport(sent, here());
  assert.deepEqual(house, maison());
  const { day: _day, ...water } = memory().water;
  assert.deepEqual(learned, { ...memory(), water });
  assert.deepEqual([shown.same, shown.gone, shown.settings], [true, [], []]);
});

test('import : autre maison, aucune commande et les appareils inconnus sont à choisir', () => {
  const sent = file({ home: 'ailleurs' });
  sent.config.control = true;
  const {
    house,
    config: change,
    shown,
  } = readExport(sent, here({ known: new Set(['c-salon']), config: config({ control: true }) }));
  assert.equal(change.control, false);
  assert.equal(shown.control, true);
  assert.deepEqual(
    house.items.filter((i) => i.dev).map((i) => i.dev),
    ['c-salon'],
  );
  assert.equal(house.wh.dev, '');
  assert.ok(shown.gone.includes('Chauffage (Chambre)') && shown.gone.includes('Chauffe-eau'));
  // Un fichier de la même installation n'allume pas la commande tout seul.
  const own = file();
  own.config.control = true;
  assert.ok(!('control' in readExport(own, here()).config));
});

test('import : un fichier abîmé ou hostile est refusé ou nettoyé', () => {
  for (const bad of [
    null,
    [],
    'x',
    {},
    { kind: 'thermopilote' },
    file({ v: 2 }),
    file({ house: {} }),
  ])
    assert.throws(() => readExport(bad, here()), { status: 400 });
  const learned = readLearned(
    JSON.parse(
      '{"rates":{"salon":"vite","__proto__":3,"ok":2},"climbs":{"salon":[[1,2],"x",null]},"habits":[],"offsets":{"v":{"a>b":{"v":1}}},"air":{"t":"x"},"water":{"full":[{"h":null}],"outside":1e999},"autre":1}',
    ),
  );
  assert.deepEqual(learned.rates, { ok: 2 });
  assert.deepEqual(learned.climbs, { salon: [] });
  assert.deepEqual([learned.habits, learned.offsets, learned.air], [{}, { v: {} }, null]);
  assert.deepEqual(learned.water, { full: [] });
  assert.ok(!('autre' in learned));
  const sent = file();
  Object.assign(sent.config, { max_power: 1e9, look: 'rien', ui_password: 'pirate', min_on: 9 });
  const { config: change, shown } = readExport(sent, here());
  assert.ok(!('max_power' in change) && !('look' in change) && !('ui_password' in change));
  assert.equal(change.min_on, 9);
  assert.equal(shown.skipped, 2);
});

test('fichier pour un problème : noms, adresses, e-mails et position disparaissent', () => {
  const house = maison({ people: [{ id: 'a', name: 'Zoé', how: 'user', ref: 'zoe' }] });
  house.rooms[2].name = 'Chambre Léo';
  const sent = mask(
    {
      ...file({ house }),
      journal: [[1, 'chambre léo en Confort : Zoé est là, 192.168.1.20, z@x.fr']],
      live: { outside: { t: 4, rise: 5, set: 6 } },
    },
    { ...namesIn(house), 'Ancien Nom': 'Pièce' },
    { zoe: 'appareil-1' },
  );
  const text = JSON.stringify(sent);
  for (const name of ['Léo', 'léo', 'Zoé', 'zoe', '192.168', 'z@x', 'rise'])
    assert.ok(!text.includes(name), name);
  assert.equal(sent.journal[0][1], 'Pièce 3 en Confort : Personne 1 est là, [adresse], [e-mail]');
  // Il reste lisible par l'import, et garde le type des pièces.
  assert.equal(readExport(copy(sent), here()).shown.masked, true);
});

test('appareils inconnus : retirés partout, y compris présence et prix', () => {
  const house = maison({
    people: [{ id: 'a', name: 'A', how: 'device', ref: 'tel' }],
    rates: { price_hc: 'prix' },
  });
  const { house: clean, gone } = keepKnown(house, new Set());
  assert.ok(clean.items.every((i) => !i.dev) && !clean.meter && !clean.people[0].ref);
  assert.ok(gone.includes('Présence de A') && gone.includes('Compteur général'));
});

test('import qui ferait planter la décision : tout revient comme avant', async () => {
  const data = {};
  const device = (selector, category, type, last_value) => ({
    selector: `d-${selector}`,
    name: selector,
    features: [
      { selector, category, type, last_value, last_value_changed: new Date().toISOString() },
    ],
  });
  const devices = [device('t-salon', 'temperature-sensor', 'decimal', 18)];
  const fetcher = async (url) => ({
    ok: true,
    status: 200,
    json: async () =>
      url.endsWith('/login')
        ? { access_token: 'j', firstname: 'x' }
        : url.endsWith('/api_key')
          ? { api_key: 'k', session_id: 's' }
          : url.includes('/device') && !url.includes('aggregated')
            ? devices
            : [],
  });
  let broken = false;
  const observer = createObserver({
    store: { read: async (k, d) => data[k] ?? d, write: async (k, v) => (data[k] = v) },
    base: 'http://gladys',
    fetcher,
    log: silent,
    saveConfig: async (change) => {
      if (broken && change.min_on === 9) throw new Error('panne');
    },
  });
  await observer.load();
  await observer.setConfig({});
  await observer.link('a@b.c', 'x');
  await observer.setHouse(maison());
  const sent = copy(observer.exportSettings('0.1.46'));
  sent.house.rooms[0].name = 'Autre';
  sent.config.min_on = 9;
  broken = true;
  await assert.rejects(observer.importFile(sent, { apply: true }), { status: 400 });
  assert.equal(observer.house.rooms[0].name, 'Salon');
  broken = false;
  await observer.importFile(sent, { apply: true });
  assert.equal(observer.house.rooms[0].name, 'Autre');
  await observer.undoImport();
  assert.equal(observer.house.rooms[0].name, 'Salon');
});

test('un an de relevés : un fichier par mois, les plus vieux sont effacés', async () => {
  const files = {};
  const store = {
    read: async (k, d) => (files[k] ? copy(files[k]) : d),
    write: async (k, v) => (files[k] = copy(v)),
    remove: async (k) => delete files[k],
  };
  let archive = createArchive(store);
  for (let m = 0; m < 15; m += 1) {
    const now = new Date(2026, m, 10).getTime();
    await archive.add(now, { t: now }, [[now, `mois ${m}`]]);
    if (m === 7) archive = createArchive(store); // redémarrage
  }
  const { rows, events } = await archive.year(new Date(2027, 2, 11).getTime());
  assert.equal(rows.length, 13);
  assert.equal(events[0][1], 'mois 2');
  assert.ok(!files['releves-2026-01'] && files['releves-2026-03']);
});

test('absence : finie quand quelqu’un rentre, pas pour un simple passage', () => {
  const trip = { on: true, d1: '2026-12-29', h1: '08:00', d2: '2027-01-01', h2: '14:00' };
  const done = (now, since) => tripDone(trip, at(now), since && at(since));
  assert.equal(done('2027-01-01T15:31', '2027-01-01T15:31'), true);
  assert.equal(done('2027-01-01T13:00', '2027-01-01T12:50'), false);
  assert.equal(done('2027-01-01T13:25', '2027-01-01T12:50'), true);
  assert.equal(done('2026-12-30T13:25', '2026-12-30T10:00'), false); // passage en pleine absence
  assert.equal(done('2027-01-01T12:00', '2026-12-28T10:00'), false); // jamais parti
  assert.equal(done('2027-01-01T15:00', null), false);
  assert.equal(done('2027-01-01T17:00', null), true);
  assert.equal(tripDone({ ...trip, on: false }, at('2027-01-01T18:00'), 1), false);
});

test('chauffe-eau : retour passé et quelqu’un là, la prochaine chauffe a une vraie heure', () => {
  const given = entree({
    now: at('2027-01-01T17:10'),
    config: config({ off_peak: '00:30-05:30, 13:30-16:30', wh_time: 'auto' }),
  });
  given.house.abs = {
    ...given.house.abs,
    ...{ on: true, d1: '2026-12-29', h1: '08:00', d2: '2027-01-01', h2: '14:00' },
  };
  const { water } = decide(given);
  assert.ok(water.next > given.now, String(water.next));
});

test('ballon chaud : alimenté jusqu’au bout de la plage, sans prendre la place des chauffages', () => {
  const now = at('2026-12-30T15:30');
  const ranges = { off_peak: '00:30-05:30, 13:30-16:30', wh_time: 'auto', wh_use: 'evening' };
  const end = at('2026-12-30T16:30');
  const water = {
    run: end,
    day: { key: at('2026-12-30T13:30'), used: 1.6, hot: true },
    restAt: now,
  };
  const slot = waterSlot({ config: config(ranges), house: maison(), water, now });
  assert.deepEqual([slot.on, slot.run], [true, end]);
  const given = (max_power, real = true, changedAt = at('2026-12-30T13:30')) =>
    decide(
      entree({
        now,
        config: config({ ...ranges, max_power }),
        learned: { water },
        whReading: { on: real, power: 0, powerAt: now - MIN, changedAt },
      }),
    );
  assert.equal(given(9000).water.on, true);
  const tight = given(5000);
  assert.equal(tight.water.on, false);
  assert.deepEqual([tight.water.held, tight.water.run], [true, end]);
  assert.ok(tight.heaters.filter((h) => h.on).length >= 2, 'les chauffages passent d’abord');
  // Coupé il y a peu : il ne clignote pas.
  assert.equal(given(9000, false, now - 10 * MIN).water.on, false);
  assert.equal(given(9000, false, now - 40 * MIN).water.on, true);
});

test('contacteur : la puissance arrive avant son état, pas de fausse alerte', () => {
  const order = { want: true, first: 100 * MIN, at: 100 * MIN, ok: false, tries: 3, flips: [] };
  const late = { on: false, power: 960, powerAt: 101 * MIN, changedAt: 0 };
  trustPower(late, order);
  assert.deepEqual([late.on, late.changedAt], [true, order.first]);
  const off = { on: false, power: 960, powerAt: 99 * MIN, changedAt: 0 };
  trustPower(off, order);
  assert.equal(off.on, false);
  const faultsAt = (now) => {
    const decision = decide(
      entree({
        now,
        temps: { salon: { t: 12 }, cuisine: { t: 17 }, chambre: { t: 17 } },
        readings: { h1: { ...off, known: true } },
      }),
    );
    const { on } = decision.heaters.find((h) => h.id === 'h1');
    assert.equal(on, true, 'décision');
    const orders = { 'c-salon': { ...order } };
    return planOrders({
      house: maison(),
      config: config(),
      decision,
      meter: 0,
      orders,
      readAt: now,
      now,
    }).faults.filter((f) => f.key === 'ordre:h1').length;
  };
  assert.equal(faultsAt(103 * MIN), 0);
  assert.equal(faultsAt(106 * MIN), 1);
});

test('écarts entre pièces : jamais « plus froide » des deux côtés, même avec d’anciennes mesures', () => {
  const m = {};
  const pairs = [
    ['a', 'b'],
    ['b', 'a'],
  ];
  for (let i = 0; i < 300; i += 1) {
    const heats = { a: i % 3 ? 0 : 1, b: i % 4 ? 0 : 1 };
    learnOffsets(m, pairs, { a: 17.1 + heats.a, b: 17 + heats.b }, i * 10 * MIN, heats);
  }
  for (const v of Object.values(m.v)) v.k = 3; // appris avant la 0.1.43
  const gap = (x, y) => offsetOf(m.v[`${x}>${y}`], null, m.v[`${y}>${x}`]).offset;
  assert.ok(Math.abs(gap('a', 'b') + gap('b', 'a')) < 0.01);
  assert.ok(Math.abs(gap('a', 'b') - 0.1) < 0.1, String(gap('a', 'b')));
});

test('vitesse de chauffe : une demi-heure ne suffit pas à croire 4,4 °C par heure', () => {
  assert.ok(rateOf({ rise: 2.2, hours: 0.5 }) < 2);
  assert.ok(Math.abs(rateOf({ rise: 60, hours: 30 }) - 2) < 0.1);
  assert.ok(calmRate(4.4, 0) < 2);
  assert.deepEqual([calmRate(4.4, 12), calmRate(1.1, 0)], [4.4, 1.1]);
});

test('journal : une semaine, un mois pour les défauts', async () => {
  const now = Date.now();
  const line = (days, alert) => ({ at: now - days * 24 * HOUR, text: `${days}`, ...alert });
  const old = [line(1), line(6), line(8), line(20, { alert: true }), line(40, { alert: true })];
  const observer = createObserver({
    store: { read: async (k, d) => (k === 'journal' ? old : d), write: async () => {} },
    base: 'http://gladys',
    log: silent,
  });
  await observer.load();
  await observer.persist(now);
  assert.deepEqual(
    observer.journal.map((j) => j.text),
    ['1', '6', '20'],
  );
});

// ---------------------------------------------------------------- portes

const DOOR = { id: 'porte', k: 'door', l: 0, x: 6, y: 2, v: 1, dev: 'p1' };
const doorHouse = (over = {}) => {
  const house = maison();
  return maison({
    ...over,
    items: [...house.items.filter((i) => i.id !== 'porte'), DOOR],
  });
};
const indexOf = (value, since, over = {}) => ({
  features: { p1: { value, opening: true, since, at: since, alive: since, ...over } },
});

test('porte : ouverte seulement après 5 minutes, et sans capteur sûr comme avant', () => {
  const now = at('2026-12-30T03:00');
  const house = doorHouse();
  const open = (value, ago, over) =>
    readDoors({ house, index: indexOf(value, now - ago * MIN, over), now });
  assert.equal(open(0, 2).doors[0].open, false);
  assert.equal(open(0, 6).doors[0].open, true);
  assert.equal(open(1, 60).doors[0].open, false);
  const mute = open(0, 60, { battery: true });
  assert.deepEqual([mute.doors, mute.sensors[0].ok, mute.sensors[0].door], [[], false, true]);
  assert.deepEqual(readDoors({ house: maison(), index: indexOf(0, 0), now }).doors, []);
  const link = (doors) =>
    neighbours(withDoors(house, doors), house.rooms[0]).find((n) => n.room.id === 'cuisine').link;
  assert.deepEqual(
    [link([]), link(open(0, 6).doors), link(open(1, 6).doors)],
    ['door', 'passage', 'shut'],
  );
});

test('porte ouverte vers une pièce moins chauffée : moins de chauffage, jamais sous l’Éco', () => {
  const house = doorHouse();
  house.rooms[0].t = [21, 20, 17, 16, 7];
  house.rooms[1].t = [18, 17, 16, 15, 7];
  const given = (open, over = {}) =>
    decide(
      entree({
        house,
        now: at('2026-12-30T12:00'),
        temps: { salon: { t: 17.5 }, cuisine: { t: 17.2 }, chambre: { t: 17 } },
        doors: [{ id: 'porte', rooms: ['salon', 'cuisine'], open, since: 1 }],
        ...over,
      }),
    );
  const target = (d, id = 'h1') => d.heaters.find((h) => h.id === id).target;
  assert.equal(target(given(false)), 21);
  const open = given(true);
  assert.equal(target(open), 18);
  assert.equal(target(open, 'h2'), 18, 'la pièce la moins chauffée ne change pas');
  assert.match(open.rooms.salon.why, /Porte ouverte vers Cuisine : chauffage réduit$/);
  // Voisine froide et sans chauffage : la pièce s'arrête à son Éco.
  const cold = { ...house, items: house.items.filter((i) => i.id !== 'h2') };
  const low = given(true, { house: cold, temps: { salon: { t: 17.5 }, cuisine: { t: 12 } } });
  assert.equal(target(low), 17);
  // Prévenir seulement, ou température choisie à la main : rien ne baisse.
  const warn = given(true, { config: config({ off_peak_boost: false, door_mode: 'warn' }) });
  assert.equal(target(warn), 21);
  assert.deepEqual(warn.leaks, [{ id: 'salon', room: 'Salon', to: 'Cuisine' }]);
  const held = given(true, {
    holds: { salon: { t: 22, until: at('2026-12-30T14:00'), mode: null } },
  });
  assert.equal(target(held), 22);
});

test('porte : les écarts sont appris à part, ouverte et fermée', () => {
  const memory = {};
  const learn = (state, gap, from) => {
    for (let i = 0; i < 60; i += 1)
      learnOffsets(memory, [['a', 'b', state]], { a: 18 + gap, b: 18 }, from + i * 10 * MIN);
  };
  learn('open', 0.2, 0);
  learn('shut', 2, 1e9);
  const now = (open) => offsetsNow(memory.v, [{ rooms: ['a', 'b'], open }])['a>b'].v;
  assert.ok(Math.abs(now(true) - 0.2) < 0.01 && Math.abs(now(false) - 2) < 0.01);
});

test('porte vers dehors avec un capteur : comme une fenêtre', () => {
  const now = at('2026-12-30T12:00');
  const house = maison({ items: [{ ...DOOR, x: 0, y: 2 }] });
  const read = readWindows({
    house,
    index: indexOf(0, now - MIN),
    measured: { salon: 19 },
    memory: {},
    config: config(),
    now,
  });
  assert.equal(read.rooms.salon.why, 'Porte ouverte sur dehors');
});

test('écarts entre trois pièces : ils ne se contredisent jamais', () => {
  const ids = ['a', 'b', 'c'];
  const pairs = ids.flatMap((x) => ids.filter((y) => y !== x).map((y) => [x, y]));
  const m = {};
  for (let i = 0; i < 400; i += 1) {
    const hour = (i / 6) % 24;
    const heats = { a: hour > 16 ? 0.8 : 0.1, b: hour < 8 ? 0.6 : 0, c: i % 7 < 3 ? 0.5 : 0.1 };
    // La chauffe de « a » passe surtout chez « b » : chaque paire lui trouve un effet différent.
    const temps = { a: 17 + heats.a, b: 17.5 + heats.b + 0.7 * heats.a, c: 17.2 + heats.c };
    learnOffsets(m, pairs, temps, i * 10 * MIN, heats);
  }
  const lack = (v) => {
    const gap = (x, y) => offsetOf(v[`${x}>${y}`], null, v[`${y}>${x}`]).offset;
    assert.ok(Math.abs(gap('a', 'b') + gap('b', 'a')) < 1e-4);
    return Math.abs(gap('a', 'b') + gap('b', 'c') - gap('a', 'c'));
  };
  const old = Object.fromEntries(
    Object.entries(m.v).map(([k, { b: _b, ...x }]) => [k, { ...x, k: 0 }]),
  );
  assert.ok(lack(m.v) > 0.1);
  assert.ok(lack(agree(m.v)) < 1e-6);
  assert.ok(lack(agree(old, true)) < 1e-6);

  // Mesures complètes : l'estimation garde chaque paire. Une mesure porte ouverte ne change rien, ni deux pièces.
  assert.deepEqual(agree(m.v, true), m.v);
  const door = { ...m.v, 'a>b|open': m.v['b>c'] };
  assert.deepEqual(agree(door)['a>c'], agree(m.v)['a>c']);
  const two = { 'a>b': m.v['a>b'], 'b>a': m.v['b>a'] };
  assert.equal(agree(two), two);
  assert.deepEqual(agree(), {});
});
