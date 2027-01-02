// Les mêmes symboles sur la maison et sur le cadran d'une pièce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPng } from '../src/image.js';
import { SIGNS } from '../src/symboles.js';
import { drawThermostat } from '../src/thermostat.js';
import { drawHouse, roomFacts } from '../src/vue.js';
import { maison } from './aide.js';

const signsIn = (svg) => [...svg.matchAll(/data-sign="(\w+)"/g)].map((m) => m[1]);
const state = (more = {}) => {
  const house = maison();
  const sensor = house.items.find((i) => i.k === 'sensor' && i.l === house.rooms[0].l)?.id;
  const heater = {
    rooms: ['salon'],
    ids: ['x'],
    target: 19,
    real: true,
    realPower: 900,
    ...more.heater,
  };
  return {
    sensor,
    house,
    config: {},
    live: {
      temps: { salon: { t: 18 } },
      faults: [],
      decision: { heaters: [heater], rooms: {} },
      ...more.live,
    },
  };
};

test('chaque état a sa pastille, la même sur la maison et sur le cadran', async () => {
  const cases = [
    [{}, []],
    [{ live: { windows: { salon: true } } }, ['window']],
    [{ live: { others: { salon: 1 } } }, ['other']],
    [{ live: { health: { salon: { low: true } } } }, ['low']],
    [{ live: { health: { salon: { lost: 'muet 9 j' } } } }, ['lost']],
    [{ heater: { forced: true, real: false } }, ['stop']],
    [{ live: { windows: { salon: true }, others: { salon: 1 } } }, ['window', 'other']],
  ];
  for (const [more, wanted] of cases) {
    const s = state(more);
    const facts = roomFacts(s, s.house.rooms[0]);
    assert.equal(facts.heating, more.heater?.real !== false);
    const dial = drawThermostat({ name: 'Salon', t: 18, target: 19, state: { label: 'x' }, facts });
    assert.deepEqual(signsIn(dial), wanted);
    assert.deepEqual(signsIn(drawHouse(s, { names: 'cotes' })), wanted);
    assert.match(dial, facts.heating ? /data-flame="on"/ : /data-flame="off"/);
  }
});

test('trois flammes : chauffe, allumé sans consommation mesurée, éteint', () => {
  const cases = [
    [{ real: true, realPower: 900 }, {}, 'on'],
    [{ real: true, realPower: 0 }, {}, 'wait'],
    [{ real: true, realPower: 0 }, { warming: { x: true } }, 'on'], // courte pause d'un radiateur qui chauffe
    [{ real: true, realPower: null }, {}, 'on'], // contacteur sans aucune mesure : allumé, c'est tout ce que l'on sait
    [{ real: false, realPower: 0 }, {}, 'off'],
  ];
  for (const [heater, live, wanted] of cases) {
    const s = state({ heater, live });
    const facts = roomFacts(s, s.house.rooms[0]);
    assert.equal(facts.flame, wanted);
    const dial = drawThermostat({ name: 'Salon', t: 18, target: 19, state: { label: 'x' }, facts });
    for (const svg of [dial, ...['cotes', 'bulles'].map((names) => drawHouse(s, { names }))])
      assert.match(svg, new RegExp(`data-flame="${wanted}"`));
  }
});

test('tous les symboles à la fois tiennent entre le cadran et les modes', async () => {
  const facts = { heated: true, flame: 'on' };
  for (const key of Object.keys(SIGNS)) facts[key] = true;
  const svg = drawThermostat({ name: 'Salon', t: 18, target: 19, state: { label: 'x' }, facts });
  const circles = [...svg.matchAll(/data-sign="\w+"><circle cx="(\d+)" cy="([\d.]+)" r="(\d+)"/g)];
  assert.equal(circles.length, Object.keys(SIGNS).length);
  for (const [, x, y, r] of circles) {
    assert.ok(Number(x) + Number(r) < 600);
    assert.ok(Number(y) + Number(r) < 540 && Number(y) - Number(r) > 0);
  }
  assert.ok((await toPng(svg)).length > 1000);
});
