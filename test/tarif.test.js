import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import {
  CONTRACTS,
  dayFrom,
  daysFrom,
  PRICES,
  fetchDays,
  holiday,
  parseNext,
  pricesOf,
  rateAt,
  rateNow,
} from '../src/tarif.js';
import { decide } from '../src/decision.js';
import { configChange, tanksOf } from '../src/reglages.js';
import { createObserver } from '../src/observateur.js';

const name = (over, time, days) =>
  rateAt(config({ off_peak: '22:00-06:00', ...over }), days, at(time)).name;

test('contrats : le bon prix à chaque heure', () => {
  assert.equal(name({}, '2027-01-08T23:00'), 'Heures creuses');
  assert.equal(name({}, '2027-01-08T12:00'), 'Heures pleines');
  assert.equal(name({ contract: 'base' }, '2027-01-08T23:00'), 'Prix unique');
  // Vendredi 8, samedi 9, mercredi 6 janvier 2027.
  assert.equal(name({ contract: 'week' }, '2027-01-08T23:00'), 'Prix semaine');
  assert.equal(name({ contract: 'week' }, '2027-01-09T12:00'), 'Prix week-end');
  assert.equal(name({ contract: 'week', week_day: '3' }, '2027-01-06T12:00'), 'Prix week-end');
  assert.equal(name({ contract: 'weekhc' }, '2027-01-08T23:00'), 'Heures creuses');
  assert.equal(name({ contract: 'weekhc' }, '2027-01-08T12:00'), 'Heures pleines');
  const sc = { contract: 'super', super_peak: '02:00-05:00' };
  assert.equal(name(sc, '2027-01-08T03:00'), 'Heures super creuses');
  assert.equal(name(sc, '2027-01-08T23:00'), 'Heures creuses');
  assert.ok(
    config(sc).waterRanges[0].from === 120 &&
      tanksOf(maison(), config(sc))[0].config.ranges[0].to === 300,
  );
  // Un contrat inconnu redevient heures creuses.
  assert.equal(config({ contract: 'x', week_day: 9 }).contract, 'hc');
});

test('Tempo et EJP : la journée ne commence pas à minuit', () => {
  const days = { '2027-01-07': 'red', '2027-01-08': 'white' };
  const tempo = { contract: 'tempo', off_peak: '12:00-14:00' }; // heures fixées par le contrat
  assert.equal(name(tempo, '2027-01-07T12:30', days), 'Jour rouge, heures pleines');
  assert.equal(name(tempo, '2027-01-08T05:00', days), 'Jour rouge, heures creuses');
  assert.equal(name(tempo, '2027-01-08T06:00', days), 'Jour blanc, heures pleines');
  assert.equal(name(tempo, '2027-01-10T08:00', days), 'Jour de couleur inconnue, heures pleines');
  const ejp = { contract: 'ejp' };
  const peak = { '2027-01-07': 'peak', '2027-01-08': 'normal' };
  assert.equal(name(ejp, '2027-01-07T06:59', peak), 'Heures normales');
  assert.equal(name(ejp, '2027-01-07T07:00', peak), 'Pointe EJP');
  assert.equal(name(ejp, '2027-01-08T00:30', peak), 'Pointe EJP');
  assert.equal(name(ejp, '2027-01-08T12:00', peak), 'Heures normales');
  const now = rateNow(config(tempo), days, at('2027-01-08T05:00'));
  assert.equal(now.until, at('2027-01-08T06:00'));
});

test('jours fériés, avec ceux qui suivent Pâques', () => {
  for (const day of ['2027-01-01', '2027-03-29', '2027-05-06', '2027-05-17', '2027-07-14'])
    assert.ok(holiday(at(`${day}T12:00`)), day);
  assert.ok(!holiday(at('2027-03-28T12:00')) && !holiday(at('2027-05-18T12:00')));
  assert.ok(holiday(at('2026-04-06T12:00')));
});

test('prix : facultatifs, tous ou aucun, et nouveaux prix à leur date', () => {
  const time = at('2030-01-15T12:00');
  assert.equal(pricesOf(config({ price_hp: 0.25 }), time).typed, false);
  const own = config({
    off_peak: '22:00-06:00',
    price_hp: 0.25,
    price_hc: 0.2,
    next_prices: '2030-02-01 0.3 0.15',
  });
  assert.deepEqual(pricesOf(own, time).prices, { price_hp: 0.25, price_hc: 0.2 });
  assert.equal(rateAt(own, {}, at('2030-01-31T23:59')).price, 0.2);
  assert.equal(rateAt(own, {}, at('2030-02-01T00:01')).price, 0.15);
  assert.deepEqual(parseNext('2030-02-01: 0,3 0,15', 'hc')?.prices, {
    price_hp: 0.3,
    price_hc: 0.15,
  });
  for (const bad of [
    '',
    'demain 0.3 0.2',
    '2030-02-01 0.3',
    '2030-02-01 0.3 x',
    '2030-13-01 0.3 0.2',
  ])
    assert.equal(parseNext(bad, 'hc'), null, bad);
  assert.deepEqual(configChange({ next_prices: '2030-02-01 0.3 0.15' }), {
    next_prices: '2030-02-01 0.3 0.15',
  });
  assert.throws(() => configChange({ next_prices: '<b>' }));
  assert.throws(() => configChange({ contract: 'pirate' }));
  assert.equal(PRICES.length, 12);
});

