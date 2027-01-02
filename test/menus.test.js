import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { MENU_KEYS } from '../src/menus.js';
import { confirmPresence } from '../src/presence.js';
import { dayPages, drawFaces, drawPeopleDay, facePages } from '../src/dessin-personnes.js';
import { textWidth } from '../src/police.js';
import { configChange, normalizeConfig, normalizeHouse } from '../src/reglages.js';
import { CONTRACTS } from '../src/tarif.js';
import { reader } from '../src/gladys.js';
import { toPng } from '../src/image.js';
import { WIDGETS, imageOf } from '../src/widgets.js';
import { at, maison } from './aide.js';

/** Un faux Thermopilote, avec seulement ce que ces deux cartes lisent et écrivent. */
function faux({ config = {}, house = {}, people = [], photos = {} } = {}) {
  const now = at('2026-12-30T20:00');
  const o = {
    config: normalizeConfig(config),
    house: normalizeHouse({ ...maison(), ...house }),
    saved: [],
    saveConfig: async (change) => {
      o.saved.push(change);
      o.config = normalizeConfig({ ...o.config, ...change });
    },
    settled: async () => {},
    photoOf: (person) => photos[person.id] ?? null,
    setHouse: async (next) => (o.house = normalizeHouse(next)),
    snapshot: () => ({
      now,
      house: o.house,
      config: o.config,
      site: 'http://10.0.0.10:33113',
      cheap: { hours: '', water: '' },
      live: { at: now, people, faults: [], decision: { heaters: [], waters: [] } },
      use: {},
    }),
  };
  o.card = (key, settings) => WIDGETS[key].get(o, { settings });
  o.buttons = async (menu) =>
    (await o.card('reglages', { menu })).components.filter((c) => c.type === 'button' && c.action);
  return o;
}
const tanks = [{ id: 'wh2', name: 'Cumulus', dev: 'c-x' }];

test('carte Réglages : chaque menu, avec chaque contrat, tient dans les limites de Gladys', async () => {
  for (const contract of Object.keys(CONTRACTS))
    for (const price_mode of ['man', 'dev']) {
      const o = faux({ config: { contract, price_mode }, house: { tanks } });
      for (const menu of ['rapides', ...MENU_KEYS, 'wh2']) {
        const content = await o.card('reglages', { menu });
        assert.deepEqual(validateWidgetContent(content), [], `${contract} ${menu}`);
      }
      for (const menu of [...MENU_KEYS, 'wh2']) {
        await WIDGETS.reglages.action(o, 'menu', {}, { menu });
        const content = await o.card('reglages', { menu: 'tous' });
        assert.deepEqual(validateWidgetContent(content), [], `tous, ${contract} ${menu}`);
        assert.ok(content.components.some((c) => c.action?.key === 'menu'));
      }
    }
});

test('carte Réglages : le manifeste propose tous les menus, et une carte déjà posée ne change pas', async () => {
  const text = await readFile(
    new URL('../gladys-assistant-integration.json', import.meta.url),
    'utf8',
  );
  const [menu] = JSON.parse(text).widgets.find((w) => w.key === 'reglages').settings;
  assert.equal(menu.default, 'rapides');
  assert.deepEqual(
    menu.options.map((o) => o.value),
    [
      'rapides',
      'tous',
      'page',
      'page_grand',
      ...[1, 2, 3, 4, 5, 6].map((n) => `suite_${n}`),
      ...MENU_KEYS,
    ],
  );
  const o = faux();
  assert.deepEqual(await o.card('reglages', { menu: 'rapides' }), await o.card('reglages', {}));
});

test('carte Réglages : enregistrer sans rien changer ne change rien, et tous les réglages y sont', async () => {
  const seen = new Set();
  // En automatique, les valeurs à saisir à la main ne sont pas proposées.
  const hand = { meter_delay_mode: 'man', reserve_mode: 'man', window_drop_mode: 'man' };
  const water = { wh_time: 'man', wh_power_mode: 'man' };
  for (const [contract, modes] of [
    ...Object.keys(CONTRACTS).map((key) => [key, {}]),
    ['hc', { ...hand, ...water }],
  ]) {
    const o = faux({ config: { contract, ...modes }, house: { tanks } });
    const before = structuredClone([o.config, o.house]);
    for (const menu of [...MENU_KEYS, 'wh2'])
      for (const { action } of await o.buttons(menu)) {
        const values = Object.fromEntries(action.fields.map((f) => [f.key, f.default]));
        Object.keys(values).forEach((key) => seen.add(key));
        await WIDGETS.reglages.action(o, action.key, action.params, values);
      }
    assert.deepEqual([o.config, o.house], before, contract);
  }
  const o = faux({ house: { tanks } });
  for (const menu of [...MENU_KEYS, 'wh2'])
    for (const { action } of await o.buttons(menu))
      for (const { key } of action.fields)
        assert.ok(
          !['wh_power', 'wh_max_hours', 'meter_delay', 'reserve', 'window_drop'].includes(key),
          key,
        );
  // `next_prices` : un changement de prix prévu se prépare dans l'interface.
  const missing = Object.keys(normalizeConfig()).filter(
    (key) => !seen.has(key) && !/anges$/.test(key) && key !== 'next_prices',
  );
  assert.deepEqual(missing, []);
});

