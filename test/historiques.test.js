// Historiques repris d'un fichier : rien compté deux fois, et l'eau déjà chaude le reste (0.1.48).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { keepDay } from '../src/ballon.js';
import { readPast, useOf } from '../src/consommation.js';
import { mergeUse, mixPoints, progressOf } from '../src/historiques.js';
import { readPastOf } from '../src/partage.js';
import { FATE, mergeSuite, readSuite } from '../src/suite.js';
import { HOUR, MIN, localDay } from '../src/temps.js';

const DAY = 24 * HOUR;
const copy = (x) => JSON.parse(JSON.stringify(x));
const now = new Date('2027-01-01T18:00').getTime();
const saved = now - HOUR; // fichier écrit une heure avant
const back = now - 40 * MIN; // nouvelle installation
const day = (n) => localDay(new Date(now - n * DAY));
const heat = (hc, hp = 0) => ({ hc, hp, min: 60, slots: { 4: 30 } });
const file = (key) => ({
  last: saved,
  days: {
    [day(3)]: { [key]: heat(3000) },
    [day(0)]: { [key]: { ...heat(1000), paid: { hc: 1000, hp: 0 }, cost: { hc: 0.15, hp: 0 } } },
  },
  past: { [key]: { since: now - 2 * DAY, left: 0, from: now - 30 * DAY, at: now - 2 * DAY } },
  spans: { [key]: [[saved - HOUR, saved]] },
});
const fresh = (key, past = {}) => ({
  last: now,
  days: { [day(0)]: { [key]: heat(0, 200) } },
  past: { [key]: { since: back, left: 30, from: back, ...past } },
  spans: {},
});

test('consommations du fichier : ajoutées une fois, puis Gladys complète seulement le trou', () => {
  const use = fresh('p');
  const read = () => true;
  mergeUse(use, copy(file('p')), { now, read });
  assert.equal(use.days[day(3)].p.hc, 3000);
  assert.deepEqual([use.days[day(0)].p.hc, use.days[day(0)].p.hp], [1000, 200]);
  assert.equal(use.days[day(0)].p.cost.hc, 0.15);
  assert.deepEqual([use.past.p.left, use.past.p.at], [1, saved]);
  assert.equal(use.past.p.from, now - 30 * DAY);
  const once = copy(use);
  mergeUse(use, copy(file('p')), { now, read });
  assert.deepEqual(copy(use), once);
});

test('sans mesure dans Gladys, ou déjà tout relu : toujours une seule fois', () => {
  const use = fresh('p');
  const read = () => false;
  for (let i = 0; i < 2; i += 1) mergeUse(use, copy(file('p')), { now, read });
  assert.deepEqual([use.days[day(0)].p.hc, use.days[day(0)].p.hp], [1000, 200]);

  const whole = fresh('p', { left: 0, at: back - MIN });
  whole.days[day(0)].p = heat(1010, 200);
  mergeUse(whole, copy(file('p')), { now, read: () => true });
  assert.deepEqual([whole.days[day(0)].p.hc, whole.days[day(3)].p.hc], [1010, 3000]);
  assert.equal(whole.past.p.left, 0);
});

test('courbe : les points du fichier ne remplacent pas ceux d’ici', () => {
  const own = [[now - 10 * MIN, 19]];
  const more = [
    [now - 2 * DAY, 15],
    [now - HOUR, 18],
    [now - 11 * MIN, 12],
    [now + HOUR, 5],
  ];
  assert.deepEqual(mixPoints(own, more, now), [
    [now - HOUR, 18],
    [now - 10 * MIN, 19],
  ]);
});

test('import par-dessus des points déjà là : la courbe reste complète', () => {
  const file = Array.from({ length: 280 }, (_, i) => [now - (280 - i) * 5 * MIN, 18]);
  const own = Array.from({ length: 130 }, (_, i) => [now - (130 - i) * 10.3 * MIN, 19]);
  assert.ok(mixPoints(own, file, now).length >= 270);
});

