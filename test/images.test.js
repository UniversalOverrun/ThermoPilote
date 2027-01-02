// Toutes les cartes, tous leurs réglages d'affichage et tous leurs boutons : une image ne change que si son dessin a
// changé, et aucune ne reste vide. Une nouvelle carte ou un nouveau choix du manifeste est pris en compte tout seul.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { maison } from './aide.js';
import { createCards } from './gladys-cartes.js';
import { createApp } from '../src/app.js';
import { VIEWS, WIDGETS } from '../src/widgets.js';
import { localDay } from '../src/temps.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 864e5;
const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
let directory;
let server;
let app;
let gladys;
let cards;
let salon = 17;
let plain; // réglages de départ : les boutons essayés avant en ont changé

const feature = (selector, category, type, last_value) => ({
  name: type,
  selector,
  category,
  type,
  last_value,
  read_only: false,
  last_value_changed: new Date(Date.now() - 36e5).toISOString(),
});
const devices = () => [
  ...['salon', 'cuisine', 'chambre'].map((n) => ({
    name: `Capteur ${n}`,
    features: [
      feature(`t-${n}`, 'temperature-sensor', 'decimal', n === 'salon' ? salon : 18),
      feature(`h-${n}`, 'humidity-sensor', 'decimal', 50),
    ],
  })),
  ...['salon', 'cuisine', 'chambre', 'eau'].map((n) => ({
    name: `Contacteur ${n}`,
    features: [
      feature(`c-${n}`, 'switch', 'binary', n === 'salon' ? 1 : 0),
      feature(`p-${n}`, 'switch', 'power', n === 'salon' ? 1380 : 0),
    ],
  })),
  { name: 'Compteur', features: [feature('compteur', 'energy-sensor', 'power', 1700)] },
];

/** Consommation de chaque mois et de chaque jour, pour les bilans. */
const months = () => {
  const circuits = ['c-salon', 'c-cuisine', 'c-chambre', 'c-eau', 'compteur'];
  const part = (days, wh) => ({
    cold: 8 * days,
    felt: days * DAY,
    gap: 0,
    use: Object.fromEntries(
      circuits.map((c, i) => [
        c,
        { time: days * DAY, wh: wh * (i + 2), paid: wh * (i + 2), cost: i + 1 },
      ]),
    ),
  });
  const now = new Date();
  const back = (n) => localDay(new Date(now.getFullYear(), now.getMonth() - n, 15)).slice(0, 7);
  return {
    list: Object.fromEntries([1, 2, 3, 13].map((n) => [back(n), part(30, 9000 + n * 700)])),
    days: Object.fromEntries(
      Array.from({ length: 60 }, (_, n) => [localDay(new Date(now - n * DAY)), part(1, 900)]),
    ),
  };
};

before(async () => {
  server = createServer(async (req, res) => {
    for await (const _ of req);
    const send = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.url === '/api/v1/login')
      return send(200, { access_token: 'j', session_id: 's', firstname: 'T', role: 'admin' });
    if (req.url === '/api/v1/session/api_key') return send(201, { api_key: 'K', session_id: 's1' });
    if (req.url === '/api/v1/device') return send(200, devices());
    if (req.url === '/api/v1/system/info') return send(200, { local_ip: '10.0.0.10' });
    if (req.url.startsWith('/api/v1/user')) return send(200, []);
    return req.method === 'POST' ? send(200, {}) : send(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  directory = await mkdtemp(join(tmpdir(), 'tp-'));
  await writeFile(join(directory, 'memoire.json'), JSON.stringify({ months: months() }));
  gladys = createFakeGladys({
    config: Object.fromEntries(
      manifest.config_schema.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]),
    ),
  });
  gladys.startContainer = async () => {};
  app = await createApp({
    gladys,
    base: `http://127.0.0.1:${server.address().port}`,
    selector: 'ext-test',
    directory,
    port: 20000 + Math.floor(Math.random() * 20000),
    log: silent,
    period: 1e9,
    pause: 300,
    pulls: Infinity,
  });
  await gladys.connect();
  await app.observer.link('a@b.c', 'bon');
  await app.observer.setHouse(
    maison({
      people: ['a', 'b'].map((id) => ({ id, name: id, how: 'button', in: true })),
    }),
  );
  await app.observer.refresh();
  cards = createCards(gladys);
  plain = app.observer.config;
});

