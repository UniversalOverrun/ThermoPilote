// Une image demandée juste après que Gladys a oublié la carte est refusée : la suivante doit avoir une autre clé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadings } from '../src/relecture.js';
import { imageOf, picture, watchImages } from '../src/widgets.js';

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>';

const other = svg.replace('/></svg>', ' fill="red"/></svg>');

test('carte oubliée pendant que son image est en route : nouvelle clé ; sinon la même, sans clignoter', async () => {
  let time = 1e6;
  const readings = createReadings(() => time);
  watchImages(readings.missing);
  const pull = (name, drawn = svg, during = () => {}) => {
    const done = readings.start('piece', { settings: { room: name } });
    const key = picture(name, drawn, { now: drawn }, time);
    during();
    done({ image: key });
    return key;
  };
  const first = pull('salon');
  const next = pull('conso');
  time += 60e3;
  readings.forgotten('piece');
  assert.equal(pull('salon'), first); // l'image était arrivée depuis longtemps
  assert.equal(pull('conso'), next);
  // Plusieurs boutons de suite : la carte touchée change, l'autre garde son image.
  for (const drawn of [other, svg, other]) {
    time += 900;
    readings.forgotten('piece');
    time += 300;
    pull('salon', drawn);
    assert.equal(pull('conso'), next);
  }
  // Image nouvelle, pas encore demandée, puis oubliée : elle sera refusée, la suivante a une autre clé.
  assert.ok(readings.recent('piece'));
  const before = pull('salon', svg);
  time += 300;
  readings.forgotten('piece');
  const second = pull('salon', svg);
  assert.notEqual(second, before);
  assert.ok(await imageOf(second));
  assert.equal(pull('conso'), next);
  // Déjà demandée à Thermopilote : elle arrive, la clé reste.
  readings.served(second);
  readings.forgotten('piece');
  time += 300;
  assert.equal(pull('salon', svg), second);
  // Oubliée pendant la lecture d'une image nouvelle.
  time += 60e3;
  const during = pull('salon', other, () => readings.forgotten('piece'));
  assert.notEqual(pull('salon', other), during);
  // Lue juste après notre réponse, avant que Gladys n'oublie, puis relue aussitôt : autre clé, une seule fois.
  time += 60e3;
  readings.forgotten('piece');
  time += 20;
  const early = pull('salon', svg);
  time += 300;
  const again = pull('salon', svg);
  assert.notEqual(again, early);
  time += 300;
  assert.equal(pull('salon', svg), again);
  // Même chose pour une page qui s'ouvre pendant un bouton, avec une image déjà donnée et inchangée.
  readings.served(again);
  time += 60e3;
  readings.forgotten('piece');
  time += 300;
  assert.equal(pull('salon', svg), again);
  time += 60e3;
  readings.forgotten('piece');
  time += 20;
  assert.equal(pull('salon', svg), again);
  time += 30;
  const opened = pull('salon', svg);
  assert.notEqual(opened, again);
  // Une page qui s'ouvre peu après une actualisation, puis un bouton : son image a pu être refusée.
  readings.served(opened);
  time += 60e3;
  readings.forgotten('piece');
  time += 150;
  assert.equal(pull('salon', svg), opened);
  time += 1500;
  assert.equal(pull('salon', svg), opened);
  time += 30;
  readings.forgotten('piece');
  time += 50;
  assert.notEqual(pull('salon', svg), opened);
});

test('30 lectures par minute au plus : les demandes d’actualisation laissent la place aux boutons', () => {
  let time = 1e6;
  const readings = createReadings(() => time);
  assert.equal(readings.alive('piece'), null);
  for (let i = 0; i < 18; i += 1) readings.start('piece', { settings: { i: i % 6 } })({ ttl: 60 });
  assert.equal(readings.alive('piece').length, 6);
  assert.equal(readings.room(2), true);
  assert.equal(readings.room(6), false);
  time += 61e3;
  assert.equal(readings.alive('piece').length, 0);
  assert.equal(readings.room(6), true);
});

test('oubliée juste avant qu’on remarque l’image refusée : elle est redonnée quand même', () => {
  let t = 0;
  const readings = createReadings(() => t);
  readings.start('piece', {})({ image: 'a', ttl: 60 });
  t = 2550; // plus en route depuis 50 ms, et pas encore déclarée perdue
  assert.equal(readings.recent('piece'), false);
  readings.forgotten('piece');
  assert.equal(readings.missing('a', true), true);
});
