import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { cheapStart, storeHeat } from '../src/avance.js';
import { HOUR, clock, inRanges, parseRanges } from '../src/temps.js';
import { decide } from '../src/decision.js';

const rooms = [{ t: 16.5, comfort: 19, away: 16, frost: 7, power: 1.5, rate: 1, tau: 60 }];
const start = (
  ranges,
  { now = '2027-01-08T08:00', back = '2027-01-08T17:00', lead = 3, ...over } = {},
) => {
  const cheap = parseRanges(ranges);
  return cheapStart({
    rooms,
    limit: 5,
    outside: 5,
    now: at(now),
    at: at(back),
    usual: at(back) - lead * HOUR,
    price: (t) => (inRanges(cheap, t) ? 0.14 : 0.2),
    ...over,
  });
};

test('retour habituel : une autre heure seulement si elle fait vraiment gagner', () => {
  // Heures creuses juste avant le début habituel : il part plus tôt, pendant elles.
  const early = start('11:00-14:00');
  assert.ok(inRanges(parseRanges('11:00-14:00'), early.start), clock(early.start));
  assert.ok(early.gain >= 0.05 && early.start < early.usual && !early.on);
  // Aucune plage, plages trop loin, ou départ habituel déjà au bon prix : rien ne change.
  assert.equal(start(''), null);
  assert.equal(start('22:00-06:00'), null);
  assert.equal(start('12:00-17:00'), null);
  // Plage de nuit à cheval sur minuit, pour une arrivée au petit matin.
  const night = start('22:00-04:00', { now: '2027-01-08T20:00', back: '2027-01-09T07:00' });
  assert.ok(inRanges(parseRanges('22:00-04:00'), night.start));
  // Habituellement trop tôt, au prix fort : il attend les heures creuses, si c'est chaud à l'heure.
  const later = start('13:00-17:00', { lead: 6 });
  assert.ok(later.start > later.usual);
});

test('retour habituel : une fois parti, il ne change plus d’avis', () => {
  const kept = { at: at('2027-01-08T17:00'), start: at('2027-01-08T11:00'), on: true, gain: 0.1 };
  assert.ok(start('11:00-14:00', { now: '2027-01-08T15:00', kept }).on);
  const other = { ...kept, at: at('2027-01-08T12:00') };
  assert.ok(!start('11:00-14:00', { kept: other }).on);
});

test('retour habituel : dans la décision complète', () => {
  const people = [{ id: 'a', name: 'A', how: 'hours', a: '18:00', b: '07:00', in: false }];
  const run = (time, over = {}, early = null) =>
    decide(
      entree({
        now: at(time),
        early,
        people,
        house: maison({ people, ...over.house }),
        config: config({
          off_peak: '11:00-14:00',
          price_hc: 0.14,
          price_hp: 0.25,
          max_power: 9000,
          ...over.config,
        }),
      }),
    );
  const before = run('2027-01-08T10:00');
  assert.equal(before.mode, 'Absence');
  assert.ok(before.ahead.early.start >= at('2027-01-08T11:00'));
  const during = run('2027-01-08T12:30', {}, before.ahead.early);
  assert.equal(during.mode, 'Confort');
  assert.match(during.why, /18h00 : chauffage lancé aux heures où le courant est moins cher/);
  // Parti au bon prix, il tient la température jusqu'à l'arrivée.
  assert.equal(run('2027-01-08T15:00', {}, during.ahead.early).mode, 'Confort');
  // Avance choisie à la main, prix unique, ou quelqu'un à la maison : pas de calcul.
  assert.equal(run('2027-01-08T12:30', { house: { adv: 'fix', advMin: 30 } }).ahead.early, null);
  assert.equal(run('2027-01-08T12:30', { config: { contract: 'base' } }).ahead.early, null);
  const home = decide(entree({ now: at('2027-01-08T12:30'), early: before.ahead.early }));
  assert.equal(home.ahead.early, null);
});

test('un degré de plus : pas si la maison reste vide trop longtemps', () => {
  const now = at('2027-01-08T05:30');
  const cheap = parseRanges('22:00-06:00');
  const price = (t) => (inRanges(cheap, t) ? 0.16 : 0.2);
  const store = (chance, over = {}) =>
    storeHeat({ now, left: 30, price, chance, threshold: 0.55, ...over });
  assert.ok(store(() => null));
  assert.ok(store(() => 1));
  assert.ok(!store((t) => (t >= at('2027-01-08T17:00') ? 1 : 0)));
  assert.ok(!store(() => 0));
  assert.ok(!store(() => 1, { price: () => 0.2 }));
  assert.ok(!store(() => 1, { left: 90 }));
});