after(async () => {
  cards.close();
  await app.stop();
  server.closeAllConnections();
  server.close();
  await rm(directory, { recursive: true });
});

/** Chaque choix de chaque réglage d'affichage ; pour une pièce, toutes les vues, au chauffage et au chauffe-eau. */
const layouts = (widget) => {
  const lists = Object.fromEntries(
    widget.settings
      .filter((s) => s.options?.length)
      .map((s) => [s.key, s.options.map((o) => o.value)]),
  );
  if (widget.key === 'piece')
    return ['salon', 'chambre', 'wh'].flatMap((room) =>
      lists.view.flatMap((view) =>
        (room === 'chambre' ? ['auto'] : lists.graph).map((graph) => ({
          card: room,
          room: room === 'wh' ? undefined : room,
          view,
          graph,
        })),
      ),
    );
  const [[first, values], ...others] = Object.entries(lists);
  return [
    ...values.map((v) => ({ [first]: v })),
    ...others.flatMap(([key, list]) => list.map((v) => ({ [key]: v }))),
  ];
};
const buttonsOf = (box) =>
  (box.content?.components ?? []).filter((c) => c.type === 'button' && c.action);
/** De quoi remplir un formulaire : la valeur proposée, ou un autre choix pour que quelque chose change. */
const fill = (fields = []) =>
  Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.type === 'select'
        ? (f.options.find((o) => o.value !== f.default) ?? f.options[0]).value
        : (f.default ?? (f.type === 'number' ? (f.min ?? 1) : f.type === 'boolean' ? true : '')),
    ]),
  );
const idOf = ({ action }) => `${action.key}${JSON.stringify(action.params ?? {})}`;
const nameOf = (box) => `${box.model} ${JSON.stringify(box.settings)}`;

for (const widget of manifest.widgets)
  test(`cartes « ${widget.label?.fr ?? widget.key} » : chaque bouton ne change que les images concernées`, async () => {
    const list = layouts(widget).map((settings) => [widget.key, settings]);
    await cards.open(list);
    await wait(2600); // les images de l'ouverture sont arrivées
    cards.changes();
    const wrong = [];
    let pressed = 0;
    const check = (what, box, key) => {
      for (const c of cards.changes()) {
        if (c.was && c.was !== 'refusée' && c.was === c.is)
          wrong.push(`${what} : image identique rechargée, ${nameOf(c.box)}`);
        // Un bouton d'affichage ne regarde que sa carte. « Toute l'interface » peut être étalée sur plusieurs cartes :
        // elles se suivent, et changent donc ensemble.
        const whole = [c.box, box].every((b) => /^(page|suite)/.test(b?.settings.menu ?? ''));
        if (VIEWS.has(key) && c.box !== box && !whole)
          wrong.push(`${what} : autre carte rechargée, ${nameOf(c.box)}`);
      }
    };
    for (const box of cards.page) {
      const done = new Set();
      // Un bouton peut en faire apparaître d'autres : on relit la carte après chacun.
      for (let next = true; next && done.size < 12;) {
        next = buttonsOf(box).find((b) => !done.has(idOf(b)));
        if (!next) break;
        done.add(idOf(next));
        await cards.press(box, next, fill(next.action.fields));
        pressed += 1;
        await cards.calm();
        check(`${nameOf(box)}, bouton ${idOf(next)}`, box, next.action.key);
      }
    }
    await wait(1500);
    await cards.calm();
    check('actualisation sans bouton');
    assert.ok(pressed > 0);
    assert.deepEqual(wrong, []);
    for (const box of cards.page)
      if (box.key) assert.ok(box.image && box.image !== 'refusée', `vide : ${nameOf(box)}`);
  });

