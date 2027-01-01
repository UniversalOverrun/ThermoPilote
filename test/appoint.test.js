import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fastest, otherHeat } from '../src/appoint.js';
import { detectDrop } from '../src/fenetres.js';

const MIN = 60e3;
/** Joue des mesures toutes les 5 minutes. `steps` : [minutes, °C/h, options]. Rend { seen, end, t }. */
function play(steps, { t = 18, limit = null, step = 5, now = 1e12 } = {}) {
  const memory = {};
  const states = [];
  for (const [minutes, speed, more = {}] of steps)
    for (let m = 0; m < minutes; m += step) {
      now += step * MIN;
      t += (speed * step) / 60;
      const shown = Math.round(t * 10) / 10;
      states.push(otherHeat(memory, 'a', { t: shown, heating: false, limit, ...more }, now));
    }
  return { seen: states.some(Boolean), end: states.at(-1), t, states };
}

test('appoint : une pièce monte sans son radiateur', () => {
  const { states, end } = play([
    [180, 0],
    [60, 2],
    [120, 0],
  ]);
  assert.ok(!states.slice(0, 36).some(Boolean));
  assert.ok(states.slice(36, 48).some(Boolean));
  assert.ok(end, 'dure tant que la pièce reste plus chaude');
  const back = play([
    [180, 0],
    [60, 2],
    [240, -0.5],
  ]);
  assert.equal(back.end, false);
});

test('appoint : ce qui est normal n’est pas un appoint', () => {
  const on = { heating: true };
  // Chauffe habituelle, puis radiateur encore chaud.
  assert.ok(
    !play(
      [
        [60, 0],
        [90, 2, on],
        [30, 1],
        [120, -0.3],
      ],
      { limit: 5 },
    ).seen,
  );
  // Fenêtre refermée : la pièce remonte toute seule.
  assert.ok(
    !play([
      [180, 0],
      [15, -12, { airing: true }],
      [45, 3.5],
    ]).seen,
  );
  // Chute sans fenêtre vue : elle ne fait que revenir à sa température d'avant.
  assert.ok(
    !play([
      [180, 0],
      [15, -6],
      [60, 1.4],
    ]).seen,
  );
  // Pièce d'à côté qui vient de chauffer, plus chaude.
  assert.ok(
    !play([
      [180, 0],
      [60, 2, { helped: true }],
    ]).seen,
  );
  // Montée lente de la journée.
  assert.ok(!play([[600, 0.3]]).seen);
});

test('appoint en plus du radiateur : bien plus vite que d’habitude', () => {
  const climbs = Array.from({ length: 6 }, () => [0, 2, 1, 1, 5, 18, 1000]);
  assert.equal(fastest(climbs.slice(0, 4)), null);
  const limit = fastest(climbs, 1000);
  assert.equal(limit, 5);
  assert.equal(fastest(climbs, 2000), 10, 'radiateur changé pour un plus puissant');
  const on = { heating: true };
  assert.ok(!play([[60, 3, on]], { limit }).seen);
  assert.ok(play([[40, 7, on]], { limit }).seen);
  assert.ok(!play([[40, 7, on]], { limit: null }).seen, 'vitesse habituelle pas encore connue');
  assert.equal(
    play(
      [
        [30, 7, on],
        [90, 0, on],
      ],
      { limit },
    ).end,
    false,
  );
});

test('appoint éteint : la baisse ne passe pas pour une fenêtre ouverte', () => {
  const run = (other) => {
    const memory = {};
    let open = false;
    for (let m = 0; m <= 180; m += 5) {
      const t = m <= 150 ? 22 : 22 - ((m - 150) / 15) * 1.2;
      open ||= detectDrop(
        memory,
        t,
        { drop: 1, pause: 30, other: other && m < 155 },
        m * MIN + 1e12,
      );
    }
    return open;
  };
  assert.equal(run(false), true);
  assert.equal(run(true), false);
});
