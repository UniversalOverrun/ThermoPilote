// « Programme du jour » : la suite vient de la vraie décision, le passé vient des relevés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { rowOf } from '../src/archive.js';
import { decide } from '../src/decision.js';
import { drawBig, drawProgramme } from '../src/dessin-programme.js';
import { midnight, programme, programmeBySlices } from '../src/programme.js';
import { drawPeopleDay } from '../src/dessin-personnes.js';
import { fillDay, slotOf } from '../src/presence.js';
import { trackWater, waterPlan } from '../src/ballon.js';
import { clock, inRanges } from '../src/temps.js';
import { WIDGETS, imageOf } from '../src/widgets.js';
import { at, config, entree, maison } from './aide.js';

const MIN = 60e3;
const HOUR = 60 * MIN;
// Un mercredi. Une personne absente de 8 h à 17 h, chaque jour.
const now = at('2026-12-30T10:00');
const person = { id: 'a', name: 'Adulte', how: 'hours', a: '17:00', b: '08:00' };
const given = (over = {}) => {
  const house = maison({ people: [person], habit: 'fix', ...over.house });
  return entree({ now, people: [{ ...person, in: false }], ...over, house });
};
const line = (plan, id, day = 0) => plan.days[day].lines.find((l) => l.id === id);
const partAt = (plan, id, t) =>
  [0, 1].flatMap((d) => line(plan, id, d).parts).find((p) => p.from <= t && t < p.end);
const modeAt = (plan, id, text) => partAt(plan, id, at(text))?.mode;

test('de maintenant à demain minuit, chaque pièce a toujours un mode, sans trou ni chevauchement', () => {
  const plan = programme(given(), []);
  for (const id of ['salon', 'cuisine', 'chambre']) {
    const parts = [0, 1].flatMap((d) => line(plan, id, d).parts);
    assert.equal(parts[0].from, now);
    assert.equal(parts.at(-1).end, midnight(now, 2));
    parts.slice(1).forEach((p, i) => assert.equal(p.from, parts[i].end));
  }
  assert.equal(modeAt(plan, 'salon', '2026-12-30T12:00'), 'Absence');
  assert.equal(modeAt(plan, 'salon', '2026-12-30T18:00'), 'Confort');
  assert.equal(modeAt(plan, 'salon', '2026-12-31T12:00'), 'Absence');
  assert.ok(plan.sure);
});

test('une heure à venir donne le même mode que la vraie décision prise à cette heure', () => {
  const start = given();
  const plan = programme(start, []);
  for (const [text, home] of [
    ['2026-12-30T12:30', false],
    ['2026-12-30T19:30', true],
    ['2026-12-31T03:00', true],
    ['2026-12-31T07:30', true],
  ]) {
    const real = decide({ ...start, now: at(text), people: [{ ...person, in: home }] });
    const part = partAt(plan, 'chambre', at(text));
    assert.equal(part.mode, real.rooms.chambre.mode, text);
    assert.equal(part.target, real.rooms.chambre.usual, text);
  }
});

test('prévoir ne change rien à ce que la vraie décision a reçu', () => {
  const start = given({
    holds: { salon: { t: 21, until: now + HOUR } },
    learned: { water: { day: { key: null, used: 0 } } },
  });
  const before = structuredClone(start);
  programme(start, []);
  assert.deepEqual(start, before);
});

test('un changement à la main se voit jusqu’à sa fin, puis le réglage normal revient', () => {
  const people = [{ ...person, in: true }];
  const house = { people: [{ ...person, a: '00:00', b: '23:59' }] };
  const start = given({
    house,
    people: people.map((p) => ({ ...p, a: '00:00', b: '23:59' })),
    holds: { salon: { t: 21, until: now + 2 * HOUR } },
  });
  const plan = programme(start, []);
  assert.equal(partAt(plan, 'salon', now + HOUR).target, 21);
  assert.equal(partAt(plan, 'salon', now + 3 * HOUR).target, 19);
});

test('une absence prévue passe avant les habitudes, et le retour est chauffé à l’avance', () => {
  const abs = {
    on: true,
    d1: '2026-12-30',
    h1: '12:00',
    d2: '2026-12-31',
    h2: '18:00',
    how: 'abs',
  };
  const plan = programme(given({ house: { abs } }), []);
  // D'habitude là à 19 h : cette fois non.
  assert.equal(modeAt(plan, 'salon', '2026-12-30T19:00'), 'Absence');
  assert.equal(modeAt(plan, 'salon', '2026-12-31T19:00'), 'Confort');
  const back = at('2026-12-31T18:00');
  assert.notEqual(partAt(plan, 'salon', back - 10 * MIN).mode, 'Absence');
});