/** Une page comme chez quelqu'un : plusieurs cartes de chaque sorte. */
const PAGE = [
  ['piece', { room: 'salon', view: 'etat', graph: 'thermostat' }],
  ['piece', { room: 'salon', view: 'conso', graph: 'auto' }],
  ['piece', { room: 'chambre', view: 'etat', graph: 'barres' }],
  ['energie', { graph: 'jours' }],
  ['energie', { graph: 'barres' }],
  ['energie', { graph: 'total' }],
  ['maison', { card: 'maison' }],
  ['maison', { card: 'programme' }],
  ['absence', { view: 'personnes_jour' }],
];
/** Images rechargées sans raison depuis le dernier appel, et cartes dont l'image a changé. */
const reloads = () => {
  const all = cards.changes();
  return {
    useless: all
      .filter((c) => c.was && c.was !== 'refusée' && c.was === c.is)
      .map((c) => nameOf(c.box)),
    moved: new Set(all.map((c) => cards.page.indexOf(c.box))),
  };
};
const empty = () =>
  cards.page.filter((b) => b.key && (!b.image || b.image === 'refusée')).map(nameOf);

for (const road of [5, 250])
  test(`boutons répétés sans attendre, réseau de ${road} ms : les autres cartes gardent leur image`, async () => {
    const far = createCards(gladys, { road });
    const near = cards;
    cards = far;
    try {
      await cards.open(PAGE);
      await wait(2600);
      cards.changes();
      const press = (i, key) =>
        cards.press(
          cards.page[i],
          buttonsOf(cards.page[i]).find((b) => b.action.key === key),
        );
      for (const key of ['plus', 'plus', 'moins', 'plus', 'moins', 'plus']) {
        await press(0, key);
        await wait(150);
      }
      await wait(3500);
      await cards.calm();
      let { useless, moved } = reloads();
      assert.deepEqual(useless, []);
      assert.deepEqual(empty(), []);
      // Ni les consommations ni les bilans ne dépendent de la température choisie.
      for (const i of [1, 3, 4, 5, 8]) assert.ok(!moved.has(i), nameOf(cards.page[i]));
      for (const key of ['bilan_avant', 'bilan_jours', 'bilan_avant', 'bilan_jours']) {
        await press(3, key);
        await wait(2.5 * road + 50);
      }
      await wait(3500);
      await cards.calm();
      ({ useless, moved } = reloads());
      assert.deepEqual(useless, []);
      assert.deepEqual(empty(), []);
      assert.deepEqual([...moved], [3]);
    } finally {
      far.close();
      cards = near;
    }
  });

test('mise à jour toute seule, puis changement de page pendant un bouton : rien de vide, rien d’inutile', async () => {
  await cards.open(PAGE);
  await wait(2600);
  cards.changes();
  // Rien de neuf : Gladys n'est pas dérangé.
  cards.asks();
  await app.observer.refresh();
  await wait(1200);
  assert.deepEqual(cards.asks(), []);
  salon = 20;
  await app.observer.refresh();
  await wait(1500);
  await cards.calm();
  assert.deepEqual(reloads().useless, []);
  assert.deepEqual(empty(), []);
  const plus = buttonsOf(cards.page[0]).find((b) => b.action.key === 'plus');
  const pressed = cards.press(cards.page[0], plus);
  // Des cartes que Gladys n'a pas encore en mémoire : elle nous les demande, on peut donc les suivre.
  cards.open([
    ['piece', { room: 'cuisine', view: 'etat', graph: 'thermostat' }],
    ['piece', { room: 'cuisine', view: 'conso', graph: 'auto' }],
    ['energie', { graph: 'jours' }],
  ]);
  await pressed;
  await wait(3500);
  await cards.calm();
  assert.deepEqual(empty(), []);
});

/** Réglages de départ, sans température choisie à la main. */
const reset = async () => {
  await app.observer.setConfig(plain);
  await app.observer.setTemperature('salon', { how: 'normal' });
  await app.observer.refresh();
};

test('une image refusée sans raison connue revient seule, même deux fois de suite', async () => {
  await cards.open([['piece', { room: 'salon', view: 'etat', graph: 'thermostat' }]]);
  await wait(2700);
  await reset();
  const plus = buttonsOf(cards.page[0]).find((b) => b.action.key === 'plus');
  cards.refuse(2);
  await cards.press(cards.page[0], plus);
  await cards.calm();
  assert.equal(cards.page[0].image, 'refusée');
  for (let i = 0; i < 40 && (empty().length || cards.page[0].image === 'refusée'); i += 1) {
    await wait(500);
    await cards.calm();
  }
  assert.deepEqual(empty(), []);
  // Revenue : plus rien n'est redemandé.
  cards.asks();
  await wait(3000);
  assert.deepEqual(cards.asks(), []);
});

