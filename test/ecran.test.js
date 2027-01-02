// La carte « Toute l'interface » : les onglets de la page web en images, avec un vrai observateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { screen, tabs } from '../src/ecran.js';
import { cuts, layout, parse, visible } from '../src/mise-en-page.js';
import { createObserver } from '../src/observateur.js';
import { toPng } from '../src/image.js';
import { textWidth } from '../src/police.js';
import { lookFor } from '../src/styles.js';
import { WIDGETS, imageOf } from '../src/widgets.js';
import { maison } from './aide.js';

const TEMPS = { 't-salon': 19.3, 't-cuisine': 18, 't-chambre': 17.2 };
const feature = (selector, category, type, last_value) => ({
  name: type,
  selector,
  category,
  type,
  last_value,
  last_value_changed: new Date().toISOString(),
});
async function vrai(house = maison()) {
  const devices = [
    ...Object.entries(TEMPS).map(([s, v]) => ({
      name: s,
      features: [feature(s, 'temperature-sensor', 'decimal', v)],
    })),
    ...['c-salon', 'c-cuisine', 'c-chambre', 'c-eau'].map((s) => ({
      name: s,
      features: [feature(s, 'switch', 'binary', 0), feature(`p-${s}`, 'switch', 'power', 0)],
    })),
    { name: 'Compteur', features: [feature('compteur', 'energy-sensor', 'power', 700)] },
  ];
  const data = {};
  const observer = createObserver({
    store: { read: async (k, d) => data[k] ?? d, write: async (k, v) => (data[k] = v) },
    base: 'http://gladys',
    log: { info() {}, warn() {}, error() {}, debug() {} },
    saveConfig: (change) => observer.setConfig({ ...observer.config, ...change }),
    fetcher: async (url) => {
      const path = String(url);
      const body = path.endsWith('/login')
        ? { access_token: 'j', session_id: 's', firstname: 'Test', role: 'admin' }
        : path.endsWith('api_key')
          ? { api_key: 'K', session_id: 's1' }
          : path.endsWith('/device')
            ? devices
            : [];
      return { ok: true, status: 200, json: async () => body, text: async () => '' };
    },
  });
  await observer.load();
  await observer.setConfig({ control: false });
  await observer.link('a@b.c', 'x');
  if (house) await observer.setHouse(house);
  await observer.refresh?.();
  return observer;
}
const card = (o, menu = 'page', theme) => WIDGETS.reglages.get(o, { settings: { menu, theme } });
const press = (o, key, values, params = {}) => WIDGETS.reglages.action(o, key, params, values);
const buttons = (content) => content.components.filter((c) => c.action);
const find = (content, key) => buttons(content).find((c) => c.action.key === key);
const textOf = ({ svg }) =>
  [...svg.matchAll(/<text[^>]*>([^<]*)</g)]
    .map(([, t]) => t.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)))
    .join(' ');

test('la largeur des textes est celle de la police des images', () => {
  // Valeurs lues dans DejaVu Sans : « i » 0,278, « W » 0,989, « € » 0,636.
  assert.ok(Math.abs(textWidth('i', 1000) - 278) < 1);
  assert.ok(Math.abs(textWidth('W', 1000) - 989) < 1);
  assert.ok(Math.abs(textWidth('€', 1000) - 636) < 1);
  assert.ok(textWidth('Salon', 16, true) > textWidth('Salon', 16));
});