test('sans habitudes connues, la présence ne change pas, et c’est dit', () => {
  const free = { id: 'a', name: 'Adulte', how: 'button', in: true };
  const plan = programme(given({ house: { people: [free], habit: 'auto' }, people: [free] }), []);
  assert.equal(plan.sure, false);
  assert.equal(modeAt(plan, 'salon', '2026-12-31T12:00'), 'Confort');
});

test('le passé : mode gardé, mode retrouvé des anciens relevés, arrêt de Thermopilote laissé vide', () => {
  const from = midnight(now);
  const aims = { Nuit: 1, Confort: 0, Absence: 3 };
  const rows = [];
  for (let t = from; t < now; t += 15 * MIN) {
    const h = (t - from) / HOUR;
    if (h >= 2 && h < 4) continue;
    const mode = h < 6 ? 'Nuit' : h < 8 ? 'Confort' : 'Absence';
    const decision = {
      mode,
      home: h < 8,
      heaters: [{ id: 'h1', on: false, rooms: ['salon'], target: maison().rooms[0].t[aims[mode]] }],
      waters: [{ id: 'wh', on: h >= 4 && h < 5 }],
      rooms: { salon: { mode } },
    };
    const row = rowOf({
      now: t,
      live: { decision, temps: { salon: { t: 18 } }, people: [] },
    });
    // Jusqu'à 6 h : relevés d'une ancienne version, sans le mode.
    if (h < 6) row.rooms.salon.length = 3;
    rows.push(row);
  }
  const plan = programme(given(), rows);
  assert.deepEqual(
    line(plan, 'salon')
      .parts.slice(0, 4)
      .map((p) => [clock(p.from), clock(p.end), p.mode, p.target]),
    [
      ['00h00', '02h00', 'Nuit', 17],
      ['04h00', '06h00', 'Nuit', 17],
      ['06h00', '08h00', 'Confort', 19],
      ['08h00', clock(line(plan, 'salon').parts[3].end), 'Absence', 16],
    ],
  );
  const water = line(plan, 'wh').parts.filter((p) => p.end <= now);
  assert.deepEqual(
    water.map((p) => [clock(p.from), clock(p.end)]),
    [['04h00', '05h00']],
  );
});

test('le chauffe-eau : une chauffe prévue demain, dans les heures creuses, puis il s’arrête', () => {
  const plan = programme(
    given({ learned: { water: { hours: 2, day: { key: null, used: 0 } } } }),
    [],
  );
  const parts = [0, 1].flatMap((d) => line(plan, 'wh', d).parts);
  assert.ok(parts.length);
  for (const p of parts) {
    const h = new Date(p.from).getHours();
    assert.ok((h >= 1 && h < 6) || (h >= 14 && h < 17), clock(p.from));
    assert.ok(p.end - p.from <= 5 * HOUR);
  }
});

test('changements à venir : dans l’ordre, dix au plus, réunis, et « demain » après minuit', () => {
  const plan = programme(given(), []);
  const [today, tomorrow] = plan.next;
  assert.ok(today.length && today.length <= 10 && tomorrow.length <= 10);
  assert.ok(today.every((e) => /^(demain, )?\d\dh\d\d$/.test(e.at)));
  assert.ok(tomorrow.every((e) => /^\d\dh\d\d$/.test(e.at)));
  assert.ok(tomorrow.some((e) => e.text === 'Toute la maison : Absence' && e.at === '08h00'));
  assert.ok([...today, ...tomorrow].every((e) => e.text.length <= 40));
});

test('jours de changement d’heure : 23 ou 25 heures, et l’image reste juste', () => {
  for (const [text, hours] of [
    ['2027-03-28T01:00', 23],
    ['2027-10-31T01:00', 25],
  ]) {
    const plan = programme(given({ now: at(text) }), []);
    assert.equal((plan.days[0].end - plan.days[0].from) / HOUR, hours);
    const svg = drawProgramme(plan);
    assert.ok(!/NaN|undefined/.test(svg));
  }
});

