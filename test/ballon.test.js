import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, config, entree, maison } from './aide.js';
import { decide } from '../src/decision.js';
import { autoHours, dayStart, trackWater, waterPlan } from '../src/ballon.js';
import { HOUR, MIN } from '../src/temps.js';

const RANGES = '00:52-05:52, 13:52-16:52';

/** Un ballon qui se vide un peu chaque jour. `need(jour)` : heures de chauffe à fournir. */
function vie({
  conf = {},
  days = 1,
  need = () => 2,
  memory = {},
  from = '2026-12-10T00:00',
  cut = () => false,
  outside = null,
  house = maison(),
}) {
  const c = config({ off_peak: RANGES, wh_time: 'auto', ...conf });
  let on = false;
  let changedAt = 0;
  let missing = 0;
  const log = [];
  const start = at(from);
  let day = -1;
  for (let now = start; now < start + days * 24 * HOUR; now += MIN / 2) {
    const d = Math.floor((now - start) / (24 * HOUR));
    if (d !== day) missing += need((day = d));
    const heating = on && missing > 0;
    if (heating) missing -= 0.5 / 60;
    const reading = { on, power: heating ? 2300 : 0, powerAt: now, changedAt };
    trackWater(memory, {
      ranges: c.ranges,
      plan: waterPlan({ config: c, house }),
      reading,
      outside,
      now,
    });
    const { water } = decide(
      entree({ house, config: c, now, whReading: reading, learned: { water: memory } }),
    );
    memory.run = water.on ? (water.run ?? null) : null;
    const want = water.on && !cut(now);
    if (want !== on) {
      on = want;
      changedAt = now;
      log.push({ at: now, on, why: water.why });
    }
  }
  return { log, memory, missing };
}
const week = (h) => ({ full: Array.from({ length: 7 }, () => ({ h, need: null })) });
const hour = (t) => new Date(t).toTimeString().slice(0, 5);
const spans = (log) => {
  const list = [];
  for (let i = 0; i + 1 < log.length; i += 2)
    list.push(`${hour(log[i].at)}-${hour(log[i + 1].at)}`);
  return list;
};

test('temps choisi : une seule chauffe, à la fin des heures creuses', () => {
  const { log } = vie({ conf: { wh_time: 'man', wh_max_hours: 3 }, need: () => 9 });
  assert.deepEqual(spans(log), ['02:52-05:52']);
});

test('ballon chaud avant la fin : arrêt, et rien l’après-midi', () => {
  const { log, memory } = vie({ conf: { wh_time: 'man', wh_max_hours: 3 }, need: () => 2 });
  assert.equal(log.length, 2);
  assert.equal(hour(log[0].at), '02:52');
  assert.ok(memory.day.hot && Math.abs(memory.day.used - 2) < 0.05);
});

test('chauffe interrompue : le reste est rattrapé à la fin de la plage suivante', () => {
  const stop = at('2026-12-10T04:52');
  const { log } = vie({
    conf: { wh_time: 'man', wh_max_hours: 3 },
    need: () => 9,
    cut: (now) => now >= stop && now < stop + 2 * HOUR,
  });
  assert.deepEqual(spans(log), ['02:52-04:52', '15:52-16:52']);
});

test('automatique : eau utilisée le matin, complétée dès le début des heures creuses de l’après-midi', () => {
  const { log, missing } = vie({ days: 1, from: '2026-12-15T12:00', need: () => 2.75 });
  assert.equal(hour(log[0].at), '13:52');
  assert.ok(missing <= 0, `il manque ${missing} h`);
});

test('automatique : sans mesure de puissance, le ballon reste alimenté assez longtemps', () => {
  const slot = (time, memory = {}) =>
    decide(
      entree({
        now: at(`2026-12-30T${time}`),
        config: config({ off_peak: RANGES, wh_time: 'auto' }),
        whReading: { on: true, power: null },
        learned: { water: memory },
      }),
    ).water;
  assert.equal(slot('02:30').on, false);
  assert.equal(slot('02:55').on, true); // 3 h avant 5h52
  assert.equal(slot('13:55').on, true);
  assert.equal(slot('02:00', { full: [{ h: 3.6, need: null }] }).on, true); // 4 h
  assert.equal(slot('02:55', week(1.5)).on, false); // 1 h 45 apprise
  assert.equal(slot('04:10', week(1.5)).on, true);
});

