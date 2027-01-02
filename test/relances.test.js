import assert from 'node:assert/strict';
import test from 'node:test';
import { createNudges } from '../src/relances.js';
import { createReadings } from '../src/relecture.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cartes ouvertes, comparaison lente (`slow` ms) comme sur un petit ordinateur. */
function setup(slow, most = 20) {
  const readings = createReadings(Date.now, most);
  const sent = [];
  const nudge = createNudges({
    readings,
    differs: async () => {
      await wait(slow);
      return true;
    },
    send: (key) => sent.push([key, Date.now()]),
    pause: 0,
  });
  const read = (model, image) => readings.start(model, { model })({ image, ttl: 60 });
  return { readings, sent, nudge, read };
}

test('une carte lue pendant la comparaison : Gladys ne l’oublie qu’une fois son image demandée', async () => {
  const { readings, sent, nudge, read } = setup(150);
  read('piece', 'a');
  readings.served('a');
  nudge('piece');
  await wait(50);
  read('piece', 'b'); // l'écran relit la carte ; son image est en route
  await wait(400);
  assert.deepEqual(sent, []);
  readings.served('b');
  await wait(1000);
  assert.equal(sent.length, 1);
  nudge.stop();
});

test('un bouton passe d’abord : les autres cartes attendent que la sienne soit relue', async () => {
  const { readings, sent, nudge, read } = setup(0);
  for (const [model, image] of [
    ['piece', 'a'],
    ['maison', 'm'],
  ]) {
    read(model, image);
    readings.served(image);
  }
  readings.press('piece', 1);
  nudge('maison');
  await wait(300);
  readings.press('piece', -1);
  readings.forgotten('piece');
  const answered = Date.now();
  await wait(1900);
  assert.equal(sent.length, 1);
  assert.ok(sent[0][1] - answered >= 900, String(sent[0][1] - answered));
  nudge.stop();
});
