import assert from 'node:assert/strict';
import test from 'node:test';

import { validateWidgetImage } from '@gladysassistant/integration-sdk';

import { alertData, newAlerts } from '../src/alertes.js';
import { placeName } from '../src/cartes.js';
import { HOUSE_GRAPHS, drawHouseGraph, houseRows } from '../src/graphes.js';
import { toPng } from '../src/image.js';
import { normalizeHouse } from '../src/reglages.js';
import { LOOKS } from '../src/styles.js';
import { drawHouse } from '../src/vue.js';
import { perLine } from '../src/widgets.js';

const room = (id, name, more = {}) => ({ id, name, x: 0, y: 0, w: 3, h: 3, l: 0, ...more });
const placesOf = (house) => Object.fromEntries(house.rooms.map((r) => [r.id, r.place]));

test('cartes : plusieurs chambres et toilettes ont chacune leur place', () => {
  const house = normalizeHouse({
    rooms: [
      room('a', 'Chambre Kalia'),
      room('b', 'Chambre 1'),
      room('c', 'Chambre amis'),
      room('d', 'Toilettes haut'),
      room('e', 'WC'),
      room('f', 'Zorglub'),
    ],
  });
  assert.deepEqual(placesOf(house), {
    a: 'bedroom2',
    b: 'bedroom1',
    c: 'bedroom3',
    d: 'wc1',
    e: 'wc2',
    f: 'other1',
  });
  assert.equal(placeName('bedroom2').fr, 'Chambre 2');
});

test('cartes : supprimer, ajouter ou renommer une pièce ne déplace pas les autres', () => {
  const before = normalizeHouse({ rooms: [room('a', 'Chambre'), room('b', 'Chambre bébé')] });
  const [, b] = before.rooms;
  const after = normalizeHouse({
    rooms: [room('n', 'Chambre neuve'), { ...b, name: 'Bureau de Léa' }],
  });
  assert.deepEqual(placesOf(after), { n: 'bedroom1', b: 'bedroom2' });
  // Un type choisi à la main change la place.
  const typed = normalizeHouse({ rooms: [{ ...b, types: ['office'] }] });
  assert.deepEqual(placesOf(typed), { b: 'office1' });
});

test('cartes : trop de pièces du même type, puis plus aucune place', () => {
  const rooms = Array.from({ length: 20 }, (_, i) => room(`r${i}`, 'Chambre'));
  const places = normalizeHouse({ rooms }).rooms.map((r) => r.place);
  assert.equal(places[7], 'bedroom8');
  assert.equal(places[8], 'other1');
  assert.equal(new Set(places.slice(0, 16)).size, 16);
  assert.deepEqual(places.slice(16), ['', '', '', '']);
});

const boxesOf = (svg) =>
  [
    ...svg.matchAll(
      /<g data-room="[^"]*"><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g,
    ),
  ].map((m) => m.slice(1).map(Number));

test('bulles : aucune ne cache une autre ni ne sort du dessin, dans tous les affichages', () => {
  const names = ['Entrée', 'Salon Salle À Manger', 'Cuisine ouverte', 'WC', 'Chambre parents'];
  const many = Array.from({ length: 16 }, (_, i) =>
    room(`r${i}`, `${names[i % 5]} ${i}`, {
      l: Math.floor(i / 8),
      x: (i % 4) * 2.2,
      y: Math.floor((i % 8) / 4) * 2.2,
      w: 2.2,
      h: 2.2,
    }),
  );
  const small = [many[0], many[1], many[4], many[8], many[9]];
  for (const rooms of [many, small]) {
    const house = normalizeHouse({ levels: ['Rez-de-chaussée', 'Étage'], rooms });
    const live = {
      temps: Object.fromEntries(house.rooms.map((r) => [r.id, { t: 18.4, estimated: true }])),
      windows: Object.fromEntries(house.rooms.map((r) => [r.id, true])),
      decision: { heaters: house.rooms.map((r) => ({ ids: [], rooms: [r.id], target: 18.5 })) },
    };
    const draw = (options) => {
      const svg = drawHouse({ house, live, config: {} }, options);
      const boxes = boxesOf(svg);
      const said = JSON.stringify({ n: rooms.length, ...options });
      const shown = house.rooms.filter((r) => options.level == null || r.l === options.level);
      assert.equal(boxes.length, shown.length, said);
      boxes.forEach(([x, y, w, h], i) => {
        assert.ok(x >= 0 && y >= 0 && x + w <= 1280 && y + h <= 720, `${said} sort du dessin`);
        for (const [X, Y, W, H] of boxes.slice(i + 1))
          assert.ok(x + w <= X || X + W <= x || y + h <= Y || Y + H <= y, `${said} se touchent`);
      });
    };
    for (const floors of ['superposes', 'decales'])
      for (const turns of [0, 1, 2, 3]) draw({ floors, turns, text: turns === 1 ? 1.25 : 1 });
    draw({ level: 0 });
    for (const look of Object.keys(LOOKS)) draw({ look });
  }
});