test('carte : choix de la carte Maison, image et boutons acceptés, l’ancienne carte ne change pas', async () => {
  const start = given();
  const house = start.house;
  const state = {
    now: Date.now(),
    rev: 1,
    site: 'http://x:1',
    config: config(),
    house,
    use: {},
    whole: null,
    cheap: { hours: '' },
    live: { at: Date.now(), decision: decide(start), temps: start.temps },
    programme: programme(start, []),
  };
  const observer = { snapshot: () => state, settled: async () => {}, house, config: state.config };
  const get = () => WIDGETS.maison.get(observer, { settings: { card: 'programme' } });
  const key = (content) => content.components.at(-1).action;
  const today = await get();
  assert.deepEqual(validateWidgetContent(today), []);
  assert.deepEqual(validateWidgetImage(await imageOf(today.components[0].key)), []);
  assert.deepEqual(key(today).params, { day: 1 });
  await WIDGETS.maison.action(observer, 'jour', { day: 1 }, undefined, { card: 'programme' });
  const tomorrow = await get();
  assert.deepEqual(validateWidgetContent(tomorrow), []);
  assert.notEqual(tomorrow.components[0].key, today.components[0].key);
  assert.deepEqual(key(tomorrow).params, { day: 0 });
  // « Demain » ne reste pas affiché pour toujours.
  state.now += 2 * HOUR;
  state.live.at = state.now;
  assert.deepEqual(key(await get()).params, { day: 1 });

  // Très gros texte : rien n'est retiré.
  const big = await WIDGETS.maison.get(observer, { settings: { card: 'programme_grand' } });
  assert.deepEqual(validateWidgetContent(big), []);
  assert.deepEqual(validateWidgetImage(await imageOf(big.components[0].key)), []);
  assert.deepEqual(big.components.slice(1), (await get()).components.slice(1));
});

test('présence prévue de chacun : connue avec des horaires, absente sinon', () => {
  const plan = programme(given(), []);
  const at20 = plan.people.a.find(
    (p) => p.from <= at('2026-12-30T20:00') && p.end > at('2026-12-30T20:00'),
  );
  assert.equal(at20.mode, 'oui');
  assert.equal(plan.people.a[0].mode, 'non');
  const free = { id: 'b', name: 'Sam', how: 'button', in: true };
  const other = programme(given({ house: { people: [free], habit: 'auto' }, people: [free] }), []);
  assert.deepEqual(other.people.b, []);
});

test('l’eau : même heure exacte sur sa carte et dans le programme, jusqu’à la dernière minute', () => {
  const free = { id: 'a', name: 'Adulte', how: 'button', in: true };
  const ranges = [
    { from: 3 * 60 + 7, to: 7 * 60 + 7 },
    { from: 14 * 60 + 7, to: 17 * 60 + 7 },
  ];
  const own = { ...config(), ranges, waterRanges: ranges, wh_use: 'evening', wh_time: 'auto' };
  for (const [hour, next] of [
    ['14:04:00', '14h07'],
    ['14:06:00', '14h07'],
    ['14:06:20', '14h07'],
    ['14:06:59', '14h07'],
  ]) {
    const time = at(`2026-12-30T${hour}`);
    const start = entree({
      now: time,
      config: own,
      people: [free],
      house: maison({ people: [free] }),
      learned: {
        water: {
          seen: time,
          fullAt: time - 23 * HOUR,
          day: { key: at('2026-12-29T14:07'), used: 2, hot: true },
        },
      },
    });
    assert.equal(clock(decide(start).waters[0].next), next, hour);
    const plan = programme(start, []);
    assert.equal(clock(line(plan, 'wh').parts[0].from), next, hour);
    // Une seule chauffe par jour, entière : rien la nuit qui suit.
    assert.deepEqual(
      [0, 1].map((d) => line(plan, 'wh', d).parts.map((p) => `${clock(p.from)}-${clock(p.end)}`)),
      [['14h07-17h07'], ['14h07-17h07']],
    );
    assert.ok(plan.next[0].some((e) => e.at === next && / : chauffe$/.test(e.text)));
    // Une fois partie, sa ligne reste, avec l'heure de la fin.
    const later = programme({ ...start, now: at('2026-12-30T14:15'), learned: { water: {} } }, []);
    assert.ok(later.next[0].some((e) => e.at === '17h07' && /fin de la chauffe/.test(e.text)));
  }
});

