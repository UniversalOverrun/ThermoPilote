// Pièces de toutes formes : calculs, réglages gardés, dessin, et même code dans la page web.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { edgesOf, inRoom, isShape, overlap, shapeOf } from '../src/formes.js';
import { neighbours, roomOf, sharedFloor, sharedWall, sides } from '../src/maison.js';
import { normalizeHouse } from '../src/reglages.js';
import { drawHouse } from '../src/vue.js';

// Maison inventée, avec un couloir à 45° au milieu.
const ROOMS = {
  sejour: [
    [0, 0],
    [5, 0],
    [5, 3],
    [4, 4],
    [0, 4],
  ],
  chambre: [
    [5, 0],
    [10, 0],
    [10, 4],
    [8, 6],
    [5, 3],
  ],
  couloir: [
    [4, 4],
    [5, 3],
    [8, 6],
    [7, 7],
  ],
  bureau: [
    [0, 4],
    [4, 4],
    [7, 7],
    [0, 7],
  ],
};
const house = (items = [], more = []) =>
  normalizeHouse({
    levels: ['Bas', 'Haut'],
    rooms: [...Object.entries(ROOMS).map(([id, pts]) => ({ id, name: id, l: 0, pts })), ...more],
    items,
  });
const room = (h, id) => h.rooms.find((r) => r.id === id);

test('la page web fait les mêmes calculs que les décisions', async () => {
  const block = async (path) => {
    const text = await readFile(new URL(path, import.meta.url), 'utf8');
    const part = text.slice(text.indexOf('// formes:début'), text.indexOf('// formes:fin'));
    assert.ok(part.length > 1000);
    return part.replace(/\s+/g, '').replace(/,(?=[)\]}])/g, '');
  };
  assert.equal(await block('../web/index.html'), await block('../src/formes.js'));
});

test('un mur incliné sépare deux pièces sur toute sa longueur, et sa porte les relie', () => {
  const h = house([{ id: 'p', k: 'door', l: 0, x: 6.5, y: 4.5, a: 45 }]);
  const [couloir, chambre] = [room(h, 'couloir'), room(h, 'chambre')];
  assert.ok(Math.abs(sharedWall(h, couloir, chambre) - Math.hypot(3, 3)) < 0.3);
  assert.deepEqual(new Set(sides(h, h.items[0])), new Set([couloir, chambre]));
  assert.equal(neighbours(h, chambre)[0].link, 'door');
  assert.equal(sharedWall(h, room(h, 'sejour'), room(h, 'sejour')), 0);
  // Dans le rectangle qui entoure le couloir, mais pas dans le couloir.
  assert.equal(roomOf(h, { l: 0, x: 7.5, y: 3.5 }), chambre);
  assert.ok(!overlap(couloir, chambre) && !inRoom(couloir, { l: 0, x: 7.5, y: 3.5 }));
});

test('étages : seule la vraie surface commune compte', () => {
  const h = house([], [{ id: 'haut', name: 'haut', l: 1, x: 0, y: 0, w: 10, h: 7 }]);
  const area = (id) => sharedFloor(h, room(h, id), room(h, 'haut'));
  assert.ok(Math.abs(area('couloir') - 6) < 0.6);
  assert.ok(Math.abs(area('sejour') - 19.5) < 0.6);
});

test('réglages : contour et verrou gardés, contour impossible ignoré, anciens plans inchangés', () => {
  const plain = { id: 'a', name: 'A', x: 1, y: 1, w: 4, h: 3 };
  const kept = (more) => normalizeHouse({ rooms: [{ ...plain, ...more }] }).rooms[0];
  assert.ok(!('pts' in kept({})) && !('lock' in kept({})));
  assert.equal(kept({ lock: true }).lock, true);
  const { pts, x, y, w, h } = kept({
    pts: [
      [2, 2],
      [6, 2],
      [7, 5],
      [2, 5],
    ],
  });
  assert.deepEqual({ pts: pts.length, x, y, w, h }, { pts: 4, x: 2, y: 2, w: 5, h: 3 });
  // Murs croisés, deux points, valeurs fausses : la pièce reste un rectangle.
  for (const bad of [
    [
      [0, 0],
      [4, 4],
      [4, 0],
      [0, 4],
    ],
    [
      [0, 0],
      [4, 4],
    ],
    [
      [0, 0],
      ['x', 1],
      [3, 3],
    ],
    'x',
  ])
    assert.ok(!('pts' in kept({ pts: bad })));
  // Un rectangle droit écrit comme un contour redevient un rectangle ordinaire.
  assert.deepEqual(
    kept({
      pts: [
        [1, 1],
        [5, 1],
        [5, 4],
        [1, 4],
      ],
    }),
    kept({}),
  );
  // Relu après un export, rien ne change.
  const first = house([{ id: 'p', k: 'window', l: 0, x: 9, y: 5, a: 135 }]);
  assert.deepEqual(normalizeHouse(JSON.parse(JSON.stringify(first))), first);
  assert.equal(first.items[0].a, 135);
});

test('contours : pointe repliée et coin posé sur un autre mur refusés, coin en plus accepté', () => {
  assert.ok(
    isShape([
      [0, 0],
      [2, 0],
      [4, 0],
      [4, 3],
      [0, 3],
    ]),
  );
  assert.ok(
    !isShape([
      [0, 0],
      [4, 0],
      [2, 0],
      [2, 3],
    ]),
  );
  assert.ok(
    !isShape([
      [0, 0],
      [4, 0],
      [4, 3],
      [2, 0],
      [0, 3],
    ]),
  );
  assert.equal(edgesOf(shapeOf(ROOMS.couloir)).length, 4);
});

test('maison en 3D : murs inclinés dans les quatre sens, porte et fenêtre découpées', () => {
  const h = house([
    { id: 'p', k: 'door', l: 0, x: 6.5, y: 4.5, a: 45 },
    { id: 'f', k: 'window', l: 0, x: 9, y: 5, a: 135 },
    { id: 'c', k: 'heater', l: 0, x: 8.5, y: 5, a: 135 },
  ]);
  for (const turns of [0, 1, 2, 3]) {
    const svg = drawHouse({ house: h, live: {}, config: {} }, { turns });
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    for (const r of h.rooms) assert.match(svg, new RegExp(`<path data-room="${r.id}"`));
    // Dessinée ailleurs sur le plan, la même maison donne la même image.
    const away = h.rooms.map((r) => ({
      ...r,
      x: r.x + 3,
      y: r.y + 2,
      pts: r.pts.map(([x, y]) => [x + 3, y + 2]),
    }));
    const empty = { live: {}, config: {} };
    assert.equal(
      drawHouse({ ...empty, house: { ...h, rooms: away, items: [] } }, { turns }),
      drawHouse({ ...empty, house: { ...h, items: [] } }, { turns }),
    );
    const bare = drawHouse({ house: { ...h, items: [] }, live: {}, config: {} }, { turns });
    assert.ok(svg.split('<g ').length > bare.split('<g ').length + 2);
  }
});
