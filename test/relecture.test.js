// Une image demandée juste après que Gladys a oublié la carte est refusée : la suivante doit avoir une autre clé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadings } from '../src/relecture.js';
import { imageOf, picture, reading } from '../src/widgets.js';

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>';

test('carte oubliée pendant que son image est en route : nouvelle clé ; sinon la même, sans clignoter', async () => {
  let time = 1e6;
  const readings = createReadings(() => time);
  const pull = (during = () => {}) => {
    const done = readings.start('piece');
    const key = reading('piece', readings.turn('piece'), () =>
      picture('essai', svg, { now: 1 }, time),
    );
    during();
    done();
    return key;
  };
  const first = pull();
  time += 60e3;
  readings.forgotten('piece');
  assert.equal(pull(), first); // l'image était arrivée depuis longtemps
  time += 300;
  assert.ok(readings.recent('piece'));
  readings.forgotten('piece');
  const second = pull();
  assert.notEqual(second, first);
  assert.ok(await imageOf(second));
  time += 60e3;
  assert.equal(pull(), second);
  // Oubliée pendant la lecture elle-même.
  time += 60e3;
  assert.equal(
    pull(() => readings.forgotten('piece')),
    second,
  );
  time += 60e3;
  assert.notEqual(pull(), second);
  // Lue juste après notre réponse, avant que Gladys n'oublie, puis relue aussitôt : autre clé, une seule fois.
  time += 60e3;
  readings.forgotten('piece');
  time += 20;
  const early = pull();
  time += 300;
  const again = pull();
  assert.notEqual(again, early);
  time += 300;
  assert.equal(pull(), again);
  // Les autres cartes ne sont pas touchées.
  assert.equal(readings.turn('maison'), 0);
});