test('carte Réglages : une valeur est enregistrée au bon endroit, une valeur fausse est refusée', async () => {
  const o = faux({ house: { tanks } });
  const act = (key, values) => WIDGETS.reglages.action(o, key, {}, values);
  await act('m_power_0', { max_power: 9000 });
  assert.deepEqual(o.saved, [{ max_power: 9000 }]);
  await act('m_back_0', { adv: 'fix', adv_min: 45, night: '23:00-07:00' });
  assert.deepEqual([o.house.adv, o.house.advMin, o.config.night], ['fix', 45, '23:00-07:00']);
  await act('m_back_0', { night: '' });
  assert.equal(o.config.night, '');
  await act('m_wh2_0', { wh_mode: 'force' });
  assert.equal(o.house.tanks[0].wh_mode, 'force');
  assert.equal(o.config.wh_mode, 'smart', 'le premier chauffe-eau ne bouge pas');
  await assert.rejects(act('m_power_0', { max_power: 99 }), /Réglage refusé/);
  await assert.rejects(act('m_back_0', { night: 'le soir' }), /22:00-06:00/);
  await assert.rejects(act('m_contract_1', { off_peak: '' }), /22:00-06:00/);
  await assert.rejects(act('menu', { menu: 'rien' }), /Menu inconnu/);
  await assert.rejects(act('m_rien_0', {}), /Action inconnue/);
  assert.ok(configChange({ max_power: 9000 }));
});

test('carte Personnes présentes : qui est là, depuis quand, et un bouton pour qui n’est pas suivi', async () => {
  const people = [
    { id: 'a', name: 'Alex', how: 'device', in: true, at: at('2026-12-30T18:02') },
    { id: 'b', name: 'Sam', how: 'button', in: false, at: at('2026-12-29T08:10') },
    { id: 'c', name: 'Lou', how: 'hours', in: true, at: null },
  ];
  const o = faux({ people, house: { people } });
  const content = await o.card('absence', { view: 'personnes' });
  assert.deepEqual(validateWidgetContent(content), []);
  const [image, button] = content.components;
  assert.match(
    image.alt.fr,
    /^Alex : présent depuis 18h02, Sam : absent depuis .+8h10, Lou : présent$/,
  );
  assert.deepEqual(validateWidgetImage(await imageOf(image.key)), []);
  assert.equal(content.components.length, 2, 'l’image et un seul bouton');
  const day = await o.card('absence', { view: 'personnes_jour' });
  assert.deepEqual(validateWidgetContent(day), []);
  assert.notEqual(day.components[0].key, image.key);
  await WIDGETS.absence.action(o, button.action.key, button.action.params);
  assert.equal(o.house.people[1].in, true);
  await assert.rejects(WIDGETS.absence.action(o, 'p_0', { id: 'a', in: false }), /inconnue/);
  const empty = await faux().card('absence', { view: 'personnes' });
  assert.deepEqual(validateWidgetContent(empty), []);
});