test('graphiques de la maison : tous les styles, peu ou beaucoup de pièces, couleurs fixes', async () => {
  const day = { hc: 2, hp: 1, kwh: 3, hours: 2 };
  const use = {
    today: day,
    week: day,
    month: day,
    days: Array.from({ length: 30 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, '0')}`,
      ...day,
    })),
    dial: Array(48).fill(20),
  };
  const now = new Date('2026-12-30T12:00').getTime();
  for (const count of [1, 5, 12]) {
    const rooms = Array.from({ length: count }, (_, i) => ({ id: `r${i}`, name: `Pièce <${i}>` }));
    const state = {
      house: { rooms },
      use: { wh: use, ...Object.fromEntries(rooms.map((r) => [r.id, use])) },
      history: Object.fromEntries(
        rooms.map((r) => [
          r.id,
          [
            [now - 6e5, 18],
            [now, 18.5],
          ],
        ]),
      ),
    };
    const { rows, temps } = houseRows(state);
    assert.deepEqual(
      rows.map((r) => r.slot),
      [0, ...rooms.map((_, i) => i + 1)],
    );
    assert.equal(temps[0].slot, rows[1].slot);
    // Compteur général : le reste de la maison en plus, jamais négatif, et le total de toute la maison.
    const twice = (d) => ({ ...d, hc: d.hc * 20, hp: 0, kwh: d.hc * 20 });
    const whole = {
      today: twice(day),
      week: twice(day),
      month: twice(day),
      days: use.days.map(twice),
      dial: [],
    };
    const full = houseRows({ ...state, whole }).rows;
    const last = full.at(-1);
    assert.equal(last.name, 'Autre consommation');
    assert.deepEqual([last.use.today.hc, last.use.today.hp], [40 - 2 * (count + 1), 0]);
    assert.equal(
      houseRows({ ...state, whole: { ...whole, reading: true } }).rows.length,
      count + 1,
    );
    for (const kind of ['cadran', 'anneau', 'anneaux', 'barres']) {
      const svg = drawHouseGraph(kind, { rows: full, ranges: [], now, look: 'epure' });
      assert.doesNotMatch(svg, /NaN|undefined|Infinity|height="-|chauffage et eau/i, kind);
      assert.match(svg, /consommation/);
    }
    for (const kind of Object.keys(HOUSE_GRAPHS))
      for (const look of Object.keys(LOOKS)) {
        const svg = drawHouseGraph(kind, { rows, temps, ranges: [], now, look });
        assert.doesNotMatch(svg, /NaN|undefined|Infinity|<\d/, `${kind} ${look} ${count}`);
        if (count === 12 && kind !== 'courbe') assert.match(svg, /6 autres/);
      }
    const png = await toPng(drawHouseGraph('cadran', { rows, temps, ranges: [], now }));
    assert.deepEqual(validateWidgetImage(png.toString('base64')), []);
  }
});

test('alertes : une fois par panne, rappel des urgentes, rien pour un défaut bref', () => {
  const MIN = 6e4;
  const memory = {};
  const send = (faults, now) => {
    const due = newAlerts(memory, faults, now);
    for (const a of due) memory[a.key].sent = now;
    return due.map((a) => alertData(a));
  };
  const sensor = (d) => ({ key: 'capteur:c', text: `Cuisine : capteur muet depuis ${d} jours` });
  const stuck = { key: 'chauffage:h', text: 'Salon : consomme 900 W. Contacteur peut-être collé' };
  const start = 1e12;
  assert.deepEqual(send([sensor(1), stuck], start), []);
  const first = send([sensor(1), stuck], start + 5 * MIN);
  assert.deepEqual(
    first.map((a) => a.level),
    ['urgent', 'info'],
  );
  assert.match(first[1].message, /^Thermopilote : Cuisine/);
  let later = 0;
  for (let m = 10; m < 25 * 60; m += 5) {
    const again = send([sensor(2), stuck], start + m * MIN);
    later += again.length;
    for (const a of again) assert.match(a.message, /Salon.*toujours là/);
  }
  assert.equal(later, 1);
  // Un défaut de deux minutes, puis plus rien : jamais envoyé, et oublié.
  const end = start + 50 * 60 * MIN;
  send([{ key: 'compteur', text: 'x' }], end);
  assert.deepEqual(send([], end + 2 * MIN), []);
  send([], end + 90 * MIN);
  assert.deepEqual(memory, {});
  assert.deepEqual(send([sensor(3)], end + 95 * MIN), []);
  assert.equal(send([sensor(3)], end + 100 * MIN).length, 1);
});

test('une info par ligne : chaque phrase à la ligne, sauf le point d’un nom', () => {
  assert.equal(
    perLine('Mode Éco : il est 17.2 h. Retour le 2 janv. à 15h00. Ch. Nord : éteint. ≈ : estimé.', [
      'Ch. Nord',
    ]),
    'Mode Éco : il est 17.2 h.\nRetour le 2 janv. à 15h00.\nCh. Nord : éteint.\n≈ : estimé.',
  );
});