test('automatique : le temps suit les chauffes complètes et ne laisse pas l’eau tiède', () => {
  const small = vie({ days: 9, need: () => 1.5 });
  assert.ok(
    autoHours(small.memory) >= 1.5 && autoHours(small.memory) <= 2,
    String(autoHours(small.memory)),
  );
  // La maison se met à consommer plus : le temps augmente jusqu'à suffire.
  const more = vie({ days: 12, need: () => 4, memory: small.memory, from: '2026-12-19T00:00' });
  assert.ok(autoHours(more.memory) >= 4);
  assert.ok(more.missing < 0.5, `il manque ${more.missing} h`);
});

test('dehors plus froid : plus de temps ; sans météo : aucune correction', () => {
  const { full } = { full: week(3).full.map((f) => ({ ...f, need: 60 - (4 + 0.7 * 15) })) };
  const mild = autoHours({ full, outside: 15 });
  assert.ok(autoHours({ full, outside: 0 }) > mild);
  assert.equal(autoHours({ full, outside: null }), 3.5);
  assert.equal(autoHours({}), 3);
});

test('automatique : retour à 14 h après une nuit de chauffe, le ballon reste complété jusqu’à 16h52', () => {
  const memory = {
    hours: 0.82, // faussé par une chauffe de 3 minutes, avant la 0.1.41
    day: { key: at('2027-01-01T00:52'), used: 1.38, hot: true },
    run: at('2027-01-01T16:52'),
  };
  assert.equal(autoHours(memory), 3); // corrigé sans attendre le lendemain
  const water = (time, over = {}) =>
    decide(
      entree({
        now: at(`2027-01-01T${time}`),
        config: config({ off_peak: RANGES, wh_time: 'auto', ...over }),
        learned: { water: memory },
      }),
    ).water;
  assert.equal(water('14:10').on, true);
  assert.equal(water('16:45').on, true);
  assert.equal(water('17:00').on, false);
  // Choisi « le matin » : pas de complément l'après-midi, sauf une chauffe déjà commencée.
  assert.equal(water('14:10', { wh_use: 'morning' }).on, true);
  memory.run = null;
  assert.equal(water('14:10', { wh_use: 'morning' }).on, false);
  assert.equal(water('14:10').on, true);
});

test('eau plutôt le soir, choisi à la main : l’après-midi seulement, et l’heure annoncée le dit', () => {
  const { log } = vie({
    conf: { wh_use: 'evening' },
    from: '2026-12-10T13:52',
    days: 2,
    need: () => 1.5,
  });
  assert.ok(log.length && log.every((l) => hour(l.at) >= '13:52' && hour(l.at) <= '16:52'));
  const { water } = decide(
    entree({
      now: at('2027-01-01T17:30'),
      config: config({ off_peak: RANGES, wh_time: 'auto', wh_use: 'evening' }),
      learned: { water: { day: { key: at('2027-01-01T13:52'), used: 1.6, hot: true } } },
    }),
  );
  assert.equal(water.next, at('2027-01-02T13:52'));
});

test('ballon chaud la nuit, eau utilisée le matin : l’après-midi il garde sa priorité', () => {
  const now = at('2027-01-01T14:10');
  const given = (restAt) =>
    decide(
      entree({
        now,
        config: config({ off_peak: RANGES, wh_time: 'auto', max_power: 5000 }),
        learned: { water: { day: { key: at('2027-01-01T00:52'), used: 2, hot: true }, restAt } },
        whReading: { on: false, power: 0, powerAt: now, changedAt: at('2027-01-01T05:52') },
      }),
    ).water;
  assert.equal(given(at('2027-01-01T04:00')).needs, true);
  assert.equal(given(at('2027-01-01T14:05')).needs, false);
});

