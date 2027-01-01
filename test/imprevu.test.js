import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { autoHours, trackWater, waterPlan } from '../src/ballon.js';
import { decide } from '../src/decision.js';
import {
  SURPRISES,
  followSurprise,
  newSurprise,
  surpriseStart,
  surpriseText,
} from '../src/imprevu.js';
import { HOUR, MIN, parseRanges } from '../src/temps.js';

/** Un ballon où il manque `missing` heures de chauffe, suivi minute par minute après un signalement. */
function suite({
  kind,
  from,
  missing,
  hours = 24,
  off_peak = '00:30-05:30, 13:30-16:30',
  over = {},
}) {
  const c = config({ off_peak, wh_time: 'auto', ...over });
  const house = maison();
  let now = at(from);
  const memory = {
    day: { key: null, used: 0, hot: true },
    surprise: newSurprise(kind, { ranges: c.ranges, hours: 3, now }),
  };
  let [on, changedAt, ended] = [false, now - HOUR, null];
  const log = [];
  const said = []; // prochaine chauffe annoncée une minute avant chaque allumage, et l'allumage
  let next;
  for (const end = now + hours * HOUR; now < end; now += MIN) {
    const heating = on && missing > 0;
    if (heating) missing -= 1 / 60;
    const reading = { on, power: heating ? 2300 : 0, powerAt: now, changedAt };
    const given = { ranges: c.ranges, reading, now };
    memory.surprise = followSurprise(memory.surprise, { ...given, water: memory });
    if (!memory.surprise) ended ??= now;
    trackWater(memory, { ...given, plan: waterPlan({ config: c, house }) });
    const { water } = decide(
      entree({ house, config: c, now, whReading: reading, learned: { water: memory } }),
    );
    memory.run = water.on ? (water.run ?? null) : null;
    if (water.on !== on) {
      [on, changedAt] = [water.on, now];
      if (on) said.push([next, now]);
      log.push(`${new Date(now).toTimeString().slice(0, 5)} ${on ? 'oui' : 'non'}`);
    }
    next = water.next;
    assert.ok(next == null || next > now, 'jamais une heure passée');
  }
  return { log, memory, missing, ended, said };
}

test('plus d’eau chaude : chauffe tout de suite, puis s’arrête seul', () => {
  const { log, ended, memory } = suite({
    kind: 'empty',
    from: '2026-12-30T18:00',
    missing: 2,
    hours: 5,
  });
  assert.equal(log[0], '18:00 oui');
  assert.match(log[1], /^20:1\d non/);
  assert.ok(ended);
  assert.equal(memory.surprise, null);
  // Même en « Arrêt » choisi à la main : c'est demandé.
  const off = suite({
    kind: 'empty',
    from: '2026-12-30T18:00',
    missing: 1,
    hours: 3,
    over: { wh_mode: 'off' },
  });
  assert.equal(off.log.length, 2);
});

test('beaucoup d’eau utilisée : toute la plage suivante, sans attendre sa fin', () => {
  const { log, missing } = suite({
    kind: 'used',
    from: '2026-12-30T20:00',
    missing: 2.5,
    hours: 12,
  });
  assert.equal(log[0], '00:30 oui');
  assert.ok(missing <= 0);
});

test('du monde ce soir : heures creuses de l’après-midi si possible, sinon juste à temps', () => {
  const day = suite({ kind: 'guests', from: '2026-12-30T10:00', missing: 2, hours: 20 });
  assert.equal(day.log[0], '13:30 oui');
  assert.ok(day.log.includes('00:30 oui'), day.log.join()); // rechargé la nuit, après la soirée
  const single = suite({
    kind: 'guests',
    from: '2026-12-30T10:00',
    missing: 2,
    hours: 20,
    off_peak: '22:00-06:00',
  });
  assert.equal(single.log[0], '16:00 oui');
  assert.ok(
    single.log.includes('23:00 oui') || single.log.includes('22:00 oui'),
    single.log.join(),
  );
});

test('un imprévu n’apprend rien et dit ce qu’il change', () => {
  const { memory } = suite({ kind: 'empty', from: '2026-12-30T18:00', missing: 5, hours: 40 });
  assert.equal(memory.full ?? null, null);
  assert.equal(autoHours(memory), 3);
  const ranges = parseRanges('00:30-05:30');
  const now = at('2026-12-30T20:00');
  const used = newSurprise('used', { ranges, hours: 3, now });
  assert.equal(
    surpriseText(used, ranges, now),
    'Beaucoup d’eau utilisée : recharge complète dès 00h30',
  );
  assert.throws(() => newSurprise('pirate', { ranges, hours: 3, now }));
  // Sans heures creuses, tout de suite.
  assert.equal(newSurprise('used', { ranges: [], hours: 3, now }).from, now);
});

test('le menu dit quand chaque choix démarre, sans être coupé', () => {
  const menu = (time, off_peak) =>
    Object.entries(SURPRISES).map(([kind, name]) => {
      const given = { ranges: parseRanges(off_peak), hours: 3, now: at(`2026-12-30T${time}`) };
      const label = `${name} : ${surpriseStart(kind, given)[0]}`;
      assert.ok(label.length <= 40, label);
      return label.split(' : ')[1];
    });
  const two = '00:30-05:30, 13:30-16:30';
  assert.deepEqual(menu('11:00', two), ['tout de suite', 'HC dès 13h30', 'HC dès 13h30']);
  assert.deepEqual(menu('14:30', two), Array(3).fill('tout de suite'));
  // Les heures creuses de l'après-midi sont finies.
  assert.deepEqual(menu('17:10', two), ['tout de suite', 'HC dès 00h30', 'tout de suite, en HP']);
  assert.deepEqual(menu('10:00', '22:00-06:00')[2], '16h00, en HP');
  // Sans heures creuses, rien à attendre.
  assert.deepEqual(menu('17:10', ''), Array(3).fill('tout de suite'));
});

test('la prochaine chauffe annoncée est l’heure où il s’allume, pas le début des heures creuses', () => {
  const clockOf = (t) => new Date(t).toTimeString().slice(0, 5);
  const runs = [
    { kind: 'used', off_peak: '22:00-06:00' },
    { kind: 'guests' },
    { kind: 'used', over: { wh_time: 'man', wh_max_hours: 2 } },
    { kind: 'empty', over: { wh_use: 'both' } },
  ];
  for (const over of runs) {
    const { said } = suite({ from: '2026-12-30T18:00', missing: 1, hours: 48, ...over });
    // Le premier allumage peut être immédiat : rien n'était annoncé avant.
    const told = said.filter(([next]) => next !== undefined);
    assert.ok(told.length >= 2, JSON.stringify(over));
    for (const [next, on] of told)
      assert.equal(next && clockOf(next), clockOf(on), JSON.stringify(over));
  }
  const next = (time, over = {}, input = {}) =>
    decide(
      entree({
        config: config({ off_peak: '00:30-05:30, 13:30-16:30', wh_time: 'auto', ...over }),
        now: at(time),
        ...input,
      }),
    ).water.next;
  assert.equal(next('2026-12-30T18:00'), at('2026-12-31T02:30')); // 3 h, finies à 5h30
  assert.equal(next('2026-12-30T18:00', { wh_mode: 'hc' }), at('2026-12-31T02:30'));
  assert.equal(next('2026-12-31T03:00'), undefined); // il chauffe : c'est l'arrêt qui est annoncé
  assert.equal(next('2026-12-30T18:00', { wh_mode: 'off' }), undefined);
});