test('relance : au début des heures creuses si elles sont vraiment moins chères', () => {
  const abs = {
    on: true,
    d1: '2027-01-08',
    h1: '00:00',
    d2: '2027-01-08',
    h2: '12:00',
    how: 'auto',
  };
  const start = (over) =>
    decide(
      entree({
        now: at('2027-01-08T00:30'),
        people: [{ id: 'a', in: false }],
        house: maison({ abs }),
        config: config({ off_peak: '02:00-06:00', max_power: 9000, ...over }),
      }),
    ).trip.start;
  const usual = start({});
  assert.ok(usual < at('2027-01-08T06:00'));
  assert.equal(start({ price_hp: 0.25, price_hc: 0.2 }), usual); // même écart que celui de départ
  assert.ok(start({ price_hp: 0.2, price_hc: 0.2 }) > usual);
  assert.ok(start({ contract: 'base' }) > usual);
  assert.ok(start({ price_hp: 0.4, price_hc: 0.1 }) <= usual);
});

test('jour rouge ou pointe : un peu moins chaud, jamais sous la consigne d’absence', () => {
  const room = (over, days, time = '2027-01-07T12:00') =>
    decide(entree({ now: at(time), days, config: config({ contract: 'tempo', ...over }) }));
  const target = (...all) => room(...all).heaters.find((h) => h.id === 'h1').target;
  const red = { '2027-01-07': 'red' };
  assert.equal(target({}, {}), 19);
  assert.equal(target({}, red), 18);
  assert.match(room({}, red).rooms.salon.why, /Jour rouge, heures pleines : un peu moins chaud/);
  assert.equal(target({ dear_drop: 0 }, red), 19);
  assert.equal(target({ dear_drop: 5 }, red), 16);
  assert.equal(target({ contract: 'ejp' }, { '2027-01-07': 'peak' }), 18);
  // Un degré de plus avant la fin des heures creuses, seulement si le prix monte ensuite.
  const before = (over) =>
    target(
      { off_peak: '10:00-13:00', off_peak_boost: true, night: '23:00-05:00', ...over },
      {},
      '2027-01-09T12:30',
    );
  assert.equal(before({ contract: 'hc' }), 20);
  assert.equal(before({ contract: 'weekhc' }), 19); // samedi, tout est au même prix
  assert.equal(before({ contract: 'base' }), 19);
});

const reply =
  (body, ok = true) =>
  async () => ({ ok, status: ok ? 200 : 503, json: async () => body });

test('couleur Tempo et jour EJP : lecture, réponse incomplète ou en panne', async () => {
  const today = { date: '2027-01-07', color: 'red', label: 'Rouge' };
  assert.deepEqual(
    await fetchDays('tempo', reply({ today, tomorrow: { date: '2027-01-08', color: null } })),
    { '2027-01-07': 'red' },
  );
  assert.deepEqual(
    await fetchDays(
      'ejp',
      reply({
        today: { date: '2027-01-07', is_ejp: true },
        tomorrow: { date: '2027-01-08', is_ejp: false },
      }),
    ),
    { '2027-01-07': 'peak', '2027-01-08': 'normal' },
  );
  assert.deepEqual(
    await fetchDays(
      'tempo',
      reply({ today: { date: 'x', color: 'red' }, tomorrow: { date: '2027-01-08', color: '<b>' } }),
    ),
    {},
  );
  await assert.rejects(fetchDays('tempo', reply({}, false)), /503/);
});