test('complément de l’après-midi : ballon chaud, sa puissance va aux chauffages', () => {
  const given = (power) =>
    decide(
      entree({
        now: at('2026-12-30T14:20'),
        config: config({ off_peak: RANGES, wh_time: 'auto', max_power: 5000 }),
        whReading: {
          on: true,
          power,
          powerAt: at('2026-12-30T14:19'),
          changedAt: at('2026-12-30T13:52'),
        },
      }),
    );
  const used = (d) => d.heaters.filter((h) => h.on).reduce((sum, h) => sum + h.power, 0);
  assert.equal(given(2300).water.on, true);
  assert.equal(given(0).water.on, true);
  assert.ok(used(given(0)) > used(given(2300)));
});

test('temps appris : il descend et il remonte, après une semaine', () => {
  // Une seule chauffe courte, comme juste après un retour d'absence : on garde 3 h.
  assert.equal(autoHours(vie({ days: 2, need: () => 1.2 }).memory), 3);
  const summer = vie({ days: 9, need: () => 1.6, outside: 24 }).memory;
  assert.ok(autoHours(summer) >= 1.75 && autoHours(summer) <= 2.25, String(autoHours(summer)));
  const winter = vie({
    memory: summer,
    days: 9,
    from: '2026-12-19T00:00',
    need: () => 2.7,
    outside: 5,
  });
  assert.ok(autoHours(winter.memory) >= 2.75, String(autoHours(winter.memory)));
});

test('un an de jours : autant de personnes, et aussi froid dehors', () => {
  const row = (h, p, t) => ({ h, p, need: 60 - (4 + 0.7 * t) });
  const times = (n, ...args) => Array.from({ length: n }, () => row(...args));
  const full = [...times(20, 3.5, 4, 4), ...times(20, 1.2, 1, 4), ...times(20, 2.4, 4, 22)];
  const plan = (before, outside) => autoHours({ full, outside, day: { before } });
  assert.equal(plan(4, 4), 4); // hiver à 4, même si les derniers jours sont d'été
  assert.equal(plan(4, 22), 2.75);
  assert.equal(plan(1, 4), 1.5);
  // Jamais vu 3 personnes, ou présence inconnue : les 7 derniers jours, corrigés par le froid.
  assert.ok(plan(3, 4) > 3 && plan(3, 4) === plan(null, 4));
});

test('un an de jours : chaque journée retient les personnes qui ont utilisé l’eau', () => {
  const c = config({ off_peak: RANGES, wh_time: 'auto' });
  const plan = waterPlan({ config: c, house: maison() });
  const memory = {};
  const start = at('2026-12-10T12:00');
  for (let now = start; now < start + 3.2 * 24 * HOUR; now += 5 * MIN) {
    const night = new Date(now).getHours() === 4;
    const reading = { on: true, power: night ? 2300 : 0, powerAt: now, changedAt: start };
    // Deux personnes le premier jour, une seule ensuite.
    const people = now < at('2026-12-11T00:00') ? 2 : 1;
    trackWater(memory, { ranges: c.ranges, plan, reading, people, now });
  }
  assert.deepEqual(
    memory.full.map((f) => [f.h, f.p]),
    [
      [1, 2],
      [1, 1],
    ],
  );
});

test('puiser après la chauffe : complété tout de suite l’après-midi', () => {
  const calm = vie({ days: 5, need: () => 1 }).memory;
  // 1 h d'eau utilisée à minuit, puis encore à 15 h, pendant la plage de l'après-midi.
  const { missing, memory } = vie({
    memory: calm,
    days: 2,
    from: '2026-12-15T15:00',
    need: () => 1,
  });
  assert.ok(missing <= 0);
  assert.ok(memory.heatAt > at('2026-12-16T15:00'));
});

test('une fois par semaine : chauffe jusqu’à la coupure du thermostat, même avec un temps court', () => {
  const { log, memory } = vie({
    conf: { wh_time: 'man', wh_max_hours: 1 },
    days: 9,
    need: (d) => (d < 9 ? 1.3 : 0),
  });
  const week = log.filter((l) => /semaine/.test(l.why));
  assert.equal(week.length, 1);
  assert.equal(hour(week[0].at), '00:52');
  assert.ok(memory.fullAt > at('2026-12-17T00:00'));
});