test('fichier abîmé : valeurs fausses, futures ou inconnues ignorées', () => {
  const use = copy(file('p'));
  use.days['2030-01-01'] = { p: heat(1) };
  use.days.mal = { p: heat(1) };
  use.days[day(1)] = { p: { hc: -5, hp: 1, min: 0, slots: {} }, q: 'x' };
  const good = readPastOf(
    {
      state: {
        use,
        history: {
          a: [
            [now, 18],
            ['x', 1],
            [now, null, 3],
          ],
        },
      },
    },
    now,
  );
  assert.deepEqual(Object.keys(good.use.days).sort(), [day(3), day(1), day(0)]);
  assert.deepEqual(good.use.days[day(1)], {});
  assert.deepEqual(good.history.a, [[now, 18]]);
  assert.equal(readPastOf({ state: { use: { last: now + DAY, days: {}, past: {} } } }, now), null);
  assert.equal(readPastOf({}, now), null);
});

test('import le jour même : l’eau déjà chaude n’est pas chauffée une deuxième fois', () => {
  const key = now - 4 * HOUR;
  const found = {
    hours: 1,
    day: { key, used: 1.6, hot: true, before: 2 },
    heatAt: saved,
    heatRange: 5,
  };
  const own = { seen: now, run: null, day: { key, used: 0, hot: false, before: null } };
  const mixed = keepDay(own, found, now);
  assert.deepEqual([mixed.day.hot, mixed.day.used, mixed.day.before], [true, 1.6, 2]);
  assert.deepEqual([mixed.heatAt, mixed.heatRange, mixed.seen], [saved, 5, now]);
  // Un vieux fichier ne fait pas oublier ce que le ballon vient de faire ici.
  const old = { day: { key: key - 3 * DAY, used: 1, hot: false }, heatAt: key - 3 * DAY };
  assert.equal(keepDay({ day: found.day, heatAt: saved }, old, now).day.hot, true);
  assert.equal(keepDay({ day: found.day, heatAt: saved }, { day: undefined }, now).day.hot, true);
});

test('avancement : vrai pourcentage, et ce qui manque ne le bloque pas', () => {
  const p = progressOf([
    { group: 'use', name: 'a', total: 30, left: 15 },
    { group: 'use', name: 'b', total: 30, left: 0, no: true },
    { group: 'use', name: 'c', total: 30, left: 30, wait: true },
  ]);
  assert.deepEqual([p.busy, p.percent, p.no, p.wait], [true, 50, ['b'], ['c']]);
  assert.equal(
    progressOf([{ group: 'use', name: 'c', total: 30, left: 30, wait: true }]).busy,
    false,
  );
  assert.equal(progressOf([]).percent, 100);
});

test('chaque champ de la mémoire a un sort connu à l’import : repris, relu ou laissé', async () => {
  const code = await readFile(new URL('../src/observateur.js', import.meta.url), 'utf8');
  const start = code.slice(code.indexOf('let memory = {'), code.indexOf('let journal = []'));
  const fields = new Set([
    ...[...start.matchAll(/^ {4}(\w+):/gm)].map((m) => m[1]),
    ...[...code.matchAll(/\bmemory\.(\w+)/g)].map((m) => m[1]),
  ]);
  const known = [...FATE.repris, ...Object.keys(FATE.relu), ...Object.keys(FATE.laisse)];
  assert.deepEqual(
    [...fields].filter((f) => !known.includes(f)),
    [],
  );
  assert.equal(new Set(known).size, known.length);
});

