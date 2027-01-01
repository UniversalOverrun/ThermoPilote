import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at } from './aide.js';
import { makeCopy, readCopy } from '../src/copie.js';
import { FACTORS, climbSpeed, studyClimbs, sunAt, trackClimb } from '../src/montees.js';
import { HOUR, MIN } from '../src/temps.js';

const KEYS = Object.keys(FACTORS);
const DAY = 24 * HOUR;
const start = at('2026-10-01T06:00');
/** Nombre toujours pareil d'un essai à l'autre, de 0 à 1. */
const random = (() => {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
})();
/** Une montée par jour. La vitesse suit `speed(facts)` ; le reste varie sans rien changer. */
const climbsOf = (days, speed) => {
  let recent = 1;
  return Array.from({ length: days }, (_, d) => {
    const facts = Object.fromEntries(KEYS.map((key) => [key, random()]));
    Object.assign(facts, { recent, out: -5 + 20 * random() });
    const real = speed(facts);
    recent += (real - recent) * 0.5;
    return [start + d * DAY, 2, 2 / real, ...KEYS.map((key) => facts[key])];
  });
};

test('un an de chauffes : le froid dehors est trouvé, le reste est écarté', () => {
  const study = studyClimbs(climbsOf(120, ({ out }) => 1 + 0.05 * out));
  assert.equal(study.used[0], 'out');
  assert.ok(study.after < study.before * 0.3, `${study.after} ${study.before}`);
  const speed = (out) => climbSpeed(study, { recent: 1, out });
  assert.ok(Math.abs(speed(10) - 1.5) < 0.1 && Math.abs(speed(0) - 1) < 0.1);
  // Un froid jamais vu, ou une mesure absente : la prévision reste raisonnable.
  assert.ok(speed(-40) >= 0.5);
  assert.ok(climbSpeed(study, { recent: 1, out: null }) > 0.5);
});

test('un an de chauffes : rien n’est prévu sans assez de jours, ni quand ça n’apporte rien', () => {
  const few = studyClimbs(climbsOf(15, ({ out }) => 1 + 0.05 * out));
  assert.deepEqual([few.count, few.model], [15, null]);
  assert.equal(climbSpeed(few, { recent: 0.8, out: 3 }), 0.8);
  assert.equal(climbSpeed(few, { recent: null }), null);
  const flat = studyClimbs(climbsOf(60, () => 1));
  assert.deepEqual([flat.model, flat.used], [null, []]);
  assert.deepEqual(studyClimbs(undefined).used, []);
});

test('montée en température : gardée jusqu’au plus haut, avec ce qui l’influence', () => {
  const [memory, runs] = [{}, {}];
  const facts = (power) => ({ recent: 1, out: 4, power });
  const see = (minute, temperature, heating = true) =>
    trackClimb(
      memory,
      runs,
      'a',
      { heating, temperature, facts: facts(minute ? 1400 : 0) },
      start + minute * MIN,
    );
  for (let m = 0; m <= 90; m += 10) see(m, Math.min(18, 17 + m / 60)); // à 18 °C après une heure
  assert.equal(see(100, 18, false), true);
  const [[, rise, hours, ...values]] = memory.a;
  assert.deepEqual([rise, hours], [1, 1]);
  const kept = Object.fromEntries(KEYS.map((key, i) => [key, values[i]]));
  assert.deepEqual([kept.out, kept.power, kept.inside, kept.wind], [4, 1400, 17.5, null]);
  // Trop courte, ou fenêtre ouverte (température inconnue) : rien.
  see(200, 17);
  see(210, 17.5);
  assert.equal(see(215, 17.5, false), false);
  for (let m = 300; m <= 340; m += 10) see(m, 17 + m / 600);
  assert.equal(see(350, null), false);
  assert.equal(memory.a.length, 1);
});

test('soleil : nul la nuit, fort à midi par ciel clair', () => {
  const noon = at('2026-10-01T13:00');
  assert.ok(sunAt({ sky: 'clear' }, noon) > 0.95);
  assert.ok(sunAt({ sky: 'rain' }, noon) < 0.2);
  assert.ok(Math.abs(sunAt({ clouds: 50 }, noon) - 0.5) < 0.05);
  assert.equal(sunAt({ sky: 'clear' }, at('2026-10-01T23:00')), 0);
  assert.equal(sunAt({}, noon), null);
});

test('copie dans Gladys : trop grosse, elle perd l’année de chauffes avant le reste', () => {
  const climbs = { a: Array.from({ length: 60000 }, () => [Math.random()]) };
  const found = readCopy(makeCopy(start, { rooms: [] }, { rates: { a: 1 }, climbs }));
  assert.deepEqual(found.learned, { rates: { a: 1 } });
});
