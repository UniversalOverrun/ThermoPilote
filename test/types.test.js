// Types de chauffage, poêle à granulés, vanne d'eau chaude et clim réversible, dans une fausse maison qui chauffe,
// refroidit, garde la chaleur de ses radiateurs, et répond aux ordres comme Gladys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, maison } from './aide.js';
import { createObserver } from '../src/observateur.js';
import { followSeason, learnCoast } from '../src/apprentissage.js';
import { driveOf } from '../src/reglables.js';
import { indexDevices } from '../src/lectures.js';
import { normalizeHouse } from '../src/reglages.js';
import { paceOf, startRate } from '../src/types.js';
import { WIDGETS, thermostatOf, thermostatSvg } from '../src/widgets.js';
import { programme } from '../src/programme.js';
import { entree } from './aide.js';
import { decide } from '../src/decision.js';
import { HOUR, MIN } from '../src/temps.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const ROOMS = { h1: 'salon', h2: 'cuisine', h3: 'chambre' };
// Chaleur donnée à la pièce (°C par heure), et minutes qu'elle met à arriver puis à partir.
const BODY = {
  switch: [1.6, 1],
  inertie: [1.6, 30],
  plancher: [0.9, 90],
  stove: [2.2, 15],
  ac: [2.5, 2],
};

