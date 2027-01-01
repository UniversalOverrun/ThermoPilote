// Le fichier d'aide et l'import : ce qui est lu, caché, coupé ou remis (0.1.47).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { config, maison } from './aide.js';
import { createArchive } from '../src/archive.js';
import { changesOf, pour, readGladys } from '../src/dossier.js';
import {
  allMarks,
  makeExport,
  mask,
  masker,
  namesIn,
  readExport,
  readLines,
  unnamed,
} from '../src/partage.js';
import { HOUR, MIN } from '../src/temps.js';

const DAY = 24 * HOUR;
const copy = (x) => JSON.parse(JSON.stringify(x));
const now = new Date('2027-01-01T16:00').getTime();
const refs = ['t-salon', 't-cuisine', 't-chambre', 'c-salon', 'c-cuisine', 'c-chambre', 'c-eau'];
const devices = [...refs, 'compteur'].map((r) => ({ id: `id-${r}`, features: [{ selector: r }] }));
const known = new Set([...refs, 'compteur']);
const make = (over = {}) =>
  copy({
    ...makeExport({
      at: now,
      version: '0.1.47',
      home: 'ici',
      house: maison(),
      config: config({ control: true }),
      memory: { rates: { salon: 1.4 } },
      devices,
    }),
    ...over,
  });
const here = (over = {}) => ({
  known,
  marks: allMarks(devices),
  home: 'nouvelle',
  house: maison(),
  config: config({ control: false }),
  ...over,
});

test('Gladys : le récent en détail, l’ancien résumé, et tout ce qui manque est dit', async () => {
  const asked = [];
  // Un contacteur qui change chaque minute depuis un an, comme Gladys le rend : les plus anciens d'abord.
  const client = {
    async states(key, minutes, offset, { most = 3000, group } = {}) {
      asked.push([key, minutes, offset, most, group]);
      if (key === 'muet') throw new Error('Gladys ne répond pas');
      const from = now - (offset + minutes) * MIN;
      if (key === 'contact')
        return Array.from({ length: Math.min(most, minutes) }, (_, i) => ({
          created_at: new Date(from + i * MIN).toISOString(),
          value: i % 2,
        }));
      return [
        {
          created_at: new Date(from).toISOString(),
          value: 5,
          min_value: 1,
          max_value: 9,
          count_value: group ? 4 : 1,
        },
        { created_at: new Date(from + 1).toISOString(), value: null, count_value: 0 },
      ];
    },
  };
  const seen = [];
  const found = await readGladys({
    client,
    keys: ['compteur', 'contact', 'muet'],
    binary: (k) => k === 'contact',
    now,
    rest: 0,
    steps: (done, total) => seen.push(`${done}/${total}`),
  });
  assert.deepEqual(seen, ['0/3', '1/3', '2/3', '3/3']);
  assert.deepEqual(found.missing, ['muet']);
  const meter = found.values.compteur;
  assert.equal(meter.length, 4);
  assert.deepEqual(meter.at(-1), [now - 2 * DAY, 5]); // deux jours : chaque mesure
  assert.deepEqual(meter[0], [now - 365 * DAY, 5, 1, 9]); // un an : moyenne, minimum, maximum
  const last = found.values.contact.at(-1)[0];
  assert.ok(now - last <= 2 * MIN, 'le plus récent est là');
  assert.match(found.cut.contact[0], /rien avant/);
  assert.ok(!found.cut.compteur);

  const dead = await readGladys({
    client: {
      states: async () => {
        asked.push('x');
        throw new Error('x');
      },
    },
    keys: ['a', 'b', 'c', 'd', 'e'],
    binary: () => false,
    now,
    rest: 0,
  });
  assert.equal(dead.missing.length, 5);
  assert.equal(asked.filter((x) => x === 'x').length, 3, 'Gladys en panne : on n’insiste pas');
});

test('gros fichier écrit par morceaux : le même texte, sans bloquer', async () => {
  const file = make({
    use: 'probleme',
    year: Array.from({ length: 1001 }, (_, t) => ({ t, rooms: { salon: [18, 0, 19] } })),
    gladys: { values: { 'c-salon': Array.from({ length: 450 }, (_, i) => [i, i]) }, missing: [] },
    live: { outside: { t: 4, rise: 5 }, rien: undefined, vide: [] },
  });
  assert.deepEqual(JSON.parse((await pour(file)).join('')), copy(file));
  const names = namesIn(maison());
  const codes = { 'c-salon': 'appareil-1' };
  assert.deepEqual(
    JSON.parse((await pour(unnamed(file), masker(names, codes))).join('')),
    copy(mask(file, names, codes)),
  );
});

