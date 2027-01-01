import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at } from './aide.js';
import { ignoreNear, otherHeat, settling, steamy } from '../src/appoint.js';
import { forgetStart } from '../src/apprentissage.js';
import { detectDrop, readWindows } from '../src/fenetres.js';
import { normalizeConfig } from '../src/reglages.js';

const MIN = 60e3;
const HOUR = 60 * MIN;
/** Joue des mesures toutes les 5 minutes. `steps` : [minutes, °C/h, options]. Rend { seen, end, t }. */
function play(steps, { t = 18, step = 5, now = 1e12 } = {}) {
  const memory = {};
  const states = [];
  for (const [minutes, speed, more = {}] of steps)
    for (let m = 0; m < minutes; m += step) {
      now += step * MIN;
      t += (speed * step) / 60;
      const shown = Math.round(t * 10) / 10;
      states.push(otherHeat(memory, 'a', { t: shown, heating: false, ...more }, now));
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

test('appoint allumé en plus du radiateur : vu dès que le radiateur se repose', () => {
  const on = { heating: true };
  const { states } = play([
    [60, 0, on],
    [30, 4, on],
    [120, 1.5],
  ]);
  assert.ok(!states.slice(0, 18).some(Boolean));
  assert.ok(states.at(-1));
  // Radiateur qui repart et chauffe encore une heure après : l'appoint est éteint.
  assert.equal(
    play([
      [180, 0],
      [60, 2],
      [90, 0, on],
    ]).end,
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

/** Une pièce minute par minute. `steps` : [minutes, °C/h, radiateur]. Rend la minute où une fenêtre est crue ouverte. */
function window(steps, t = 20) {
  const memory = {};
  let now = 1e12;
  let minute = 0;
  for (const [minutes, speed, heating = false] of steps)
    for (let m = 0; m < minutes; m++) {
      now += MIN;
      minute++;
      t += speed / 60;
      if (detectDrop(memory, Math.round(t * 10) / 10, { drop: 1, pause: 30, heating }, now))
        return minute;
    }
  return null;
}

test('sèche-linge ou douche : la fin de la chaleur n’est pas une fenêtre ouverte', () => {
  // 3 °C gagnés en 1 h 30 sans radiateur, puis perdus vite, et le radiateur qui reprend.
  const dryer = [
    [180, 0],
    [90, 2],
    [25, -7],
  ];
  assert.equal(window(dryer), null);
  assert.equal(window([...dryer, [20, -1.5, true]]), null);
  // Une douche : 2 °C en 10 minutes.
  assert.equal(
    window([
      [180, 0],
      [10, 12],
      [20, -6],
    ]),
    null,
  );
  // Une vraie fenêtre est toujours vue, même juste après.
  assert.ok(window([...dryer, [20, -12]]) > 295);
  assert.ok(
    window([
      [180, 0],
      [15, -6],
    ]) > 180,
  );
});

test('fenêtre sans capteur : au-dessus de la température demandée, rien n’est annoncé ni appris', () => {
  const room = { id: 'p', name: 'Palier', l: 0, x: 0, y: 0, w: 4, h: 4 };
  const house = {
    rooms: [room],
    items: [{ id: 'f', k: 'window', l: 0, x: 2, y: 0, v: 0, dev: '' }],
  };
  const fall = (from, to, target) => {
    const memory = {};
    const seen = { open: null, quick: false };
    for (let m = 0; m < 120; m++) {
      const t = m < 60 ? from : Math.max(to, from - (m - 60) * 0.1);
      const { rooms, quick } = readWindows({
        house,
        index: { features: {} },
        measured: { p: Math.round(t * 10) / 10 },
        memory,
        config: normalizeConfig(),
        targets: { p: target },
        now: m * MIN,
      });
      if (rooms.p) seen.open ??= t;
      seen.quick ||= Boolean(quick.p);
    }
    return seen;
  };
  // Appoint éteint : la pièce redescend vite, mais reste au-dessus de sa cible.
  assert.deepEqual(fall(23, 20.5, 20), { open: null, quick: true });
  // Vraie fenêtre : elle passe sous la cible, même partie de plus haut.
  assert.ok(fall(20, 15, 20).open > 18.8);
  assert.ok(fall(21.5, 15, 20).open > 19.7);
  // Température demandée inconnue : comme avant.
  assert.ok(fall(23, 20.5, null).open > 21);
});

test('fenêtre sans capteur : il faut que la pièce soit plus froide que dans la journée', () => {
  // Une journée à `cool` puis `warm`, et une chute rapide jusqu'à `to`, toujours sous la température demandée.
  const fall = (cool, warm, to) => {
    const memory = {};
    let open = false;
    for (let m = 0; m < 900; m++) {
      const t = m < 300 ? cool : m < 800 ? warm : Math.max(to, warm - (m - 800) * 0.1);
      const shown = Math.round(t * 10) / 10;
      open ||= detectDrop(memory, shown, { drop: 1, pause: 30, target: 21 }, m * MIN);
    }
    return open;
  };
  assert.equal(fall(18, 20.5, 18), false); // elle revient à sa fraîcheur du matin
  assert.equal(fall(18, 20.5, 16), true);
});

test('appoint vu chez la voisine : ce que la dernière heure a appris est oublié', () => {
  const t0 = at('2026-12-30T20:00');
  const memory = {
    rates: { chambre: 0.6 },
    climbs: {
      chambre: [
        [t0 - 20 * HOUR, 1, 1],
        [t0, 1, 0.5],
      ],
    },
  };
  const log = {};
  const step = (minute, spoiled) =>
    forgetStart(log, memory, 'chambre', { spoiled, now: t0 + minute * MIN });
  step(0, false);
  memory.rates.chambre = 0.8;
  step(20, false);
  memory.rates.chambre = 0.9;
  step(40, false);
  step(45, true);
  assert.equal(memory.rates.chambre, 0.6);
  assert.equal(memory.climbs.chambre.length, 1);
  // Une chauffe d'avant l'appoint reste apprise.
  memory.rates.chambre = 0.7;
  step(60, false);
  step(200, true);
  assert.equal(memory.rates.chambre, 0.7);
  assert.equal(memory.climbs.chambre.length, 1);
});

test('deuxième séchage de la soirée : vu, mais pas un retour à la température habituelle', () => {
  const day = [18 * 60, 0];
  const first = [
    [60, 3.5],
    [60, -3.2],
  ];
  const { states, end } = play([day, ...first, [60, 2.2]]);
  assert.equal(states.at(-13), false, 'le premier est fini');
  assert.ok(end, 'le second est vu');
  // Aérée puis refermée : elle ne fait que retrouver sa température.
  const back = play([day, [15, -8], [60, 2]]);
  assert.equal(back.seen, false);
});

test('douche : pause jusqu’à ce que l’air redevienne sec, deux heures au plus', () => {
  const run = (list) => {
    const memory = {};
    return list.map((h, i) => steamy(memory, 'b', h, 1e12 + i * 10 * MIN));
  };
  assert.deepEqual(run([50, 52, 70, 65, null, 54, 53]), [
    false,
    false,
    true,
    true,
    true,
    false,
    false,
  ]);
  assert.equal(run(Array.from({ length: 30 }, (_, i) => 50 + i)).some(Boolean), false);
  const wet = run([50, 80, ...Array(20).fill(80)]);
  assert.equal(wet.at(12), true);
  assert.equal(wet.at(-1), false);
  assert.equal(run([null, null]).some(Boolean), false);
});

test('à côté d’un appoint : ignorée deux semaines, même sans aucune chauffe apprise', () => {
  const evenings = (days, gap = 0) => {
    const memory = {};
    let last;
    for (let day = 0; day < days; day += 1)
      last = ignoreNear(memory, 'a', true, 1e12 + (day + (day > 5 ? gap : 0)) * 24 * HOUR);
    return last;
  };
  assert.equal(evenings(1), true, 'dès le premier soir');
  assert.equal(evenings(14), true);
  assert.equal(evenings(15), false, 'tous les soirs depuis deux semaines : c’est l’ordinaire');
  assert.equal(evenings(15, 10), true, 'dix jours sans appoint : le compte repart');
  assert.equal(ignoreNear({}, 'a', false, 1e12), false);
});

test('capteur de retour après un long silence : rien n’est appris tant qu’il bouge', () => {
  /** Joue une mesure par minute et rend les minutes d’attente. */
  const wait = (first, values, memory = {}) => {
    let now = 1e12;
    settling(memory, 's', first, now);
    now += first.after ?? MIN;
    let n = 0;
    for (const value of values) {
      if (settling(memory, 's', { state: 'ok', value }, now)) n += 1;
      now += MIN;
    }
    return n;
  };
  const still = Array(300).fill(18);
  const hand = still.map((t, i) => t + 3 * Math.exp(-i / 20));
  const wild = still.map((t, i) => t + (i % 20 < 10 ? 1 : 0));
  assert.equal(wait({ state: 'ok', value: 18 }, still), 0, 'capteur normal');
  assert.equal(wait({ state: 'absent' }, still), 0, 'un trou d’une minute');
  assert.equal(wait({ state: 'absent', after: 4 * HOUR }, still), 60);
  assert.equal(wait({ state: 'muet' }, still), 60);
  const warm = wait({ state: 'muet' }, hand);
  assert.ok(warm >= 60 && warm <= 100, `${warm} min`);
  assert.ok(hand[warm] < 18.3);
  assert.equal(wait({ state: 'muet' }, wild), 180, 'jamais plus de trois heures');
});