test('appuis très rapprochés sur − et + : chacun compte, à partir de la dernière température demandée', async () => {
  await cards.open([['piece', { room: 'salon', view: 'etat', graph: 'thermostat' }]]);
  const [minus, plus] = ['moins', 'plus'].map((k) =>
    buttonsOf(cards.page[0]).find((b) => b.action.key === k),
  );
  await reset();
  const now = () => app.observer.wantedNow('salon');
  const start = now();
  const press = (button) => cards.press(cards.page[0], button);
  await Promise.all([press(minus), press(plus), press(minus)]);
  assert.equal(now(), start - 0.5);
  await Promise.all([press(plus), press(plus)]);
  assert.equal(now(), start + 0.5);
  assert.equal(app.observer.snapshot().live.decision.rooms.salon.hold.t, start + 0.5);
});

test('deux appuis qui se chevauchent, et la fin du second jamais annoncée à l’écran : pas de cadre vide', async () => {
  // Relevé dans une vraie maison, par Gladys Plus : la carte est relue entre les deux fins, puis plus rien.
  const { setTemperature } = app.observer;
  await reset();
  await cards.open([['piece', { room: 'salon', view: 'etat', graph: 'thermostat' }]]);
  await wait(2700);
  const [minus, plus] = ['moins', 'plus'].map((k) =>
    buttonsOf(cards.page[0]).find((b) => b.action.key === k),
  );
  const before = cards.page[0].image;
  for (const slow of [30, 150, 400]) {
    let late = 0;
    app.observer.setTemperature = async (...list) => {
      const said = await setTemperature(...list);
      await wait((late += slow));
      return said;
    };
    try {
      const first = cards.press(cards.page[0], minus);
      const second = cards.press(cards.page[0], plus, undefined, false);
      const third = wait(5).then(() => cards.press(cards.page[0], minus, undefined, false));
      await Promise.all([first, second, third]);
      await cards.calm();
      assert.notEqual(cards.page[0].image, 'refusée', `écart de ${slow} ms`);
    } finally {
      app.observer.setTemperature = setTemperature;
    }
    await wait(4500);
    await cards.calm();
    assert.deepEqual(empty(), []);
    const { content } = cards.page[0];
    const fresh = await gladys.fake.widgetGet('piece', { settings: cards.page[0].settings });
    assert.deepEqual(content, fresh.data.content ?? fresh.data, 'la carte finit à jour');
    await setTemperature('salon', { how: 'normal' });
    await wait(2700);
    await cards.calm();
  }
  assert.ok(before);
});

for (const slow of [300, 900])
  test(`machine lente (${slow} ms par carte) : l’image demandée par un bouton arrive du premier coup`, async () => {
    await reset();
    const far = createCards(gladys, { road: 40 });
    const near = cards;
    cards = far;
    const { get } = WIDGETS.piece;
    // Comparer des cartes, ou en donner une, prend du temps sur un petit ordinateur.
    WIDGETS.piece.get = async (...list) => {
      await wait(slow);
      return get(...list);
    };
    try {
      await cards.open([
        ['piece', { room: 'salon', view: 'etat', graph: 'thermostat' }],
        ['piece', { room: 'salon', view: 'conso', graph: 'auto' }],
      ]);
      await wait(2700);
      cards.denied();
      const denied = [];
      for (const gap of [0, slow / 2, slow, 1000, 1000 + slow]) {
        const button = buttonsOf(cards.page[0]).find((b) => b.action.key === 'plus');
        salon += 0.3; // un relevé arrive un peu avant le bouton : les cartes sont comparées
        await app.observer.refresh();
        await wait(gap);
        await cards.press(cards.page[0], button);
        await cards.calm();
        denied.push(cards.denied().length);
        await wait(900);
      }
      await cards.calm();
      assert.deepEqual(denied, [0, 0, 0, 0, 0]);
    } finally {
      WIDGETS.piece.get = get;
      far.close();
      cards = near;
    }
  });