test('fichier masqué : personnes, mots courants, libellés et numéro de la maison', () => {
  const house = maison({ people: [{ id: 'p', name: 'Zoé', how: 'user', ref: 'zoé' }] });
  const long = 'zigbee2mqtt-temperature-camille-decimal';
  const file = {
    ...make({ house }),
    live: {
      people: [{ name: 'Zoé', ref: 'zoé' }],
      sensors: [{ dev: long, label: 'Temperature_Camille', room: 'Salon' }],
      water: { dev: 'switch-2', reading: { label: 'Chauf Eau (Switch)', measure: 'power-2' } },
    },
    devices: [{ selector: 'switch', category: 'switch', type: 'binary' }],
    journal: [[1, `Salon : Travailler : Zoé, Switch vu, ${long}`]],
    gladys: { values: { switch: [[1, 2]] } },
  };
  const codes = {
    switch: 'appareil-1',
    'switch-2': 'appareil-2',
    'power-2': 'appareil-3',
    zoé: 'appareil-4',
    [long]: 'appareil-5',
  };
  const sent = mask(file, namesIn(house), codes, { [long]: 'temperature-sensor' });
  assert.equal(sent.live.people[0].name, 'Personne 1');
  assert.equal(sent.live.people[0].ref, 'appareil-4');
  assert.equal(sent.live.sensors[0].label, 'appareil-5, temperature-sensor');
  assert.equal(sent.live.water.reading.label, 'appareil-3');
  assert.equal(sent.devices[0].category, 'switch');
  assert.equal(sent.journal[0][1], 'Pièce 1 : Travailler : Personne 1, Switch vu, appareil-5');
  assert.deepEqual(Object.keys(sent.gladys.values), ['appareil-1']);
  assert.equal(sent.home, null);
  assert.deepEqual(sent.marks, []);
  assert.ok(!/camille|zoé/i.test(JSON.stringify(sent)));
});

test('import : la commande seulement dans la même maison, et avec un accord', () => {
  const same = readExport(make(), here());
  assert.ok(same.shown.same && same.shown.ask);
  assert.ok(!('control' in same.config), 'sans accord, comme ici');
  assert.equal(readExport(make(), here({ control: true })).config.control, true);

  // Une autre maison avec les mêmes noms d'appareils.
  const other = here({ control: true, marks: allMarks([{ id: 'x' }, { id: 'y' }]) });
  assert.equal(readExport(make(), other).config.control, false);
  // Fichier de la 0.1.46 : tous ses appareils sont connus ici.
  const old = make();
  delete old.marks;
  assert.equal(readExport(old, here()).shown.same, true);
  assert.equal(readExport(old, here({ known: new Set(['t-salon']) })).shown.same, false);
  assert.equal(readExport(make({ masked: true }), here({ control: true })).config.control, false);
});

test('import : une partie absente ne change rien ici', () => {
  const lone = make();
  for (const k of ['house', 'config', 'learned']) delete lone[k];
  lone.journal = [[now - HOUR, 'Salon : Assez chaud']];
  const found = readExport(lone, here());
  assert.deepEqual(found.shown.parts, ['journal']);
  assert.equal(found.learned, null);
  assert.deepEqual(found.config, {});
  assert.equal(found.house.rooms.length, 3);
  assert.throws(() => readExport(lone, here({ marks: new Set() })), /sans le plan/);
  const none = { kind: 'thermopilote', v: 1, home: 'nouvelle' };
  assert.throws(() => readExport(none, here()), /rien à importer/);
  const bare = make();
  delete bare.learned;
  assert.equal(readExport(bare, here()).learned, null);
});

test('journal et relevés importés : sans doublon, et retirés si on annule', async () => {
  const files = {};
  const store = {
    read: async (k, d) => (files[k] ? copy(files[k]) : d),
    write: async (k, v) => (files[k] = copy(v)),
    remove: async (k) => delete files[k],
  };
  const archive = createArchive(store);
  const row = (t) => ({ t, rooms: { salon: [18, 0, 19] } });
  await archive.add(now - 40 * DAY, row(now - 40 * DAY), []);
  await archive.add(now, row(now), [[now, 'ici']]);
  const before = copy(await archive.year(now));
  const lines = readLines(
    {
      year: [
        row(now - 40 * DAY + MIN),
        row(now - 3 * DAY),
        row(now - 400 * DAY),
        row(now + DAY),
        { t: 'x' },
      ],
      journal: [
        [now, 'ici'],
        [now - DAY, 'Salon : Assez chaud', { t: 18.2, x: 1, mal: {} }],
        ['x', 'y'],
        [now - DAY, 5],
      ],
    },
    now,
  );
  assert.equal(lines.rows.length, 2);
  assert.deepEqual(lines.events[1], [now - DAY, 'Salon : Assez chaud', { t: 18.2, x: 1 }]);
  assert.deepEqual(await archive.merge(now, lines, 7), { rows: 1, events: 1 });
  assert.deepEqual(await archive.merge(now, lines, 8), { rows: 0, events: 0 });
  const both = await archive.year(now);
  assert.deepEqual(
    both.rows.map((r) => r.t),
    [now - 40 * DAY, now - 3 * DAY, now],
  );
  await archive.remove(now, 7);
  assert.deepEqual(copy(await archive.year(now)), before);
  // À l'arrêt, les dernières lignes ne sont pas perdues.
  await archive.close(now, [[now, 'fin']]);
  assert.equal((await createArchive(store).year(now)).events.at(-1)[1], 'fin');
});

test('réglages changés : ancienne et nouvelle valeur, par nom', () => {
  const next = maison();
  next.rooms[0].t[0] = 20;
  next.rooms.reverse();
  assert.deepEqual(changesOf(maison(), next), ['rooms, Salon, t, 0 : 19 → 20']);
});
