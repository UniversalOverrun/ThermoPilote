import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { makeDeal, readDeal } from '../src/contrat.js';
import { HOUR, formatRanges } from '../src/temps.js';
import { dayFrom, daysOfCalendar, rateAt, rateNow } from '../src/tarif.js';
import { configChange, normalizeHouse } from '../src/reglages.js';
import { decide } from '../src/decision.js';
import { createObserver } from '../src/observateur.js';

const contract = (rules, fallback, more = {}) => ({
  name: 'Contrat',
  status: 'active',
  direction: 'consumption',
  energy_type: 'electricity',
  currency: 'EUR',
  timezone: 'Europe/Paris',
  valid_from: '2020-01-01',
  valid_to: null,
  pricing_mode: 'rules',
  created_at: '2026-01-01',
  electric_meter_device: { selector: 'compteur', name: 'Compteur' },
  tariff: {
    tariff_version: 1,
    calendars: [],
    components: [
      { key: 'energy', kind: 'consumption', rules, fallback },
      { key: 'abo', kind: 'fixed', amount: 15, per: 'month' },
    ],
  },
  ...more,
});
const PEAK = [
  ['08:00', '13:00'],
  ['18:00', '20:00'],
];
// Même forme que les contrats publiés par les intégrations du catalogue, prix inventés.
const flex = contract(
  [
    { label: 'Sobriété HP', when: { calendar: { cher: 'sobriete' }, time: PEAK }, price: 0.7 },
    { label: 'Sobriété HC', when: { calendar: { cher: 'sobriete' } }, price: 0.2 },
    { label: 'Éco HP', when: { time: PEAK }, price: 0.2 },
  ],
  { label: 'Éco HC', price: 0.15 },
);
flex.tariff.calendars = ['cher'];
const gladys = (contracts, calendars = {}) => ({
  contracts: async () => contracts,
  calendars: async () => Object.entries(calendars).map(([key, c]) => ({ key, ...c })),
  entries: async (key) => calendars[key].entries,
});
const cher = {
  granularity: 'day',
  timezone: 'Europe/Paris',
  entries: [{ starts_at: '2027-01-06T23:00:00.000Z', value: 'sobriete' }], // jeudi 7 janvier
};
const now = at('2027-01-07T12:00');
const open = async (contracts, calendars, meter = '') =>
  readDeal(gladys(contracts, calendars), { meter, now });

test('contrat de Gladys : jours spéciaux, sans connaître l’intégration', async () => {
  const deal = makeDeal(await open([flex], { cher }));
  const name = (t) => deal.at(at(t)).name;
  assert.equal(name('2027-01-07T09:00'), 'Sobriété HP');
  assert.equal(name('2027-01-07T15:00'), 'Sobriété HC');
  assert.equal(name('2027-01-08T09:00'), 'Éco HP');
  assert.equal(name('2027-01-08T00:00'), 'Éco HC');
  assert.ok(deal.at(at('2027-01-07T09:00')).dear && !deal.at(at('2027-01-08T09:00')).dear);
  assert.ok(deal.at(at('2027-01-07T15:00')).low);
  assert.equal(formatRanges(deal.ranges(now)), '13:00-18:00, 20:00-08:00');
  assert.deepEqual(
    deal.day(now).map((p) => p.hours),
    ['00:00-08:00', '08:00-13:00', '13:00-18:00', '18:00-20:00', '20:00-00:00'],
  );
});

test('contrat de Gladys : week-end, prix suivant, autre pays', async () => {
  const end = contract([{ when: { weekdays: ['sat', 'sun'] }, price: 0.17 }], { price: 0.23 });
  const deal = makeDeal(await open([end]));
  assert.ok(deal.at(at('2027-01-09T12:00')).low && !deal.at(at('2027-01-08T12:00')).low);
  assert.deepEqual(deal.ranges(now), []); // pas d'heures creuses chaque jour
  const next = contract([], { price: 0.3 }, { status: 'scheduled', valid_from: '2027-02-07' });
  const both = makeDeal(await open([next, { ...end, valid_to: '2027-02-06' }]));
  assert.equal(both.at(at('2027-02-06T12:00')).price, 0.17);
  assert.equal(both.at(at('2027-02-07T12:00')).price, 0.3);
  // 00:30 à 07:30 à Londres, soit une heure plus tard à Paris ; taxe de 5 %.
  const uk = contract([{ when: { time: [['00:30', '07:30']] }, price: 0.1 }], { price: 0.3 });
  Object.assign(uk, { currency: 'GBP', timezone: 'Europe/London' });
  uk.tariff.components.push({ key: 'vat', kind: 'tax', rate: 5, applies_to: ['energy'] });
  const night = makeDeal(await open([uk]));
  assert.equal(formatRanges(night.ranges(now)), '01:30-08:30');
  assert.equal(night.currency, 'GBP');
  assert.ok(Math.abs(night.at(at('2027-01-08T02:00')).price - 0.105) < 1e-9);
});

test('contrat de Gladys : prix du marché, demain pas encore publié', async () => {
  const spot = contract([], { price_from_calendar: 'spot', multiplier: 1, offset: 0.1 });
  spot.tariff.calendars = ['spot'];
  const start = at('2027-01-07T00:00');
  const entries = Array.from({ length: 48 }, (_, i) => ({
    starts_at: new Date(start + (i * HOUR) / 2).toISOString(),
    value: i < 8 ? 0.01 : 0.2,
  }));
  const deal = makeDeal(await open([spot], { spot: { granularity: 'thirty_minutes', entries } }));
  assert.ok(deal.market && deal.at(at('2027-01-07T03:00')).low);
  const later = deal.at(at('2027-01-08T03:00'));
  assert.ok(later.low && later.guessed);
  assert.equal(formatRanges(deal.ranges(now)), '00:00-04:00');
});