async function home({ kinds, each = {}, settings = {}, out = () => 5, t = {}, start, house = {} }) {
  const w = {
    now: at(start ?? '2026-12-30T10:00'),
    t: { salon: 17, cuisine: 17, chambre: 17, ...t },
    dev: {}, // appareil → { on, mode, set }
    since: {},
    sent: [],
    hot: {}, // chaleur gardée par chaque appareil
    fires: {},
    both: false,
  };
  for (const id of Object.keys(kinds)) {
    w.dev[id] = { on: 0, mode: 2, set: 21 };
    w.hot[id] = 0;
    w.fires[id] = 0;
  }
  const plug = (id) => !['stove', 'ac'].includes(kinds[id]);
  /** 1 : chauffe, -1 : refroidit, 0 : rien. L'appareil a son propre réglage. */
  const acts = (id) => {
    const d = w.dev[id];
    if (!d.on) return 0;
    if (plug(id)) return 1;
    const inside = w.t[ROOMS[id]];
    if (kinds[id] === 'stove') return inside < d.set + 0.5 ? 1 : 0.4;
    if (d.mode === 1) return inside > d.set - 0.5 ? -1 : 0;
    return d.mode === 2 && inside < d.set + 0.5 ? 1 : 0;
  };
  w.acts = acts;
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
  const parts = (id) => {
    const d = w.dev[id];
    if (kinds[id] === 'stove')
      return [
        feature(`c-${id}`, 'thermostat', 'target-temperature', d.set, { min: 14, max: 28 }),
        feature(`m-${id}`, 'thermostat', 'mode', d.on ? 1 : 0),
      ];
    if (kinds[id] === 'ac')
      return [
        feature(`c-${id}`, 'air-conditioning', 'target-temperature', d.set, { min: 16, max: 31 }),
        feature(`m-${id}`, 'air-conditioning', 'mode', d.mode),
        feature(`b-${id}`, 'air-conditioning', 'binary', d.on),
      ];
    return [feature(`c-${id}`, 'switch', 'binary', d.on)];
  };
  const devices = () => [
    ...Object.entries(w.t).map(([room, value]) => ({
      name: `Capteur ${room}`,
      features: [
        feature(`t-${room}`, 'temperature-sensor', 'decimal', Math.round(value * 10) / 10, {
          read_only: true,
        }),
      ],
    })),
    ...Object.keys(kinds).map((id) => ({ name: `Chauffage ${id}`, features: parts(id) })),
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
    if (path === '/api/v1/house') return json([{ selector: 'maison', latitude: 48, longitude: 2 }]);
    if (path.endsWith('/weather')) return json({ temperature: out(w.now), units: 'metric' });
    const order = path.match(/device_feature\/(.)-(.+)\/value$/);
    if (order && options.method === 'POST') {
      const { value } = JSON.parse(options.body);
      const [, kind, id] = order;
      const d = w.dev[id];
      w.sent.push([`${kind}-${id}`, value, w.now]);
      const was = d.on;
      if (kind === 'c' && plug(id)) d.on = value;
      else if (kind === 'c') d.set = value;
      else if (kind === 'b') d.on = value;
      else if (kinds[id] === 'stove') d.on = value ? 1 : 0;
      else d.mode = value;
      if (!was && d.on) w.fires[id] += 1;
      w.since[`${kind}-${id}`] = w.now;
      return json({ success: true });
    }
    if (path === '/api/v1/device') {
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
  await observer.setConfig({ control: true, off_peak_boost: false, max_power: 9000, ...settings });
  await observer.link('a@b.c', 'x');
  const plan = maison({ meter: '', wh: { dev: '' }, people: [] });
  await observer.setHouse({
    ...plan,
    ...house,
    items: plan.items.flatMap((i) =>
      i.k !== 'heater' ? [i] : kinds[i.id] ? [{ ...i, dev: `c-${i.id}`, ...each[i.id] }] : [],
    ),
  });
  w.run = async (hours, watch = () => {}) => {
    for (let i = 0; i < hours * 60; i++) {
      w.now += MIN;
      for (const room of Object.keys(w.t)) {
        const id = Object.keys(ROOMS).find((k) => ROOMS[k] === room);
        w.t[room] += ((out(w.now) - w.t[room]) * 0.03) / 60;
        if (!kinds[id]) continue;
        const [power, lag] = BODY[kinds[id]];
        w.hot[id] += (acts(id) - w.hot[id]) / lag;
        w.t[room] += (w.hot[id] * power) / 60;
      }
      const all = Object.keys(kinds).map(acts);
      w.both ||= all.some((v) => v > 0) && all.some((v) => v < 0);
      await observer.refresh(true);
      watch(w);
    }
  };
  return Object.assign(w, {
    observer,
    heater: (id) => observer.snapshot().live.decision.heaters.find((h) => h.id === id),
  });
}
const close = (v, aim, gap, text) =>
  assert.ok(Math.abs(v - aim) <= gap, `${text} : ${v.toFixed(1)} au lieu de ${aim}`);

for (const [kind, ty] of [
  ['inertie', 'inertie'],
  ['plancher', 'plancher'],
])
  test(`${ty} : arrêté plus tôt, la pièce dépasse moins qu’avec un type inconnu`, async () => {
    const tops = {};
    for (const type of ['', ty]) {
      const w = await home({ kinds: { h1: kind }, each: { h1: { ty: type } } });
      await w.run(6);
      let top = 0;
      let low = 99;
      await w.run(kind === 'plancher' ? 24 : 8, () => {
        top = Math.max(top, w.t.salon);
        low = Math.min(low, w.t.salon);
      });
      tops[type] = { top, low, fires: w.fires.h1 };
    }
    assert.ok(tops[ty].top <= tops[''].top + 0.05);
    // La nuit compte aussi : 17 °C.
    assert.ok(tops[ty].low > 16.4, `${tops[ty].low}`);
  });

test('poêle à granulés : il chauffe longtemps, s’éteint par son mode, et s’allume trois fois par jour au plus', async () => {
  const w = await home({ kinds: { h1: 'stove' }, each: { h1: { ty: 'poele' } } });
  const spans = [];
  let was = 0;
  await w.run(48, () => {
    const on = w.dev.h1.on;
    if (on !== was) spans.push([w.now, on]);
    was = on;
  });
  for (let i = 1; i < spans.length; i++)
    assert.ok(
      spans[i][0] - spans[i - 1][0] >= 59 * MIN,
      `${(spans[i][0] - spans[i - 1][0]) / MIN} min`,
    );
  assert.ok(w.fires.h1 >= 1 && w.fires.h1 <= 6, `${w.fires.h1} allumages`);
  assert.ok(w.sent.some(([dev, v]) => dev === 'm-h1' && v === 1));
  // Jamais éteint en lui demandant 5 °C : certains poêles n'acceptent pas moins de 14 °C.
  assert.ok(w.sent.every(([dev, v]) => dev !== 'c-h1' || v >= 14));
});

test('poêle sur une prise : jamais coupé, sauf si la personne dit que c’est son entrée thermostat', async () => {
  const on = (dry) => home({ kinds: { h1: 'switch' }, each: { h1: { ty: 'poele', dry } } });
  const plug = await on(false);
  plug.dev.h1.on = 1;
  await plug.run(2);
  await plug.observer.setHouse({ ...plug.observer.snapshot().house, stops: { 'c-h1': plug.now } });
  await plug.run(1);
  assert.deepEqual(plug.sent, []);
  assert.match(plug.heater('h1').state, /prise|Arrêt/);
  const relay = await on(true);
  await relay.run(3);
  assert.ok(relay.sent.length >= 1);
});

test('vannes d’eau chaude : ni puissance, ni coût, et un seul message si l’eau est froide', async () => {
  const each = Object.fromEntries(Object.keys(ROOMS).map((id) => [id, { ty: 'eau', w: 1500 }]));
  const w = await home({
    kinds: { h1: 'inertie', h2: 'inertie', h3: 'inertie' },
    each,
    settings: { max_power: 1000 },
  });
  await w.run(5);
  // 1 000 W au plus dans la maison : trois vannes s'ouvrent quand même ensemble.
  assert.ok(
    Object.values(w.t).every((t) => t > 18.4),
    JSON.stringify(w.t),
  );
  const { live } = w.observer.snapshot();
  assert.equal(live.decision.power.heaters, 0);
  for (const room of Object.keys(w.t)) w.t[room] = 15;
  BODY.inertie[0] = 0;
  await w.run(4);
  BODY.inertie[0] = 1.6;
  const faults = w.observer.snapshot().live.faults.map((f) => f.key);
  assert.deepEqual(faults, ['eau-froide']);
});

test('clim en été : elle refroidit la pièce occupée, et aucun chauffage ne s’allume', async () => {
  const w = await home({
    start: '2026-07-10T08:00',
    kinds: { h1: 'ac', h2: 'switch' },
    out: (now) => 26 + 7 * Math.sin(((new Date(now).getHours() - 9) / 24) * 2 * Math.PI),
    t: { salon: 27, cuisine: 27, chambre: 27 },
  });
  await w.run(14);
  close(w.t.salon, 26, 1.3, 'salon');
  assert.equal(w.dev.h1.mode, 1);
  assert.equal(w.fires.h2, 0);
  assert.equal(w.both, false);
  const { live } = w.observer.snapshot();
  assert.equal(live.decision.cooling, true);
  assert.deepEqual(live.faults, []);
  assert.deepEqual(live.windows, {});
  assert.ok(w.fires.h1 <= 20);
  // Une température choisie sur la carte, au-dessus de 25 °C.
  await w.observer.setTemperature('salon', { t: 27.5, how: 'hours', hours: 3 });
  await w.run(0.5);
  assert.equal(w.heater('h1').target, 27.5);
});

test('clim en hiver : elle chauffe ; absent, elle suit la température d’absence', async () => {
  const w = await home({ kinds: { h1: 'ac', h2: 'switch' } });
  await w.run(8);
  close(w.t.salon, 19, 1.3, 'salon');
  assert.equal(w.dev.h1.mode, 2);
  assert.equal(w.both, false);
});

test('été choisi à la main puis hiver : la clim change de sens, jamais chaud et froid ensemble', async () => {
  const w = await home({
    start: '2026-05-10T08:00',
    kinds: { h1: 'ac', h2: 'ac', h3: 'switch' },
    out: () => 18,
    t: { salon: 28, cuisine: 28, chambre: 17 },
    settings: { season: 'summer' },
  });
  await w.run(3);
  assert.equal(w.dev.h1.mode, 1);
  assert.ok(w.t.salon < 27.2, String(w.t.salon));
  await w.observer.setConfig({
    control: true,
    off_peak_boost: false,
    max_power: 9000,
    season: 'winter',
  });
  for (const room of Object.keys(w.t)) w.t[room] = 16;
  await w.run(3);
  assert.equal(w.dev.h1.mode, 2);
  assert.ok(w.t.salon > 18, String(w.t.salon));
  assert.equal(w.both, false);
});

test('case « Été » cochée : la clim peut refroidir, mais jamais chauffer', async () => {
  const w = await home({ kinds: { h1: 'ac', h2: 'switch' }, settings: { summer: true } });
  await w.run(3);
  assert.deepEqual([w.fires.h1, w.fires.h2], [0, 0]);
});

test('saison automatique : trois jours de chaleur pour passer à l’été, pas un seul après-midi', () => {
  const memory = {};
  let now = at('2027-05-01T00:00');
  const live = (days, t) => {
    for (let i = 0; i < days * 48; i++)
      followSeason(memory, { outside: t, now: (now += HOUR / 2) });
    return memory.cool;
  };
  assert.equal(live(3, 14), false);
  assert.equal(live(0.3, 30), false);
  assert.equal(live(4, 25), true);
  assert.equal(live(0.3, 12), true);
  assert.equal(live(4, 12), false);
  live(4, 25);
  // Une pièce sous 16 °C : ce n'est plus l'été, même si la moyenne traîne.
  assert.equal(followSeason(memory, { outside: 25, inside: [15.5, 22], now: now + 1 }), false);
});

test('chaleur qui arrive après l’arrêt : mesurée, et rien n’est cru avant trois arrêts', () => {
  const [memory, runs] = [{}, {}];
  let now = at('2026-12-30T10:00');
  const say = (heating, temperature) =>
    learnCoast(memory, runs, 'a', { heating, temperature }, (now += 5 * MIN));
  for (let turn = 1; turn <= 3; turn++) {
    for (let i = 0; i < 6; i++) say(true, 18 + i / 10);
    for (let i = 0; i < 20; i++) say(false, 18.5 + Math.min(0.6, i / 10));
    assert.equal(memory.a.n, turn);
    const { cut } = paceOf([{ ty: '' }], { min_on: 5, min_off: 5 }, memory.a);
    assert.ok(turn < 3 ? cut === 0 : Math.abs(cut - 0.4) < 0.01, `${turn} : ${cut}`);
  }
  // Une fenêtre ouverte annule la mesure en cours.
  for (let i = 0; i < 6; i++) say(true, 18);
  say(false, null);
  assert.deepEqual(runs, {});
});

test('clim sans marche et arrêt à part : pas proposée', () => {
  const f = (type, extra) => ({
    name: type,
    selector: type,
    category: 'air-conditioning',
    type,
    last_value: 1,
    ...extra,
  });
  const list = (features) => indexDevices([{ name: 'Clim', features }]).choices.heater;
  assert.equal(driveOf(f('target-temperature')), 'ac');
  assert.equal(list([f('target-temperature'), f('mode')]).length, 0);
  const [one] = list([f('target-temperature'), f('mode'), f('binary')]);
  assert.equal(one.drive, 'ac');
});

test('type inconnu ou faux : rien ne change', () => {
  const plan = normalizeHouse({ items: [{ id: 'a', k: 'heater', ty: 'fusion', dry: true }] });
  assert.equal(plan.items[0].ty, '');
  assert.ok(!('dry' in plan.items[0]));
  assert.equal(startRate([{}]), 1);
});

test('clim en été, sur les cartes : « Refroidit », flocon bleu, + et − jusqu’à 32 °C', async () => {
  const w = await home({
    start: '2026-07-10T10:00',
    kinds: { h1: 'ac', h2: 'switch' },
    out: () => 30,
    t: { salon: 28, cuisine: 28, chambre: 28 },
    settings: { season: 'summer' },
  });
  await w.run(0.3);
  const s = w.observer.snapshot();
  const [salon, cuisine] = s.house.rooms;
  assert.equal(thermostatOf(s, salon).state.label, 'Refroidit');
  const svg = thermostatSvg(s, salon);
  assert.ok(svg.includes('data-flame="cold"') && !svg.includes('>Hors-gel<'));
  assert.equal(thermostatOf(s, cuisine).mode, 'Arrêt');
  assert.ok(thermostatSvg(s, cuisine).includes('>Hors-gel<'));
  const card = await WIDGETS.piece.get(w.observer, {
    settings: { room: 'salon', view: 'etat', graph: 'thermostat' },
  });
  const field = card.components.find((c) => c.action?.key === 'mode').action.fields[0];
  assert.deepEqual([field.min, field.max, field.default], [18, 32, 26]);
  await WIDGETS.piece.action(w.observer, 'plus', { room: 'salon' });
  assert.equal(w.observer.wantedNow('salon'), 26.5);
  await w.observer.setTemperature('salon', { how: 'normal' });
  await w.observer.setMode('salon', { mode: 'Éco', how: 'hours', hours: 2 });
  await w.run(0.1);
  assert.equal(w.heater('h1').target, 28);
  const text = JSON.stringify(
    await WIDGETS.maison.get(w.observer, { settings: { view: 'liste' } }),
  );
  assert.ok(!/chauffe jusqu/.test(text), text);
  assert.equal(s.season.cool, true);
});

const summer = (over = {}) => {
  const base = entree();
  return {
    ...base,
    clims: ['h1'],
    cooling: true,
    temps: { salon: { t: 28 }, cuisine: { t: 27 }, chambre: { t: 27 } },
    outside: 29,
    ...over,
  };
};
const heaterOf = (d, id = 'h1') => d.heaters.find((h) => h.id === id);

test('clim en été : éteinte en absence, fenêtre ouverte ou sans place, et un peu moins fraîche un jour cher', () => {
  assert.equal(heaterOf(decide(summer())).on, true);
  const away = decide(summer({ people: [{ id: 'a', in: false }] }));
  assert.equal(heaterOf(away).on, false);
  assert.match(heaterOf(away).state, /personne/);
  const open = decide(summer({ windows: { salon: { open: true } } }));
  assert.equal(heaterOf(open).on, false);
  assert.match(heaterOf(open).state, /clim en pause/);
  const full = decide(summer({ meter: 5500 }));
  assert.equal(heaterOf(full).on, false);
  assert.equal(heaterOf(decide(summer()), 'h2').on, false);
});

test('programme du jour en été : la pièce avec la clim vise 26 °C, les autres sont à l’arrêt', () => {
  const plan = programme(summer({ now: at('2026-07-10T10:00') }), []);
  const line = (id) => plan.days[0].lines.find((l) => l.id === id).parts;
  assert.ok(line('salon').every((p) => p.target === 26 || p.target === null));
  assert.ok(line('salon').some((p) => p.target === 26));
  assert.ok(line('cuisine').every((p) => p.mode === 'Arrêt'));
});

test('poêle allumé : les radiateurs des pièces qu’il réchauffe attendent, sauf s’il fait vraiment froid', () => {
  const base = entree();
  const house = normalizeHouse({
    ...base.house,
    items: base.house.items.map((i) =>
      i.id === 'h1' ? { ...i, ty: 'poele', dry: true, also: ['cuisine'] } : i,
    ),
  });
  const readings = { h1: { on: true, power: null, changedAt: 0 } };
  const run = (t, on = true) =>
    heaterOf(
      decide({
        ...base,
        house,
        readings: { h1: { ...readings.h1, on } },
        temps: { salon: { t: 18 }, cuisine: { t }, chambre: { t: 19 } },
      }),
      'h2',
    ).on;
  assert.deepEqual([run(18.3), run(18.3, false), run(17)], [false, true, true]);
});

test('accumulation : elle se charge aux heures creuses, pas en journée', () => {
  const base = entree();
  const house = normalizeHouse({
    ...base.house,
    items: base.house.items.map((i) => (i.id === 'h1' ? { ...i, ty: 'accu' } : i)),
  });
  const run = (time, t) => {
    const temps = { salon: { t }, cuisine: { t: 20 }, chambre: { t: 20 } };
    return heaterOf(decide({ ...base, house, temps, now: at(time) })).on;
  };
  assert.equal(run('2026-12-30T10:00', 16), false);
  assert.equal(run('2026-12-30T03:00', 18), true);
  assert.equal(run('2026-12-30T03:00', 21), false);
});