test('l’eau : pas annoncée à une heure où la maison sera vide depuis trop longtemps', () => {
  const away = { id: 'a', name: 'Adulte', how: 'button', in: false };
  const own = { ...config(), wh_use: 'evening', wh_time: 'man', wh_max_hours: 2 };
  const time = at('2026-12-30T14:30');
  const water = {
    seen: time,
    fullAt: time,
    day: { key: at('2026-12-30T14:00'), used: 1, hot: true },
  };
  const start = entree({
    now: time,
    config: own,
    people: [away],
    emptyHours: own.wh_empty_hours - 24,
    house: maison({ people: [away] }),
    learned: { water },
  });
  assert.equal(decide(start).waters[0].next, null);
});

test('journée de chacun : le passé d’avant la première image vient des relevés et des quarts d’heure vus', () => {
  const t = (text) => at(`2026-12-30T${text}`);
  const from = midnight(now);
  const time = t('13:50');
  const rows = [];
  // Relevés : deux personnes là jusqu'à 8 h, personne jusqu'à 10 h, une seule ensuite.
  for (let q = from; q < time; q += 15 * MIN)
    rows.push({ t: q + 2 * MIN, home: q < t('08:00') ? 2 : q < t('10:00') ? 0 : 1 });
  const seen = { log: [[time, true]] };
  fillDay(seen, { habits: {}, rows, count: 2, from, now: time });
  assert.deepEqual(seen.log, [
    [from, true],
    [t('08:00'), false],
    [t('10:00'), null],
    [time, true],
  ]);
  // Ses propres quarts d'heure, vus une seule fois, disent laquelle était là.
  const slots = {};
  for (let q = t('10:00'); q < time; q += 15 * MIN)
    slots[slotOf(q)] = { n: 1, p: q < t('12:30') ? 0 : 1 };
  const own = { log: [[time, true]] };
  const habits = { since: time - 48 * HOUR, slots };
  fillDay(own, { habits, rows, count: 2, from, now: time });
  assert.deepEqual(own.log, [
    [from, true],
    [t('08:00'), false],
    [t('12:30'), true],
  ]);
  // Une seule fois, et rien d'inventé sans relevé.
  const before = structuredClone(own);
  fillDay(own, { habits, rows, count: 2, from, now: time + HOUR });
  assert.deepEqual(own, before);
  const none = { log: [[time, true]] };
  fillDay(none, { habits: {}, rows: [], count: 2, from, now: time });
  assert.deepEqual(none.log.at(-1), [time, true]);
  const svg = drawPeopleDay({
    people: [{ id: 'a', name: 'A', in: true, log: none.log }],
    now: time,
  });
  assert.ok(!/NaN|null/.test(svg));
});

test('très gros texte : toutes les lignes, dans le cadre, même avec douze pièces ou de longs noms', () => {
  const plan = programme(given(), []);
  const day = plan.days[0];
  const room = day.lines.find((l) => !l.water);
  const water = day.lines.find((l) => l.water);
  for (const count of [1, 5, 11]) {
    const names = Array.from({ length: count }, (_, i) =>
      i ? `Pièce ${i}` : 'Salon et salle à manger',
    );
    const lines = [...names.map((name) => ({ ...room, name })), water];
    const svg = drawBig({ ...plan, days: [{ ...day, lines }, day] });
    const bars = [...svg.matchAll(/<rect x="226" y="([\d.]+)" width="720" height="([\d.]+)"/g)];
    assert.equal(bars.length, count + 1);
    for (const [, y, h] of bars) assert.ok(Number(y) + Number(h) <= 490);
    for (const name of names.slice(1)) assert.ok(svg.includes(`>${name}<`), name);
    assert.ok(svg.includes(`>${water.name}<`));
    assert.ok(!/NaN|undefined/.test(svg));
  }
});