test('marche forcée, arrêt et sans limite : le temps du jour ne change rien', () => {
  const water = (over, now = at('2026-12-30T01:30')) =>
    decide(
      entree({
        now,
        config: config({ off_peak: RANGES, wh_time: 'man', wh_max_hours: 1, ...over }),
      }),
    ).water;
  assert.equal(water({ wh_mode: 'force' }).on, true);
  assert.equal(water({ wh_mode: 'off' }).on, false);
  assert.equal(water({ wh_time: 'free' }).on, true);
  const wait = water({});
  assert.equal(wait.on, false);
  assert.match(wait.why, /Chauffera de 04h52 à 05h52/);
});

test('le jour du ballon commence avec sa première plage, même à cheval sur minuit', () => {
  const { ranges } = config({ off_peak: '22:30-06:30' });
  assert.equal(
    dayStart(waterPlan({ config: { ranges, wh_use: 'auto' } }).first, at('2026-12-30T03:00')),
    at('2026-12-29T22:30'),
  );
  assert.equal(
    dayStart(waterPlan({ config: { ranges, wh_use: 'auto' } }).first, at('2026-12-30T23:00')),
    at('2026-12-30T22:30'),
  );
  assert.equal(dayStart(null, 0), null);
});

test('eau du matin, du soir ou des deux : la bonne plage, le même temps par jour', () => {
  const run = (wh_use, over = {}) =>
    spans(
      vie({
        conf: { wh_time: 'man', wh_max_hours: 2, wh_use, ...over },
        days: 2,
        from: '2026-12-10T12:00',
        need: () => 9,
      }).log,
    );
  assert.deepEqual(run('morning').slice(-2), ['03:52-05:52', '03:52-05:52']);
  assert.deepEqual(run('evening'), ['14:52-16:52', '14:52-16:52']);
  assert.deepEqual(run('both').slice(-2), ['15:52-16:52', '04:52-05:52']);
  // Une seule plage : le choix ne change rien.
  for (const use of ['morning', 'evening', 'both'])
    assert.deepEqual(
      run(use, { off_peak: '22:00-06:00' }),
      ['04:00-06:00'].concat('04:00-06:00'),
      use,
    );
});

test('matin et soir : l’eau chaude du matin n’empêche pas la chauffe de l’après-midi', () => {
  const memory = {};
  const { log } = vie({
    conf: { wh_time: 'man', wh_max_hours: 4, wh_use: 'both' },
    need: () => 1,
    memory,
  });
  assert.equal(log.filter((l) => l.on).length, 2);
});

test('automatique : les horaires « Se laver » choisis décident de la plage', () => {
  const c = config({ off_peak: RANGES });
  const plan = (h) => {
    const house = maison();
    // Mode fixe : les horaires servent quand même au chauffe-eau.
    house.rooms[0].fix = 'Éco';
    house.rooms[0].uses = h && [{ act: 'wash', how: 'man', h, who: [] }];
    return waterPlan({ config: { ...c, wh_use: 'auto' }, house });
  };
  assert.equal(plan(null).use, null);
  assert.equal(plan(null).first.to, 5 * 60 + 52);
  assert.equal(plan([['06:30', '08:00']]).first.to, 5 * 60 + 52);
  assert.equal(plan([['19:00', '21:00']]).first.to, 16 * 60 + 52);
  assert.equal(
    plan([
      ['06:30', '08:00'],
      ['19:00', '21:00'],
    ]).split,
    true,
  );
});

test('retient la dernière chauffe d’une plage précédente', async () => {
  const { trackWater, currentRange, stillWarm } = await import('../src/ballon.js');
  const { parseRanges } = await import('../src/temps.js');
  const ranges = parseRanges('01:52-06:52, 13:52-15:52');
  const plan = { first: ranges[0], split: false };
  const memory = {};
  const heat = (text) => {
    const now = new Date(text).getTime();
    trackWater(memory, { ranges, plan, reading: { on: true, power: 2300 }, now });
    return stillWarm(memory, currentRange(ranges, now));
  };
  assert.equal(heat('2026-12-28T05:00'), false); // jamais chauffé avant
  assert.equal(heat('2026-12-31T04:00'), false); // trois jours sans chauffe
  assert.equal(heat('2026-12-31T04:01'), false); // et une minute de chauffe ne suffit pas
  assert.equal(heat('2026-12-31T14:00'), true); // chauffé la nuit même
});