test('ce qui était en cours : repris dans une nouvelle installation, jamais dans une plus ancienne', () => {
  const raw = {
    holds: {
      a: { t: 21, until: now + HOUR, state: null },
      b: { t: 21, until: now - 1 },
      c: { t: 90, until: null },
    },
    resets: {
      r: { tries: 1, wins: [saved, now + DAY], cut: { at: saved, minutes: 1 }, last: saved },
    },
    alerts: { x: { since: saved, seen: saved, sent: saved } },
    emptySince: saved,
    presence: { p: { in: false, goneAt: saved } },
    names: { Ancien: 'Pièce 9' },
    versions: [[now - 9 * DAY, '0.1.40']],
  };
  const found = () => readSuite(copy(raw), now);
  const empty = (born) => ({
    versions: [[born, '0.1.48']],
    names: {},
    days: {},
    holds: {},
    resets: {},
    alerts: {},
    changes: {},
    powerSeen: {},
    heat: {},
    chill: {},
    presence: {},
    emptySince: null,
  });
  const memory = empty(back);
  assert.equal(mergeSuite(memory, found(), { at: saved, now }), true);
  assert.deepEqual(Object.keys(memory.holds), ['a']);
  // Jamais un radiateur laissé coupé.
  assert.deepEqual([memory.resets.r.cut, memory.resets.r.wins], [null, [saved]]);
  assert.deepEqual([memory.emptySince, memory.alerts.x.sent], [saved, saved]);
  assert.equal(memory.alerts.x.seen, now, 'pas oubliée, donc pas renvoyée');
  // Alerte revue ici entre-temps, et personne absente : les heures d'origine restent.
  const busy = empty(back);
  busy.alerts.x = { since: now, seen: now, sent: 0 };
  busy.presence.p = { in: false, goneAt: null };
  mergeSuite(busy, found(), { at: saved, now });
  assert.deepEqual(busy.alerts.x, { since: saved, seen: now, sent: saved });
  assert.equal(busy.presence.p.goneAt, saved);
  const older = empty(now - 5 * DAY);
  assert.equal(mergeSuite(older, found(), { at: saved, now }), false);
  assert.deepEqual([older.holds, older.emptySince], [{}, null]);
  assert.deepEqual([older.versions.length, older.names.Ancien], [2, 'Pièce 9']);
});

test('historique relu du plus récent au plus ancien : mêmes totaux, et jamais un faux total', async () => {
  const noon = new Date('2027-01-01T18:00').getTime();
  const watts = 1200;
  const read = async (key, minutes, offset) => {
    const to = noon - offset * MIN;
    const list = [];
    for (let t = noon - 31 * DAY; t < noon; t += 5 * MIN)
      if (t > to - minutes * MIN && t <= to)
        list.push({ created_at: new Date(t).toISOString(), value: watts });
    return list;
  };
  const circuits = { p: { on: true, power: 0, items: ['a'] } };
  const start = (past = {}) => ({
    last: noon,
    days: {},
    past: { p: { since: noon, left: 30, from: noon, ...past } },
    spans: {},
  });
  const ranges = [];
  const use = start();
  assert.equal(useOf(use, circuits, ['a'], noon).today.reading, true);
  await readPast(use, 'p', { ranges, now: noon, read });
  const first = useOf(use, circuits, ['a'], noon);
  assert.deepEqual(
    [first.today.reading, first.week.reading, first.week.cost],
    [undefined, true, null],
  );
  assert.ok(Math.abs(first.today.kwh - 18 * 1.2) < 0.2);
  while (await readPast(use, 'p', { ranges, now: noon, read }));
  const done = useOf(use, circuits, ['a'], noon);
  assert.equal(done.month.reading, undefined);
  for (const d of done.days.slice(2, -1))
    assert.ok(Math.abs(d.kwh - 28.8) < 0.01, `${d.day} ${d.kwh}`);

  // Repris d'un fichier d'il y a trois jours, au milieu ou après la lecture : toujours les mêmes totaux.
  const source = start({ since: noon - 3 * DAY });
  source.last = noon - 3 * DAY;
  while (
    await readPast(source, 'p', {
      ranges,
      now: noon - 3 * DAY,
      read: async (k, m, o) => await read(k, m, o + 3 * 1440),
    })
  );
  for (const before of [0, 1, 2, 5, 30]) {
    const mine = start();
    for (let i = 0; i < before; i += 1) await readPast(mine, 'p', { ranges, now: noon, read });
    mergeUse(mine, copy(source), { now: noon, read: () => true });
    while (await readPast(mine, 'p', { ranges, now: noon, read }));
    mergeUse(mine, copy(source), { now: noon, read: () => true });
    while (await readPast(mine, 'p', { ranges, now: noon, read }));
    const all = useOf(mine, circuits, ['a'], noon);
    assert.ok(Math.abs(all.week.kwh - done.week.kwh) < 0.5, `${before} : ${all.week.kwh}`);
    assert.ok(Math.abs(all.month.kwh - done.month.kwh) < 30, `${before} : ${all.month.kwh}`);
    assert.equal(all.month.reading, undefined);
  }
});
