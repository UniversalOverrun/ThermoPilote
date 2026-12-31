import assert from 'node:assert/strict';
import test from 'node:test';

import { placeName } from '../src/cartes.js';
import { normalizeHouse } from '../src/reglages.js';
import { LOOKS } from '../src/styles.js';
import { drawHouse } from '../src/vue.js';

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