test('photos de profil : dessinées à la place de la lettre, et seulement de vraies photos', async () => {
  const png = await toPng(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><rect width="60" height="40" fill="#c33"/></svg>',
  );
  const picture = `data:image/png;base64,${png.toString('base64')}`;
  const users = [
    { selector: 'a', firstname: 'Alex', picture },
    { selector: 'b', firstname: 'Sam', picture: null },
    { selector: 'c', firstname: 'Lou', picture: 'data:image/svg+xml;base64,AAAA' },
    { selector: 'd', firstname: 'Max', picture: 'https://exemple.fr/photo.png' },
  ];
  const client = reader('http://gladys', 'cle', async () => Response.json(users));
  assert.deepEqual(
    (await client.photos()).map((u) => u.photo),
    [picture, null, null, null],
  );
  const people = [
    { id: 'a', name: 'Alex', how: 'user', ref: 'a', in: true, at: null },
    { id: 'b', name: 'Sam', how: 'user', ref: 'b', in: false, at: null },
  ];
  const now = at('2026-12-30T20:00');
  const shown = drawFaces({ people: [{ ...people[0], photo: picture }, people[1]], now });
  assert.match(shown, /<image href="data:image/);
  assert.doesNotMatch(shown, />A</);
  assert.match(shown, />S</);
  for (const view of ['personnes', 'personnes_jour']) {
    const before = await faux({ people, house: { people } }).card('absence', { view });
    const o = faux({ people, house: { people }, photos: { a: picture, b: picture } });
    const [image] = (await o.card('absence', { view })).components;
    assert.notEqual(image.key, before.components[0].key, 'la photo arrive tout de suite');
    assert.deepEqual(validateWidgetImage(await imageOf(image.key)), []);
  }
});

test('dessins des personnes : chacun visible, quel que soit leur nombre, sans texte qui déborde', () => {
  const now = at('2026-12-30T13:12');
  const person = (i) => ({
    id: `p${i}`,
    name: ['Alex', 'Jean-Christophe', '<Sam>', 'Lou', 'Camille'][i % 5],
    in: i % 2 === 0,
    at: [now - 60e3, at('2026-12-29T22:10'), at('2026-12-20T08:00'), null][i % 4],
    log: [[at('2026-12-29T22:10'), true]],
  });
  for (let n = 1; n <= 9; n += 1) {
    const people = Array.from({ length: n }, (_, i) => person(i));
    const faces = Array.from({ length: facePages(people) }, (_, page) =>
      drawFaces({ people, now }, { page }),
    );
    assert.equal(faces.join('').match(/r="\d+(\.\d+)?" fill="(none|#1d6b4a)"/g).length, n);
    const days = Array.from({ length: dayPages(people) }, (_, page) =>
      drawPeopleDay({ people, now }, { page }),
    );
    for (const svg of [...faces, ...days]) {
      assert.ok(!/NaN|undefined|<Sam>/.test(svg));
      for (const [, x, size, more, words] of svg.matchAll(
        /<text x="([\d.]+)" y="[\d.]+" font-size="([\d.]+)"([^>]*)>([^<]*)</g,
      )) {
        const wide = textWidth(
          words.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)),
          Number(size),
          /700/.test(more),
        );
        const left = Number(x) - (/middle/.test(more) ? wide / 2 : /end/.test(more) ? wide : 0);
        assert.ok(left >= 0 && left + wide <= 381, `${n} : ${words}`);
      }
    }
  }
});

test('journée de chacun : passé vu, suite prévue, rien d’inventé quand ce n’est pas connu', () => {
  const now = at('2026-12-30T12:00');
  const log = [
    [at('2026-12-29T20:00'), true],
    [at('2026-12-30T06:00'), false],
  ];
  const people = [{ id: 'a', name: 'Alex', in: false, at: log[1][0], log }];
  const bars = (svg, color) =>
    [
      ...svg.matchAll(
        new RegExp(
          `x="([\\d.]+)" y="\\d+" width="([\\d.]+)" height="\\d+" rx="4" fill="${color}"/`,
          'g',
        ),
      ),
    ].map(([, x, w]) => [Number(x), Number(w)]);
  const plain = drawPeopleDay({ people, now });
  assert.deepEqual(bars(plain, '#3cc98a'), [[12, 89]]); // 0 h à 6 h
  assert.deepEqual(bars(plain, '#51656d'), [[101, 89]]); // 6 h à midi
  assert.doesNotMatch(plain, /Prévu/);
  const next = { a: [{ from: at('2026-12-30T18:00'), end: at('2026-12-31T08:00'), mode: 'oui' }] };
  const planned = drawPeopleDay({ people, now, next });
  assert.deepEqual(bars(planned, '#3cc98a')[1], [279, 89]); // 18 h à minuit
  assert.match(planned, /Prévu/);
});

test('présence : les changements du jour sont gardés, les vieux oubliés', () => {
  const memory = { a: { in: true, goneAt: null, at: 0 } };
  const see = (isIn, hour) =>
    confirmPresence([{ id: 'a', how: 'button', in: isIn }], memory, hour * 36e5, 10)[0];
  // Mémoire d'une ancienne version : le dernier changement connu sert de début.
  assert.deepEqual(see(true, 5).log, [[0, true]]);
  see(false, 8);
  see(true, 17);
  assert.deepEqual(see(true, 18).log, [
    [0, true],
    [8 * 36e5, false],
    [17 * 36e5, true],
  ]);
  assert.deepEqual(see(true, 60).log, [[17 * 36e5, true]]);
});

test('présence : « absent depuis » part du vrai départ, pas de la fin du délai', () => {
  const memory = {};
  const see = (isIn, minute) =>
    confirmPresence([{ id: 'a', how: 'device', in: isIn }], memory, minute * 60e3, 10)[0];
  assert.equal(see(true, 1).at, null, 'jamais vu changer');
  assert.equal(see(false, 5).in, true);
  assert.deepEqual([see(false, 16).in, see(false, 17).at], [false, 5 * 60e3]);
  assert.equal(see(true, 30).at, 30 * 60e3);
  assert.equal(see(true, 40).at, 30 * 60e3);
});