test('longue absence : calcul court, le même par morceaux, et la commande garde la main', async () => {
  const ordinary = given();
  programme(ordinary, []);
  const time = (input) => {
    const from = performance.now();
    programme(input, []);
    return performance.now() - from;
  };
  const base = Math.max(50, time(ordinary));
  for (const back of ['2027-02-05', '2027-04-10', '2027-12-20']) {
    const abs = { on: true, d1: '2027-01-10', h1: '09:30', d2: back, h2: '14:00', how: 'auto' };
    const away = given({ house: { abs } });
    // Avant, 26 jours d'absence prenaient 30 fois le temps d'un jour ordinaire.
    assert.ok(time(away) < 12 * base, back);
    let turns = 0;
    const count = setInterval(() => (turns += 1), 1);
    const plan = await programmeBySlices(away, []);
    clearInterval(count);
    assert.ok(turns >= 2, 'la main est rendue pendant le calcul');
    assert.deepEqual(plan, programme(away, []));
  }
});

test('un calcul devenu inutile s’arrête au lieu de retenir les cartes', async () => {
  const abs = {
    on: true,
    d1: '2027-01-10',
    h1: '09:30',
    d2: '2027-02-05',
    h2: '14:00',
    how: 'auto',
  };
  const away = given({ house: { abs } });
  assert.equal(await programmeBySlices(away, [], () => true), null);
  assert.ok(await programmeBySlices(away, [], () => false));
});

test('les heures creuses se trouvent à la minute près, même au changement d’heure', () => {
  const ranges = [
    { from: 1375, to: 347 },
    { from: 800, to: 1007 },
  ];
  // Fin mars et fin octobre : les deux changements d'heure, minute par minute.
  for (const day of ['2027-03-27T12:00', '2027-10-30T12:00'])
    for (let t = at(day) + 17e3; t < at(day) + 24 * HOUR; t += MIN) {
      const date = new Date(t);
      const m = date.getHours() * 60 + date.getMinutes();
      assert.equal(inRanges(ranges, t), m >= 1375 || m < 347 || (m >= 800 && m < 1007));
    }
});

test('l’eau : le thermostat vient de couper, la carte et le programme donnent la même prochaine chauffe', () => {
  const free = { id: 'a', name: 'Adulte', how: 'button', in: true };
  const ranges = [
    { from: 3 * 60 + 7, to: 7 * 60 + 7 },
    { from: 14 * 60 + 7, to: 17 * 60 + 7 },
  ];
  const house = maison({ people: [free] });
  const said = { '16:57': 0, '17:00': 0 };
  // Le ballon finit de chauffer un peu avant la fin de la plage, puis reste allumé sans consommer. Le deuxième n'a
  // jamais assez de temps : sa journée finie change le temps prévu de la suivante.
  for (const [wh_use, need, next] of [
    ['evening', 2.8, '2026-12-31T14:07'],
    ['evening', 2.9, '2026-12-31T14:07'],
    ['auto', 5, null],
  ]) {
    const own = { ...config(), ranges, waterRanges: ranges, wh_use, wh_time: 'auto' };
    const water = { full: Array(8).fill({ h: 2.6, p: 1, need: null }) };
    let [on, changedAt, left] = [false, 0, need];
    for (let t = at('2026-12-30T14:00'); t < at('2026-12-30T17:20'); t += MIN) {
      const heats = on && left > 0;
      if (heats) left -= 1 / 60;
      const reading = { on, power: heats ? 2300 : 0, powerAt: t, changedAt };
      const plan = waterPlan({ config: own, house });
      trackWater(water, { ranges, plan, reading, people: 1, now: t });
      const start = entree({
        now: t,
        config: own,
        people: [free],
        house,
        whReading: reading,
        learned: { water },
      });
      const [own1] = decide(start).waters;
      water.run = own1.on ? (own1.run ?? null) : null;
      if (own1.on !== on) [on, changedAt] = [own1.on, t];
      if (own1.next === undefined || t < at('2026-12-30T16:50')) continue;
      const text = `${wh_use} ${need} ${clock(t)}`;
      const first = [0, 1]
        .flatMap((d) => line(programme(start, []), 'wh', d).parts)
        .find((p) => p.end > t);
      assert.equal(clock(first.from), clock(own1.next), text);
      assert.equal(first.from, own1.next, text);
      if (next) assert.equal(own1.next, at(next), text);
      const minute = new Date(t).toTimeString().slice(0, 5);
      if (minute in said) said[minute] += 1;
    }
    if (next)
      assert.equal(water.day.hot, true, 'coupé juste avant la fin : l’eau est notée chaude');
  }
  assert.ok(said['17:00'] >= 1 && said['16:57'] >= 1, 'le moment du défaut est bien essayé');
});
