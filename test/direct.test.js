import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawLive } from '../src/graphes.js';
import { liveRows } from '../src/widgets.js';
import { MIN } from '../src/temps.js';
import { maison } from './aide.js';

const now = Date.now();
const heater = (id, room, more) => ({
  id,
  ids: [id],
  rooms: [room],
  real: true,
  realPower: 1400,
  power: 1400,
  readAt: now - MIN,
  changedAt: now - 20 * MIN,
  ...more,
});

test('en direct : mesuré, estimé juste après l’allumage, allumé à 0 W et inconnu', () => {
  const house = maison();
  for (const i of house.items) if (i.k === 'heater') i.dev ||= `c-${i.id}`;
  const rows = liveRows({
    now,
    house,
    use: { salon: {}, cuisine: {}, chambre: {} },
    live: {
      decision: {
        waters: [
          { id: 'wh', name: 'Chauffe-eau', dev: 'eau', real: false, realPower: 0, readAt: now },
        ],
        heaters: [
          heater('h1', 'salon'),
          heater('h2', 'cuisine', { realPower: 0, readAt: now - 9 * MIN, changedAt: now - MIN }),
          heater('h3', 'chambre', { realPower: 0 }),
        ],
      },
    },
  });
  assert.deepEqual(
    rows.map((r) => [r.value, r.estimated, r.idle]),
    [
      [0, false, false],
      [1400, false, false],
      [1400, true, false],
      [0, false, true],
    ],
  );
  const svg = drawLive({ rows, look: 'epure' });
  assert.match(svg, /≈ 2.800 W/); // total, estimé comme une de ses parties
  const many = Array.from({ length: 14 }, (_, i) => ({ name: `P${i}`, slot: i, value: 100 }));
  assert.match(drawLive({ rows: many, look: 'neon' }), /6 autres/);
  assert.match(drawLive({ rows: [{ name: 'A', slot: 1, value: null }] }), />\?</);
});