test('contrat de Gladys : illisible, absent, plusieurs compteurs', async () => {
  const other = { ...flex, pricing_mode: 'delegated' };
  const found = await open([other]);
  assert.match(found.why, /calculé par l’intégration/);
  assert.equal(makeDeal(found), null);
  const odd = contract([{ when: { lune: 'pleine' }, price: 1 }], { price: 2 });
  assert.equal((await open([odd])).why, 'format inconnu');
  assert.equal((await open([contract([], { price: 1 }, { tariff: null })])).why, 'format inconnu');
  assert.equal(makeDeal(await open([])), null);
  assert.equal(makeDeal(await open([{ ...flex, status: 'expired' }])), null);
  // Sans contrat lisible : les heures creuses saisies.
  const own = config({ contract: 'gladys', off_peak: '22:00-06:00' });
  assert.equal(rateAt(own, {}, at('2027-01-07T23:00')).name, 'Heures creuses');
  const garage = contract(
    [],
    { price: 1 },
    {
      name: 'Garage',
      created_at: '2026-06-01',
      electric_meter_device: { selector: 'garage', name: 'Garage' },
    },
  );
  assert.equal((await open([flex, garage], { cher })).name, 'Garage');
  const chosen = await open([flex, garage], { cher }, 'compteur');
  assert.deepEqual([chosen.name, chosen.meters.length], ['Contrat', 2]);
});

test('contrat de Gladys : suivi dans les décisions, jour cher moins chaud', async () => {
  const deal = makeDeal(await open([flex], { cher }));
  const own = Object.assign(config({ contract: 'gladys' }), { deal });
  const t = at('2027-01-07T09:00');
  assert.equal(rateNow(own, {}, t).until, at('2027-01-07T13:00'));
  const target = (over) =>
    decide(entree({ now: t, config: over })).heaters.find((h) => h.id === 'h1').target;
  assert.equal(target(own), target(config()) - 1);
});

test('couleur : mots inconnus reliés à la main, calendrier de Gladys', () => {
  assert.equal(dayFrom('tempo', { text: 'ROJO' }), null);
  assert.equal(dayFrom('tempo', { text: 'ROJO' }, { rojo: 'red' }), 'red');
  assert.equal(dayFrom('tempo', { value: 3 }, { 3: 'red' }), 'red');
  assert.equal(dayFrom('ejp', { text: 'rojo' }, { rojo: 'red' }), null);
  const list = [{ starts_at: '2027-01-06T23:00:00.000Z', value: 'red' }];
  assert.deepEqual(daysOfCalendar('tempo', list), { '2027-01-07': 'red' });
  const house = normalizeHouse({
    says: { rojo: 'red', x: 'vert' },
    rates: { price_hc: 'a', b: 'c' },
  });
  assert.deepEqual([house.says, house.rates], [{ rojo: 'red' }, { price_hc: 'a' }]);
  assert.throws(() => configChange({ currency: 'ZZZ' }));
});

test('prix et contrat lus dans une fausse Gladys', async () => {
  const rate = (selector, value) => ({
    selector,
    name: selector,
    category: 'currency',
    type: 'decimal',
    unit: 'pound-sterling',
    last_value: value,
    last_value_changed: new Date(now).toISOString(),
  });
  const answers = {
    '/api/v1/device': [
      { name: 'Compte', selector: 'c', features: [rate('j', 0.27), rate('n', 0.08)] },
    ],
    '/api/v1/user': [],
    '/api/v1/house': [],
    '/api/v1/energy_contract': [flex],
    '/api/v1/energy_calendar': [{ key: 'cher', ...cher }],
    '/api/v1/energy_calendar/cher': cher.entries,
  };
  const fetcher = async (url) => {
    const body = answers[new URL(url).pathname];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  };
  const files = {
    maison: { ...maison(), rates: { price_hp: 'j', price_hc: 'n' } },
    acces: { key: 'k' },
  };
  const observer = createObserver({
    base: 'http://gladys',
    clock: () => now,
    fetcher,
    log: { warn() {}, info() {} },
    store: { read: async (k, or) => files[k] ?? or, write: async () => {} },
  });
  await observer.load();
  await observer.setConfig({ price_mode: 'dev' });
  let { tariff } = observer.snapshot();
  assert.equal(tariff.money, '£');
  assert.deepEqual(tariff.live, { price_hp: 0.27, price_hc: 0.08 });
  assert.equal(tariff.deal.name, 'Contrat'); // proposé, pas encore choisi
  await observer.setConfig({ contract: 'gladys' });
  ({ tariff } = observer.snapshot());
  assert.equal(observer.snapshot().peak.name, 'Sobriété HP');
  assert.equal(observer.snapshot().cheap.hours, '13:00-18:00, 20:00-08:00');
  assert.equal(tariff.deal.today.length, 5);
  JSON.stringify(observer.snapshot());
  answers['/api/v1/energy_contract'] = [];
  await observer.setConfig({ contract: 'hc', off_peak: '22:00-06:00' });
  await observer.setConfig({ contract: 'gladys', off_peak: '22:00-06:00' });
  assert.equal(observer.snapshot().peak.name, 'Heures pleines');
});
