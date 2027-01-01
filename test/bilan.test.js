import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feelMonth, keepMonths, mergeMonths, monthReport } from '../src/bilan.js';
import { drawMonth, monthRows } from '../src/graphes.js';
import { LOOKS } from '../src/styles.js';
import { HOUR, MIN, localDay } from '../src/temps.js';

const DAY = 24 * HOUR;
const at = (text) => new Date(text).getTime();
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} au lieu de ${b}`);

/** Jours de consommation : `per` kWh par jour pour chaque appareil, payés 0,20 € le kWh. */
function fill(use, from, to, per, { paid = true } = {}) {
  for (let t = at(`${from}T12:00`); t <= at(`${to}T12:00`); t += DAY)
    for (const [key, kwh] of Object.entries(per)) {
      const wh = kwh * 1000;
      (use.days[localDay(new Date(t))] ??= {})[key] = {
        ...{ hc: wh / 2, hp: wh / 2, min: 60, slots: {} },
        ...(paid
          ? { paid: { hc: wh / 2, hp: wh / 2 }, cost: { hc: kwh * 0.1, hp: kwh * 0.1 } }
          : {}),
      };
    }
  for (const key of Object.keys(per))
    use.past[key] ??= { since: at(`${from}T00:00`), from: at(`${from}T00:00`), left: 0 };
}
const cold = (degrees, days) => ({ cold: degrees * days, felt: days * DAY, gap: 0 });
const circuits = { s: { items: ['hs'] }, c: { items: ['hc1', 'hc2'] }, e: { items: ['wh'] } };
const parts = [
  { id: 'salon', heats: true, circuits, ids: ['hs', 'hc2'] },
  { id: 'chambre', heats: true, circuits, ids: ['hc1'] },
  { id: 'wh', heats: false, circuits, ids: ['wh'] },
];

test('bilan du mois : même rythme et même froid, puis un contacteur partagé et l’eau à part', () => {
  const use = { days: {}, past: {} };
  const months = {};
  const now = at('2027-01-20T00:00');
  fill(use, '2026-12-16', '2026-12-31', { s: 10, c: 4, e: 3 });
  fill(use, '2027-01-01', '2027-01-19', { s: 12, c: 4, e: 3 });
  keepMonths(months, use, { kept: 35, now });
  Object.assign(months.list['2026-12'], cold(10, 16));
  Object.assign(months.list['2027-01'], cold(15, 19));
  const report = monthReport(months, parts, { now });
  const of = (id) => report.rows.find((r) => r.id === id);
  near(of('salon').kwh, 19 * 14);
  near(of('salon').cost, 19 * 14 * 0.2);
  // Un radiateur attendu 1,5 fois plus gourmand avec ce froid ; l'eau n'en dépend pas.
  near(of('salon').expected, 19 * 12 * 1.5);
  near(of('chambre').expected, 19 * 2 * 1.5);
  near(of('wh').expected, 19 * 3);
  near(report.cold, 5);
  assert.equal(report.note, null);
  near(report.total.kwh, 19 * 19);

  // Sans météo, seule l'eau se compare, et aucun total n'est annoncé.
  months.list['2026-12'].felt = 0;
  const blind = monthReport(months, parts, { now });
  assert.equal(blind.note, 'meteo');
  assert.equal(blind.rows.find((r) => r.id === 'salon').expected, null);
  near(blind.rows.find((r) => r.id === 'wh').expected, 57);
  assert.equal(blind.total.expected, null);
  // Trop doux : un pourcentage n'aurait pas de sens.
  Object.assign(months.list['2026-12'], cold(1, 16));
  assert.equal(monthReport(months, parts, { now }).note, 'doux');
});

test('bilan du mois : début de mois, peu de jours, prix inconnus et aucun mois d’avant', () => {
  const use = { days: {}, past: {} };
  const months = {};
  fill(use, '2026-12-28', '2027-01-02', { s: 10 }, { paid: false });
  const early = at('2027-01-02T12:00');
  keepMonths(months, use, { kept: 35, now: early });
  assert.equal(monthReport(months, parts, { now: early }).note, 'tot');
  fill(use, '2027-01-03', '2027-01-09', { s: 10 }, { paid: false });
  const now = at('2027-01-10T00:00');
  keepMonths(months, use, { kept: 35, now });
  const short = monthReport(months, parts, { now });
  assert.equal(short.note, 'court');
  assert.equal(short.total.cost, null);
  assert.equal(monthReport(months, parts, { back: 1, now }).note, 'premier');
  assert.equal(monthReport(months, parts, { back: 2, now }).total, null);
});

test('un mois complet reste juste quand ses jours s’effacent, et un fichier repris complète', () => {
  const use = { days: {}, past: {} };
  const months = {};
  fill(use, '2026-12-01', '2027-01-04', { s: 10 });
  keepMonths(months, use, { kept: 35, now: at('2027-01-04T12:00') });
  near(months.list['2026-12'].use.s.wh, 310e3, 1);
  for (const day of Object.keys(use.days)) if (day < '2026-12-20') delete use.days[day];
  keepMonths(months, use, { kept: 35, now: at('2027-01-24T12:00') });
  near(months.list['2026-12'].use.s.wh, 310e3, 1);
  // Un an plus tard, il est oublié.
  const other = structuredClone(months);
  keepMonths(months, use, { kept: 35, now: at('2028-01-15T12:00') });
  assert.equal(months.list['2026-12'], undefined);
  const fresh = { list: { '2026-12': { use: { s: { time: HOUR, wh: 1, paid: 0, cost: 0 } } } } };
  Object.assign(fresh.list['2026-12'], cold(0, 0));
  mergeMonths(fresh, other);
  near(fresh.list['2026-12'].use.s.wh, 310e3, 1);
});

test('froid dehors : moyenne du mois, et un arrêt de Thermopilote compté comme un trou', () => {
  const months = {};
  let now = at('2027-01-05T00:00');
  for (let i = 0; i <= 48 * 60; i += 1) feelMonth(months, { outside: 6, now: now + i * MIN });
  now += 48 * HOUR;
  const month = months.list['2027-01'];
  near(month.cold / (month.felt / DAY), 12);
  feelMonth(months, { outside: 6, now: now + DAY });
  near(month.gap, DAY, 1);
});

test('bilan dessiné : compteur général, beaucoup de pièces, tous les styles', () => {
  const now = at('2027-01-20T00:00');
  const use = { days: {}, past: {} };
  const months = {};
  const rooms = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, name: `Pièce <${i}>` }));
  const all = Object.fromEntries(rooms.map((r, i) => [r.id, 1 + i]));
  fill(use, '2026-12-16', '2027-01-19', { ...all, m: 100 });
  keepMonths(months, use, { kept: 35, now });
  Object.assign(months.list['2026-12'], cold(10, 16));
  Object.assign(months.list['2027-01'], cold(10, 19));
  const wires = Object.fromEntries(rooms.map((r) => [r.id, { items: [r.id] }]));
  const list = [
    ...rooms.map((r) => ({ id: r.id, heats: true, circuits: wires, ids: [r.id] })),
    { id: 'whole', whole: true, circuits: { m: { items: ['m'] } }, ids: ['m'] },
  ];
  const report = monthReport(months, list, { now });
  near(report.total.kwh, 1900);
  near(report.rows.find((r) => r.id === 'other').kwh, 19 * 22);
  const state = {
    months: [report, { total: null }],
    house: { rooms },
    use: Object.fromEntries(rooms.map((r) => [r.id, {}])),
    history: {},
  };
  const shown = monthRows(state, 0);
  assert.equal(shown.rows.length, 9);
  near(
    shown.rows.reduce((s, r) => s + r.kwh, 0),
    1900,
  );
  assert.equal(monthRows(state, 1), null);
  for (const look of Object.keys(LOOKS)) {
    const svg = drawMonth(shown, { look, sign: '€' });
    assert.match(svg, /Janvier 2027, du 1er au 20/);
    assert.match(svg, /Face à décembre/);
    assert.doesNotMatch(svg, /NaN|undefined|null|<\d/);
  }
});