test('chaque onglet de la page a son image, acceptée par Gladys, dans le même ordre', async () => {
  const o = await vrai();
  const page = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const list = /const TABS = \[([\s\S]*?)\n {6}\];/.exec(page)[1];
  assert.deepEqual(
    [...list.matchAll(/\['(\w+)', '([^']+)'\]/g)].map(([, k, n]) => [k, n]),
    tabs().map(([k, n]) => [k, n]),
  );
  for (const [tab, name] of tabs()) {
    await press(o, 'onglet', { tab });
    const content = await card(o);
    assert.deepEqual(validateWidgetContent(content), [], tab);
    const [image, first] = content.components;
    assert.equal(image.type, 'image');
    assert.equal(first.action.key, 'onglet', 'changer d’onglet reste toujours le premier bouton');
    assert.ok(buttons(content).length <= 4);
    const png = await imageOf(image.key);
    assert.deepEqual(validateWidgetImage(png), [], `image de ${name}`);
  }
});

test('habitudes : chaque personne a sa grille et sa couleur, une case donne son détail', async () => {
  const state = structuredClone((await vrai()).snapshot());
  state.house.people = ['a', 'b'].map((id) => ({ id, name: `Nom ${id}`, how: 'button', in: true }));
  const slots = (p) => Object.fromEntries([0, 1, 2, 3].map((q) => [`5-${64 + q}`, { p, n: 5 }]));
  Object.assign(state.learned, {
    habits: slots(1),
    people: { a: { slots: slots(0.8) }, b: { slots: slots(0) } },
  });
  const draw = (view) => {
    let all = '';
    for (let page = 0, pages = 1; page < pages; page += 1) {
      const shown = screen(state, { view: { tab: 'personnes', slot: '5-16', ...view }, page });
      pages = shown.pages;
      all += shown.svg;
    }
    return all.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ') + all;
  };
  const [all, a] = [draw({}), draw({ who: 'a' })];
  assert.match(all, /Vendredi 16 h : quelqu(&#39;|')un là 100 % du temps, sur 5 semaines/);
  assert.match(a, /Vendredi 16 h : Nom a là 80 % du temps, sur 5 semaines/);
  assert.match(a, /fill="#4aa3e0" opacity="0\.84"/);
});

test('un texte ne sort pas de l’image et n’est jamais coupé', async () => {
  const o = await vrai();
  const state = o.snapshot();
  for (const [size, width, height] of [
    ['normal', 1280, 720],
    ['grand', 720, 405],
    ['suite', 560, 315],
  ])
    for (const [tab] of tabs()) {
      const first = screen(state, { view: { tab }, size });
      assert.match(first.svg, new RegExp(`viewBox="0 0 ${width} ${height}"`));
      for (let page = 0; page < first.pages; page += 1) {
        const { svg } = screen(state, { view: { tab }, page, size });
        assert.ok(!/undefined|NaN|\[object/.test(svg), `${tab} ${page}`);
        // Une zone découpée sur tout l'écran faisait échouer l'image, avec certains textes.
        assert.ok(!svg.includes('id="page"'));
        const [, edge, down] = /<g transform="translate\((\d+) ([-\d.]+)\)">/.exec(svg);
        const own = svg
          .slice(svg.indexOf('<g transform="translate('), svg.lastIndexOf('</g><rect'))
          .replace(/<svg[\s\S]*?<\/svg>/g, '');
        for (const [, x, y, fs, bold, text] of own.matchAll(
          /<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"( font-weight="700")?[^>]*>([^<]*)</g,
        )) {
          const plain = text.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
          const right = Number(x) + Number(edge) + textWidth(plain, Number(fs), Boolean(bold));
          const base = Number(y) + Number(down);
          assert.ok(right <= width + 1, `${size} ${tab} ${page} trop large : ${plain}`);
          assert.ok(base <= height + 1, `${size} ${tab} ${page} trop bas : ${plain}`);
        }
      }
    }
});

test('découpe en écrans : jamais au milieu d’un élément, et rien n’est perdu', () => {
  const made = layout(
    parse(`<ul>${'<li class="l"><b>Ligne</b><small>x</small></li>'.repeat(40)}</ul>`),
    600,
  );
  const list = cuts(made, 300);
  assert.ok(list.length > 4);
  const seen = new Set();
  for (const part of list) {
    assert.ok(part.end - part.top <= 300);
    for (const op of visible(made, part, 300)) {
      if (!op.text) continue;
      assert.ok(op.y >= part.top - 0.5 && op.y + op.h <= part.end + 0.5, 'texte tranché');
      seen.add(op);
    }
  }
  assert.equal(seen.size, made.ops.filter((op) => op.text).length, 'rien ne manque');
});

test('boutons : suite, graphique, pièce montrée, journal et partie des réglages changent l’image', async () => {
  const o = await vrai();
  const key = async () => (await card(o)).components[0].key;
  await press(o, 'onglet', { tab: 'vue' });
  const start = await key();
  await press(o, 'voir', { room: 'chambre', spin: '1' });
  assert.notEqual(await key(), start);
  await press(o, 'onglet', { tab: 'energie' });
  const top = await card(o);
  const next = find(top, 'suite');
  assert.match(next.label.fr, /^Suite \(2 sur \d+\)$/);
  await press(o, 'suite', undefined, next.action.params);
  assert.notEqual(await key(), top.components[0].key);
  for (const [k] of [['total'], ['barres']]) await press(o, 'courbes', { all: k, graph: 'cadran' });
  await press(o, 'onglet', { tab: 'journal' });
  await press(o, 'journal', undefined, { alerts: true });
  assert.equal(find(await card(o), 'journal').label.fr, 'Tout le journal');
  // Chaque partie proposée s'ouvre en haut de l'écran, avec son formulaire quand elle en a un.
  for (const [tab, ...some] of [
    ['reglages', 'hours', 'order', 'link'],
    ['temp', 't-night', 't-salon'],
    ['appareils', 'a-salon', 'a-wh', 'a-mute'],
  ]) {
    await press(o, 'onglet', { tab });
    const parts = find(await card(o), 'partie').action.fields[0].options.map((x) => x.value);
    for (const part of some) assert.ok(parts.includes(part), part);
    for (const part of parts) {
      await press(o, 'partie', { part });
      const content = await card(o);
      assert.deepEqual(validateWidgetContent(content), [], part);
    }
    // Une partie d'un autre onglet n'est pas acceptée.
    await assert.rejects(press(o, 'partie', { part: 'x' }), /Choix inconnu/);
  }
  for (const wrong of [
    ['onglet', { tab: 'x' }],
    ['partie', { part: 'x' }],
    ['voir', { room: 'x', spin: '0' }],
    ['courbes', { all: 'x', graph: 'cadran' }],
  ])
    await assert.rejects(press(o, ...wrong), /Choix inconnu/);
  await assert.rejects(press(o, 'suite', undefined, { page: -1 }), /Choix inconnu/);
});

test('boutons : ils changent vraiment la maison, avec les mêmes règles que les autres cartes', async () => {
  const o = await vrai();
  await press(o, 'case', { room: 'chambre', mode: '1', t: 16.5 });
  assert.deepEqual(o.house.rooms.find((r) => r.id === 'chambre').t, [19, 16.5, 17, 16, 7]);
  await assert.rejects(press(o, 'case', { room: 'chambre', mode: '1', t: 40 }), /5 à 25/);
  await press(o, 'present', { who: 'a', in: 'non' });
  assert.equal(o.house.people[0].in, false);
  await press(o, 'present', { who: 'a', in: 'oui' });
  await press(o, 'chauffe', { room: 'salon', t: '20.5', how: '2' });
  assert.equal(o.snapshot().live.decision.rooms.salon.hold.t, 20.5);
  await press(o, 'm_heat_0', { min_on: 7 });
  assert.equal(o.config.min_on, 7);
  await press(o, 'onglet', { tab: 'absences' });
  assert.ok(find(await card(o), 'absence'));
  await assert.rejects(press(o, 'chauffe', { room: 'x', t: '20', how: '2' }), /Action inconnue/);
});

test('gros texte : le titre va dans l’en-tête, et aucune pièce ne manque', async () => {
  const o = await vrai();
  const view = { tab: 'temp' };
  const big = screen(o.snapshot(), { view, size: 'grand' });
  assert.match(textOf(big), /Températures onglet 2 sur 10/);
  for (const room of o.house.rooms.filter((r) => r.id !== 'couloir'))
    if (textOf(screen(o.snapshot(), { view })).includes(room.name))
      assert.ok(textOf(big).includes(room.name), room.name);
  // Le dessin vient en premier, sans les boutons déjà sous l'image.
  assert.doesNotMatch(
    textOf(screen(o.snapshot(), { view: { tab: 'vue' }, size: 'grand' })),
    /Tourner/,
  );
});

test('plusieurs cartes : la page se suit, la première a les boutons, la dernière la suite', async () => {
  const o = await vrai();
  const all = async (n) => {
    const list = [];
    for (let i = 1; i <= n; i += 1) list.push(await card(o, `suite_${i}`));
    return list;
  };
  await press(o, 'onglet', { tab: 'reglages' });
  await all(3);
  const first = await all(3);
  const keys = (c) => c.components.filter((x) => x.type === 'button').map((b) => b.action.key);
  for (const c of first) assert.deepEqual(validateWidgetContent(c), []);
  assert.ok(keys(first[0]).includes('onglet') && !keys(first[0]).includes('suite'));
  assert.deepEqual(keys(first[1]), []);
  assert.deepEqual(keys(first[2]), ['suite']);
  const images = first.map((c) => c.components[0].key);
  assert.equal(new Set(images).size, 3);
  const { params } = first[2].components.at(-1).action;
  assert.deepEqual(params, { page: 3, many: 1 });
  await WIDGETS.reglages.action(o, 'suite', params);
  const second = await all(3);
  assert.ok(second.every((c) => !images.includes(c.components[0].key)));
  // Une carte retirée : la dernière qui reste reprend le bouton.
  await all(2);
  await all(2);
  assert.ok(keys((await all(2))[1]).includes('suite'));
  // Un onglet court : les cartes de trop le disent, sans image.
  await press(o, 'onglet', { tab: 'journal' });
  const last = await card(o, 'suite_6');
  assert.deepEqual(validateWidgetContent(last), []);
  assert.match(last.components[0].text.fr, /Fin de la page/);
});

test('les dessins vont avec la carte : sombres dans une carte sombre, clairs dans une claire', async () => {
  const o = await vrai();
  await o.saveConfig({ look: 'epure' });
  const light = /#f7f4ee/;
  const view = { tab: 'vue' };
  assert.doesNotMatch(screen(o.snapshot(), { view, theme: 'sombre' }).svg, light);
  assert.match(screen(o.snapshot(), { view, theme: 'clair' }).svg, light);
  assert.equal(lookFor('neon', true), 'neon');
  assert.equal(lookFor('neon', false), 'epure');
});

test('une image en cours de dessin ne bloque pas Thermopilote, un dessin faux n’arrête pas les autres', async () => {
  const o = await vrai();
  const { svg } = screen(o.snapshot(), { view: { tab: 'vue' } });
  let beats = 0;
  const beat = setInterval(() => (beats += 1), 5);
  const [png] = await Promise.all([toPng(svg, 2), assert.rejects(toPng('<svg', 1))]);
  clearInterval(beat);
  assert.ok(png.length > 1000);
  assert.ok(beats > 5, `${beats}`);
});

test('un nom avec des signes spéciaux reste un nom', async () => {
  const house = maison();
  house.rooms[0].name = '<b>A&B</b>';
  const o = await vrai(house);
  assert.match(textOf(screen(o.snapshot(), { view: { tab: 'temp' } })), /<b>A&B<\/b>/);
});

test('avant le dessin de la maison, les onglets s’affichent quand même, en clair aussi', async () => {
  const o = await vrai(null);
  for (const [tab] of tabs()) {
    await press(o, 'onglet', { tab });
    for (const menu of ['page', 'page_grand'])
      assert.deepEqual(validateWidgetContent(await card(o, menu, 'clair')), [], tab);
  }
});

test('chaque réglage a une seule place : appareils d’un côté, températures et horaires de l’autre', async () => {
  const house = maison();
  house.items.push({ id: 'f1', k: 'window', l: 0, x: 0, y: 2, v: 1, dev: 'f-salon' });
  const o = await vrai(house);
  const read = (tab, part) => {
    const view = { tab, part };
    const { pages } = screen(o.snapshot(), { view, page: 0 });
    return Array.from({ length: pages }, (_, page) =>
      textOf(screen(o.snapshot(), { view, page })),
    ).join(' ');
  };
  const salon = read('appareils', 'a-salon');
  for (const text of [
    'Mesure de puissance',
    'Arrêt forcé',
    'Capteur d’ouverture',
    'Ajouter un capteur',
  ])
    assert.ok(salon.replace(/'/g, '’').includes(text), text);
  assert.match(read('appareils', 'a-wh'), /Temps de chauffe par jour/);
  assert.match(read('appareils', 'a-mute'), /Capteur considéré muet/);
  const energy = read('energie');
  assert.match(energy, /Arrêt forcé/);
  assert.doesNotMatch(energy, /Automatique : mesurée|En cas d.égalité/);
  const temp = read('temp', 't-night');
  for (const text of ['Hors-gel', 'Horaires de nuit', 'Chambre'])
    assert.ok(temp.includes(text), text);
  assert.doesNotMatch(temp, /Vitesse de chauffe/);
  assert.match(read('appris'), /Vitesse de chauffe/);
  assert.match(read('personnes'), /Délai avant de croire à un départ/);
  assert.match(read('absences'), /Température avant ton retour/);
  const settings = read('reglages', 'order');
  assert.match(settings, /Ordre des pièces[\s\S]*Monter/);
  assert.doesNotMatch(settings, /Avant un retour|Présence et capteurs|Chauffe-eau/);
});

test('un texte ajouté plus haut dans la page ne change pas l’image des écrans du dessous', async () => {
  const o = await vrai();
  const view = { tab: 'temp', part: 't-night' };
  const draw = () => screen(o.snapshot(), { view, part: 'part-t-night', size: 'suite' }).svg;
  const before = draw();
  await o.saveConfig({ summer: true }); // un message de plus en haut de chaque onglet
  assert.equal(draw(), before);
});