test('internet : rien n’est lu sans Tempo ni EJP, et les nouveaux prix s’appliquent seuls', async () => {
  const asked = [];
  const saved = [];
  const data = {};
  let now = at('2030-01-31T12:00');
  let current = { next_prices: '2030-02-01 0.3 0.15', price_hp: 0.25, price_hc: 0.2 };
  const observer = createObserver({
    store: { read: async (k, d) => data[k] ?? d, write: async (k, v) => (data[k] = v) },
    base: 'http://gladys',
    clock: () => now,
    log: { info() {}, warn() {}, error() {}, debug() {} },
    fetcher: async (url, { body } = {}) => {
      if (url.includes('selectra')) {
        asked.push([url, body]);
        return {
          ok: true,
          status: 200,
          json: async () => ({ today: { date: '2030-02-01', color: 'white' } }),
        };
      }
      const path = new URL(url).pathname;
      const value = path.endsWith('/login')
        ? { access_token: 'j', firstname: 'x' }
        : path.endsWith('/api_key')
          ? { api_key: 'k', session_id: 's' }
          : [];
      return { ok: true, status: 200, json: async () => value };
    },
    saveConfig: async (change) => {
      saved.push(change);
      current = { ...current, ...change };
      await observer.setConfig(current);
    },
  });
  await observer.load();
  await observer.setConfig(current);
  await observer.link('a@b.c', 'x');
  const settle = () => new Promise((done) => setTimeout(done, 20));
  await observer.refresh();
  await settle();
  assert.deepEqual([saved, asked], [[], []]);
  now = at('2030-02-01T08:00');
  await observer.refresh();
  await settle();
  assert.deepEqual(saved, [{ price_hp: 0.3, price_hc: 0.15, next_prices: '' }]);
  assert.equal(observer.snapshot().tariff.prices.price_hc, 0.15);
  assert.equal(asked.length, 0);

  current = { ...current, contract: 'tempo' };
  await observer.setConfig(current);
  await settle();
  assert.deepEqual(asked, [['https://selectra.info/energie/api/tempo', undefined]]);
  assert.equal(observer.snapshot().tariff.days.today, 'white');
  assert.equal(observer.snapshot().peak.name, 'Jour blanc, heures pleines');
  assert.equal(Object.keys(CONTRACTS).length, 7);
});

test('relance : la carte dit la vraie raison de l’heure choisie', () => {
  const abs = {
    on: true,
    d1: '2027-01-08',
    h1: '00:00',
    d2: '2027-01-08',
    h2: '12:00',
    how: 'auto',
  };
  const run = (time, over, tripLock, cold = {}) =>
    decide(
      entree({
        now: at(time),
        people: [{ id: 'a', in: false }],
        house: maison({ abs }),
        tripLock,
        config: config({ off_peak: '02:00-06:00', max_power: 9000, ...over }),
        ...cold,
      }),
    );
  const cheap = run('2027-01-08T00:30', {});
  assert.equal(cheap.trip.reason.kind, 'price');
  assert.ok(cheap.trip.reason.latest > cheap.trip.start);
  // Une fois partie, la raison reste celle du départ.
  const going = run(
    '2027-01-08T03:00',
    {},
    { ...cheap.tripLock, start: cheap.trip.start, reason: cheap.trip.reason },
  );
  assert.equal(going.phase.phase, 'restart');
  assert.match(going.why, /^Relance avant le retour, prévu .*\. Relance partie tôt exprès/);
  const flat = run('2027-01-08T00:30', { contract: 'base' });
  assert.equal(flat.trip.reason.kind, 'time');
  assert.doesNotMatch(run('2027-01-08T11:30', { contract: 'base' }).why, /moins cher/);
});

test('changer de contrat ne perd pas les heures creuses saisies', () => {
  const own = config({ contract: 'ejp', off_peak: '23:00-05:00' });
  assert.equal(own.off_peak, '23:00-05:00');
  assert.equal(own.ranges[0].from, 60);
});

test('couleur donnée par un appareil de Gladys', () => {
  const tempo = (text) => dayFrom('tempo', { text, value: null });
  assert.deepEqual(
    ['Rouge', 'blanc', 'Jour bleu', 'inconnue', 'Pas encore annoncée', ''].map(tempo),
    ['red', 'white', 'blue', null, null, null],
  );
  const ejp = (text, value = null) => dayFrom('ejp', { text, value });
  assert.deepEqual(
    ['Jour EJP', 'Jour normal', 'Pas encore publié', 'Inconnu'].map((t) => ejp(t)),
    ['peak', 'normal', null, null],
  );
  assert.deepEqual([ejp(null, 1), ejp(null, 0), ejp(null)], ['peak', 'normal', null]);
  const now = at('2027-01-07T12:00');
  const from = (time, age = 1) =>
    daysFrom(
      'tempo',
      {
        today: { text: 'Rouge', alive: time - age * 36e5 },
        tomorrow: { text: 'Blanc', alive: time - age * 36e5 },
      },
      time,
    );
  assert.deepEqual(from(now), { '2027-01-07': 'red', '2027-01-08': 'white' });
  // La nuit, les intégrations ne changent pas toutes de jour à la même heure. Muet : rien de sûr.
  assert.deepEqual(from(at('2027-01-07T03:00')), {});
  assert.deepEqual(from(now, 20), {});
  assert.deepEqual(daysFrom('tempo', { today: undefined, tomorrow: undefined }, now), {});
});
