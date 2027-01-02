import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { MENU_KEYS } from '../src/menus.js';
import { confirmPresence } from '../src/presence.js';
import { configChange, normalizeConfig, normalizeHouse } from '../src/reglages.js';
import { CONTRACTS } from '../src/tarif.js';
import { WIDGETS } from '../src/widgets.js';
import { at, maison } from './aide.js';

/** Un faux Thermopilote, avec seulement ce que ces deux cartes lisent et écrivent. */
function faux({ config = {}, house = {}, people = [] } = {}) {
  const now = at('2026-12-30T20:00');
  const o = {
    config: normalizeConfig(config),
    house: normalizeHouse({ ...maison(), ...house }),
    saved: [],
    saveConfig: async (change) => {
      o.saved.push(change);
      o.config = normalizeConfig({ ...o.config, ...change });
    },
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
    ['rapides', 'tous', 'page', 'page_grand', ...MENU_KEYS],
  );
  const o = faux();
  assert.deepEqual(await o.card('reglages', { menu: 'rapides' }), await o.card('reglages', {}));
});

test('carte Réglages : enregistrer sans rien changer ne change rien, et tous les réglages y sont', async () => {
  const seen = new Set();
  for (const contract of Object.keys(CONTRACTS)) {
    const o = faux({ config: { contract }, house: { tanks } });
    const before = structuredClone([o.config, o.house]);
    for (const menu of [...MENU_KEYS, 'wh2'])
      for (const { action } of await o.buttons(menu)) {
        const values = Object.fromEntries(action.fields.map((f) => [f.key, f.default]));
        Object.keys(values).forEach((key) => seen.add(key));
        await WIDGETS.reglages.action(o, action.key, action.params, values);
      }
    assert.deepEqual([o.config, o.house], before, contract);
  }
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
  const [tile, { items }, button] = content.components;
  assert.equal(tile.value.fr, '2 sur 3');
  assert.equal(items[0].value.fr, 'Présent depuis 18h02');
  assert.match(items[1].value.fr, /^Absent depuis .+8h10$/);
  assert.equal(items[2].value.fr, 'Présent');
  assert.equal(content.components.length, 3, 'un seul bouton');
  await WIDGETS.absence.action(o, button.action.key, button.action.params);
  assert.equal(o.house.people[1].in, true);
  await assert.rejects(WIDGETS.absence.action(o, 'p_0', { id: 'a', in: false }), /inconnue/);
  const empty = await faux().card('absence', { view: 'personnes' });
  assert.deepEqual(validateWidgetContent(empty), []);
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
