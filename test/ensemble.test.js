// L'ensemble : fausse Gladys (HTTP), vrai observateur, vraie interface, vrai relais.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import './aide.js';
import { at, maison } from './aide.js';
import { createApp } from '../src/app.js';
import { createObserver } from '../src/observateur.js';
import { createRelay } from '../relais.js';
import { connection } from '../src/appareil.js';
import { indexDevices } from '../src/lectures.js';
import { WIDGETS, imageOf } from '../src/widgets.js';
import { drawHouse, frameOf } from '../src/vue.js';
import { dayClock, localDay } from '../src/temps.js';

const silent = { info() {}, warn() {}, error() {}, log() {} };
const seen = [];
let state;
let server;
let app;
let relay;
let gladys;
let directory;
let url;
let cookie = '';
let sent = false; // une copie du plan est arrivée dans Gladys

const feature = (selector, category, type, last_value, extra = {}) => ({
  name: type,
  selector,
  category,
  type,
  last_value,
  read_only: false,
  last_value_changed: new Date().toISOString(),
  ...extra,
});
const devices = () => [
  {
    name: 'Capteur salon',
    features: [feature('t-salon', 'temperature-sensor', 'decimal', state.salon)],
  },
  {
    name: 'Capteur cuisine',
    features: [
      feature('t-cuisine', 'temperature-sensor', 'decimal', 12, {
        last_value_changed: new Date(Date.now() - 9.5 * 864e5).toISOString(),
      }),
    ],
  },
  {
    name: 'Capteur chambre',
    features: [feature('t-chambre', 'temperature-sensor', 'decimal', 18)],
  },
  ...['salon', 'cuisine', 'chambre', 'eau'].map((n) => ({
    name: `Contacteur ${n}`,
    features: [
      feature(`c-${n}`, 'switch', 'binary', n === 'salon' ? 1 : 0, {
        last_value_changed: new Date(Date.now() - 36e5).toISOString(),
      }),
      feature(`p-${n}`, 'switch', 'power', n === 'salon' ? 1380 : 0),
    ],
  })),
  { name: 'Compteur', features: [feature('compteur', 'energy-sensor', 'power', 1700)] },
];

before(async () => {
  state = { salon: 17, down: false, revoked: [] };
  server = createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    seen.push(`${req.method} ${req.url.split('?')[0]}`);
    const send = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (state.down) return send(500, {});
    if (req.url === '/api/v1/login') {
      return JSON.parse(body).password === 'bon'
        ? send(200, {
            access_token: 'jeton',
            session_id: 's0',
            firstname: 'Test',
            role: JSON.parse(body).email.startsWith('habitant') ? 'habitant' : 'admin',
          })
        : send(403, {});
    }
    if (req.url === '/api/v1/session/api_key') state.keys = (state.keys ?? 0) + 1;
    if (req.url === '/api/v1/session/api_key')
      return req.headers.authorization === 'Bearer jeton'
        ? send(201, { api_key: 'CLE-SECRETE', session_id: 's1' })
        : send(401, {});
    if (/revoke$/.test(req.url)) {
      state.revoked.push(req.url.split('/')[4]);
      return send(200, {});
    }
    if (req.headers.authorization !== 'CLE-SECRETE') return send(401, {});
    if (req.url === '/api/v1/device') return send(200, devices());
    if (req.url === '/api/v1/system/info') return send(200, { local_ip: '10.0.0.10' });
    if (req.url.startsWith('/api/v1/user'))
      return send(200, [{ selector: 'papa', firstname: 'Papa', current_house_id: 'x' }]);
    return send(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  directory = await mkdtemp(join(tmpdir(), 'tp-'));
  const manifest = JSON.parse(
    await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
  );
  gladys = createFakeGladys({
    // Une imprimante et Gladys s'annoncent sur le réseau.
    scanResults: {
      mdns: [
        { name: 'Imprimante', addresses: ['10.0.0.7'], txt: ['product=x'] },
        {
          name: 'Gladys',
          addresses: ['10.0.0.9', 'fe80::1'],
          txt: ['product=gladys', 'name=gladys'],
        },
      ],
    },
    containers: [{ name: 'interface', ports: [{ container_port: 8080, host_port: 33113 }] }],
    config: Object.fromEntries(
      manifest.config_schema.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]),
    ),
  });
  const { setConfig } = gladys;
  gladys.setConfig = (change) => {
    sent ||= Boolean(change.copie);
    return setConfig.call(gladys, change);
  };
  gladys.startContainer = async (name, { env }) => {
    relay = createRelay({
      target: env.THERMOPILOTE_CIBLE.replace(/gladys-[^:]+/, '127.0.0.1'),
      secret: env.THERMOPILOTE_SECRET,
    });
    await new Promise((r) => relay.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${relay.address().port}`;
  };
  const port = 20000 + Math.floor(Math.random() * 20000);
  app = await createApp({
    gladys,
    base: `http://127.0.0.1:${server.address().port}`,
    selector: 'ext-test',
    directory,
    port,
    log: silent,
    period: 1e9,
    pause: 200,
    pulls: Infinity,
  });
  app.direct = `http://127.0.0.1:${port}`;
  await gladys.connect();
});

after(async () => {
  await app.stop();
  relay.closeAllConnections();
  relay.close();
  server.closeAllConnections();
  server.close();
  await rm(directory, { recursive: true });
});

const api = async (method, path, body, base = url) => {
  const res = await fetch(base + path, {
    method,
    headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body && JSON.stringify(body),
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, body: await res.json().catch(() => null) };
};

const login = (password = 'bon', email = 'a@b.c') => api('POST', '/api/login', { email, password });

test('rien ne s’ouvre sans un compte administrateur de Gladys', async () => {
  assert.equal((await fetch(url)).status, 200);
  for (const [method, path, body] of [
    ['GET', '/api/state'],
    ['PUT', '/api/house', {}],
    ['POST', '/api/link', {}],
    ['POST', '/api/unlink', {}],
    ['POST', '/api/logout-all', {}],
  ]) {
    assert.equal((await api(method, path, body)).status, 401, path);
  }
  assert.equal((await api('GET', '/', undefined, app.direct)).status, 403);
  assert.deepEqual((await api('GET', '/api/hello')).body, { first: true });
  assert.equal((await api('POST', '/api/login', { email: 'a@b.c' })).status, 400);
  const faux = await login('faux');
  assert.equal(faux.status, 401);
  assert.match(faux.body.error, /refusé/);
  // Un habitant ne change pas les réglages d'une intégration dans Gladys : ici non plus.
  const habitant = await login('bon', 'habitant@b.c');
  assert.equal(habitant.status, 403);
  assert.match(habitant.body.error, /pas administrateur/);
  assert.deepEqual(state.revoked, ['s0'], 'la session d’essai est refermée');
  // Gladys en panne : dit, et pas compté comme un essai.
  state.down = true;
  assert.equal((await login()).status, 500);
  state.down = false;
  assert.equal(cookie, '');
  assert.deepEqual((await api('GET', '/api/hello')).body, { first: true }, 'rien n’est relié');
});

test('avant la liaison : l’adresse est trouvée sur le réseau, sinon la page dit quoi taper', async () => {
  const shown = () => gladys.fake.connectionStatus;
  const until = async (pattern) => {
    for (let i = 0; i < 100 && !pattern.test(shown()?.message.fr); i += 1)
      await new Promise((r) => setTimeout(r, 10));
    assert.match(shown().message.fr, pattern);
    assert.equal(shown().connected, false);
  };
  await until(/http:\/\/10\.0\.0\.9:33113$/);
  const { data } = await gladys.fake.widgetGet('maison', { settings: {} });
  assert.match(JSON.stringify(data), /10\.0\.0\.9:33113/);
  // Aucune réponse du réseau : le port est donné quand même.
  app.observer.setNear(null);
  await app.observer.refresh();
  await until(/IP de ta Gladys suivie de :33113/);
  app.observer.setNear('10.0.0.9');
});

test('cartes avant la liaison : elles expliquent quoi faire', async () => {
  for (const key of Object.keys(WIDGETS)) {
    const { success, data } = await gladys.fake.widgetGet(key, { settings: { room: 'Salon' } });
    assert.ok(success);
    assert.deepEqual(validateWidgetContent(data.content ?? data), [], key);
  }
});

test('première connexion : elle relie Gladys, et le mot de passe n’est gardé nulle part', async () => {
  state.revoked.length = state.keys = 0;
  // Deux connexions en même temps : une seule clé est créée.
  const both = await Promise.all([login(), login()]);
  assert.deepEqual(
    both.map((r) => r.status),
    [200, 200],
  );
  assert.equal(state.keys, 1);
  const ok = await api('GET', '/api/state');
  assert.equal(ok.body.linked, true);
  assert.deepEqual((await api('GET', '/api/hello')).body, { first: false });
  assert.deepEqual(state.revoked, ['s0', 's0']);
  assert.ok(!JSON.stringify(ok.body).includes('CLE-SECRETE'));
  const secret = cookie.slice(3);
  for (const file of await readdir(directory)) {
    const text = await readFile(join(directory, file), 'utf8');
    assert.ok(!text.includes('"bon"') && !text.includes('a@b.c') && !text.includes(secret), file);
  }
  assert.ok(!JSON.stringify(gladys.fake.config).includes('a@b.c'));
});

test('relier avec un autre compte : un habitant suffit pour la clé', async () => {
  assert.equal((await api('POST', '/api/unlink', {})).body.linked, false);
  const faux = await api('POST', '/api/link', { email: 'habitant@b.c', password: 'faux' });
  assert.equal(faux.status, 400);
  const { body } = await api('POST', '/api/link', { email: 'habitant@b.c', password: 'bon' });
  assert.equal(body.linked, true);
  assert.equal(body.account.admin, false);
});

test('maison dessinée : décisions, estimation, puissance et défauts', async () => {
  const house = maison({ people: [{ id: 'papa', name: 'Papa', how: 'user', ref: 'papa' }] });
  house.items.forEach((i) => i.k === 'heater' && (i.pm = 'auto'));
  const { body } = await api('PUT', '/api/house', house);
  assert.equal(body.error, null);
  const { live, learned, journal } = body;
  assert.equal(live.temps.salon.t, 17);
  assert.equal(live.temps.cuisine.estimated, true);
  assert.equal(live.temps.cuisine.from, 'Salon');
  assert.equal(learned.power.h1, 1380);
  // Onglet « Apprentissage » : chaque valeur dit si elle est apprise, par défaut ou choisie.
  const lesson = (id) => learned.lessons.find((l) => l.id === id);
  assert.deepEqual([lesson('salon').power, lesson('salon').from.power], [1380, 'learned']);
  assert.deepEqual([lesson('salon').rate, lesson('salon').from.rate], [1, 'default']);
  assert.ok(learned.lessons.every((l) => l.from && (l.drop === null || l.from.drop === 'default')));
  assert.equal(live.people[0].in, true);
  assert.equal(live.decision.power.meter, 1700);
  assert.equal(live.decision.power.other, 320);
  assert.ok(live.faults.some((f) => /Cuisine : capteur muet depuis 9 jours/.test(f.text)));
  assert.equal(live.health.cuisine.lost, 'muet 9 j');
  assert.equal(live.health.cuisine.signal, null);
  assert.equal(live.health.salon.lost, undefined);
  assert.ok(journal.length >= 4);
});

test('plan : une page ancienne est refusée, la même page enregistre à la suite', async () => {
  const { body } = await api('GET', '/api/state');
  const put = (rev, by) => api('PUT', `/api/house?rev=${rev}&by=${by}`, body.house);
  assert.equal((await put(body.rev, 'a')).status, 200);
  assert.equal((await put(body.rev, 'a')).status, 200);
  assert.equal((await put(body.rev, 'b')).status, 409);
  // Une carte du tableau de bord a changé la maison entre-temps.
  await app.observer.setHouse(body.house);
  assert.equal((await put(body.rev, 'a')).status, 409);
});

test('carte « Une pièce » : la pièce se choisit dans une liste sur la carte', async () => {
  const card = async (settings) => {
    const { data } = await gladys.fake.widgetGet('piece', { settings });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), []);
    const c = content.components;
    return {
      title: c.find((x) => x.variant === 'heading')?.text,
      list: c
        .find((x) => x.type === 'button' && x.action.key === 'piece')
        ?.action.fields[0].options.map((o) => o.label.fr),
      text: c.find((x) => x.variant === 'body')?.text.fr,
    };
  };
  // La pièce se choisit dans les réglages de la carte : plus de bouton dessus.
  assert.equal((await card({ card: 'bedroom1' })).title, 'Chambre');
  assert.equal((await card({ card: 'kitchen1' })).title, 'Cuisine');
  assert.equal((await card({ card: 'kitchen1' })).list, undefined);
  assert.equal((await card({ card: 'bedroom1', room: 'CUIS' })).title, 'Cuisine');
  // La liste de Gladys donne l'appareil de la pièce. Elle passe devant le nom, qui accepte une petite faute.
  const piece = (id) => `ext:gladys:thermopilote:piece:${id}`;
  assert.equal((await card({ device: piece('chambre'), room: 'Salon' })).title, 'Chambre');
  assert.equal((await card({ device: piece('wh') })).title, 'Chauffe-eau');
  assert.match((await card({ device: piece('grenier') })).text, /n’existe plus.*Salon, Cuisine/s);
  assert.equal((await card({ room: 'Cuisne' })).title, 'Cuisine');
  assert.equal((await card({ room: 'chauffe eau' })).title, 'Chauffe-eau');
  assert.match((await card({ room: 'Grenier' })).text, /Aucune pièce « Grenier »/);
  assert.match(
    (await card({ card: 'bedroom7' })).text,
    /Aucune pièce « Chambre 7 »\.\n.*Chambre 1 = /,
  );
  // Sans capteur de fenêtre : pas de ligne « Fenêtre ».
  for (const graph of ['auto', 'cadran'])
    for (const place of ['kitchen1', 'bedroom1']) {
      const { data } = await gladys.fake.widgetGet('piece', {
        settings: { card: place, view: 'etat', graph },
      });
      const list = (data.content ?? data).components;
      const rows = list.filter((c) => c.type === 'status').flatMap((c) => c.items);
      assert.equal(JSON.stringify(rows).includes('Pas de capteur'), false);
    }
  // Anciennes cartes. Sans rien choisir, chaque numéro montre déjà une pièce différente.
  assert.equal((await card({ card: '1' })).title, 'Salon');
  assert.equal((await card({ card: '2' })).title, 'Cuisine');
  assert.deepEqual((await card({ card: '9' })).list, [
    'Salon',
    'Cuisine',
    'Chambre',
    'Chauffe-eau',
  ]);
  assert.equal((await card({ card: '9' })).title, undefined);
  assert.equal((await card({ card: '3', room: 'CUIS' })).title, 'Cuisine');
  const pick = (n, room) =>
    gladys.fake.widgetAction('piece', 'piece', { card: n }, { values: { room } });
  assert.equal((await pick('2', 'chambre')).success, true);
  assert.equal((await card({ card: '2' })).title, 'Chambre');
  assert.equal((await card({ card: '1' })).title, 'Salon');
  assert.equal((await pick('2', 'grenier')).success, false);
  assert.equal((await pick('__proto__', 'salon')).success, false);
});

test('cartes avec la maison : contenu accepté par Gladys', async () => {
  const get = async (key) => {
    const { success, data, error } = await gladys.fake.widgetGet(key, {
      settings: { room: 'salon' },
    });
    assert.ok(success, error);
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), [], key);
    return content.components;
  };
  const modes = (list) => list.filter((c) => c.action).length;
  for (const key of Object.keys(WIDGETS)) await get(key);
  assert.equal(modes(await get('maison')), 0);
  assert.equal((await gladys.fake.widgetAction('maison', 'eco', {}, {})).success, false);

  const ete = (value) => gladys.fake.widgetAction('reglages', 'ete', { on: value }, {});
  assert.equal((await ete(true)).success, true);
  assert.equal(app.observer.config.summer, true);
  assert.match(
    (await get('maison')).find((c) => c.type === 'text').text.fr,
    /^Été : tous les chauffages devraient être coupés/,
  );
  for (const key of Object.keys(WIDGETS)) await get(key);
  assert.equal(
    app.observer.snapshot().live.decision.heaters.some((h) => h.on),
    false,
  );
  assert.equal((await ete(false)).success, true);
  assert.equal(app.observer.snapshot().live.decision.mode === 'Arrêt', false);

  assert.equal(
    (await gladys.fake.widgetAction('reglages', 'gestion', { auto: false }, {})).success,
    true,
  );
  assert.equal(modes(await get('maison')), 4);
  assert.equal((await gladys.fake.widgetAction('maison', 'eco', {}, {})).success, true);
  assert.equal(app.observer.snapshot().live.decision.mode, 'Éco');
  await gladys.fake.widgetAction('reglages', 'gestion', { auto: true }, {});

  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const values = { d1: day(1), h1: '10:00', d2: day(4), h2: '15:00' };
  assert.equal(
    (
      await gladys.fake.widgetAction(
        'absence',
        'absence',
        {},
        { values: { ...values, d2: day(0) } },
      )
    ).success,
    false,
  );
  assert.equal(
    (await gladys.fake.widgetAction('absence', 'absence', {}, { values })).success,
    true,
  );
  assert.equal(modes(await get('absence')), 3);
  assert.equal(
    (await gladys.fake.widgetAction('energie', 'eau', {}, { values: { wh_mode: 'pirate' } }))
      .success,
    false,
  );
  assert.equal((await gladys.fake.widgetAction('energie', 'eau_force', {}, {})).success, true);
  assert.equal(app.observer.config.wh_mode, 'force');
});

test('été coché puis décoché tout de suite : chaque carte est redemandée après le dernier changement', async () => {
  // Comme Gladys : une demande trop proche de la précédente est perdue, l'ancien contenu reste.
  const cards = Object.keys(WIDGETS);
  const shown = {};
  const taken = {};
  const send = gladys.requestWidgetRefresh.bind(gladys);
  const jobs = [];
  gladys.requestWidgetRefresh = (key) => {
    send(key);
    if (Date.now() - (taken[key] ?? 0) < 190) return;
    taken[key] = Date.now();
    jobs.push(
      gladys.fake.widgetGet(key, { settings: {} }).then(({ data }) => {
        shown[key] = JSON.stringify(data.content ?? data);
      }),
    );
  };
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 3200)); // une image peut être en route : la demande attend
    await Promise.all(jobs);
  };
  const summer = /Arrêt pour l’été|Été : tous|c’est l’été|Fin de l’été/;
  try {
    for (const [first, then] of [
      [true, false],
      [false, true],
    ]) {
      await app.observer.saveConfig({ summer: first });
      await app.observer.saveConfig({ summer: then });
      await settle();
      assert.deepEqual(Object.keys(shown).sort(), [...cards].sort());
      for (const key of ['maison', 'reglages']) assert.equal(summer.test(shown[key]), then, key);
      if (!then) for (const key of cards) assert.doesNotMatch(shown[key], summer, key);
    }
  } finally {
    gladys.requestWidgetRefresh = send;
    await app.observer.saveConfig({ summer: false });
  }
});

test('changer d’onglet sur une carte ne fait pas redessiner les autres, un réglage si', async () => {
  const send = gladys.requestWidgetRefresh;
  const asked = new Set();
  gladys.requestWidgetRefresh = (key) => asked.add(key);
  try {
    // Les essais d'avant lisent des cartes sans demander leur image : Thermopilote les redonne quelques fois.
    do {
      asked.clear();
      await new Promise((r) => setTimeout(r, 3200));
    } while (asked.size);
    const press = (key, values) =>
      gladys.fake.widgetAction('reglages', key, {}, { values }).then((r) => r.success);
    assert.equal(await press('onglet', { tab: 'energie' }), true);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual([...asked], []);
    const house = structuredClone(app.observer.house);
    await gladys.fake.widgetAction('absence', 'hors_gel', {}, { values: { how: 'frost' } });
    await new Promise((r) => setTimeout(r, 2500)); // Gladys vient peut-être d'oublier ces cartes : la demande attend
    assert.ok(asked.has('maison') && asked.has('reglages'));
    await app.observer.setHouse(house);
  } finally {
    gladys.requestWidgetRefresh = send;
  }
});

test('un bouton puis un changement de page : aucune image ne reste vide', async () => {
  // Comme Gladys : une image n'est servie que si une carte en mémoire l'annonce, et l'écran ne redemande pas une image
  // refusée tant que sa clé est la même.
  const send = gladys.requestWidgetRefresh;
  const cached = new Map();
  let screen = [];
  let turn = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const load = async (box) => {
    const own = (box.asked = (box.asked ?? 0) + 1);
    await wait(150); // la route entre l'écran et Gladys
    const before = turn;
    const { data } = await gladys.fake.widgetGet('piece', { settings: box.settings });
    const key = (data.content ?? data).components.find((c) => c.type === 'image').key;
    if (before === turn) cached.set(box, key);
    if (own !== box.asked || key === box.key) return;
    Object.assign(box, { key, image: null });
    await wait(150);
    const declared = [...cached.values()].includes(key);
    if (box.key === key) box.image = declared ? 'bonne' : 'refusée';
  };
  const forget = () => {
    turn += 1;
    cached.clear();
    for (const box of screen) load(box);
  };
  gladys.requestWidgetRefresh = (key) => key === 'piece' && forget();
  const open = (...list) => {
    screen = list.map((settings) => ({ settings }));
    return Promise.all(screen.map(load));
  };
  try {
    for (const [pause, action] of [0, 200].flatMap((ms) => [
      [ms, 'plus'],
      [ms, 'normal'],
    ])) {
      await open({ card: '1', room: 'salon', view: 'etat' });
      // La page change pendant que Gladys traite encore le bouton : elle oublie les cartes un peu après.
      open({ card: '1', room: 'chambre', view: 'etat' }, { card: '1', room: 'chambre' });
      await wait(pause);
      await gladys.fake.widgetAction('piece', action, { room: 'salon' });
      forget();
      await wait(1500);
      assert.deepEqual(
        screen.map((b) => b.image),
        ['bonne', 'bonne'],
        `${action}, ${pause} ms`,
      );
    }
  } finally {
    gladys.requestWidgetRefresh = send;
  }
});

test('panne de Gladys : la dernière photo reste, avec une erreur visible', async () => {
  state.down = true;
  await app.observer.refresh();
  const { body } = await api('GET', '/api/state');
  assert.match(body.error, /500/);
  assert.equal(body.live.temps.salon.t, 17);
  state.down = false;
  await app.observer.refresh();
  assert.equal((await api('GET', '/api/state')).body.error, null);
});

test('appareil Thermopilote : mesures et badge', async () => {
  const [device, ...rooms] = gladys.fake.discoveredDevices;
  assert.equal(device.name, 'Thermopilote');
  // Un appareil sans mesure par pièce, pour la liste des cartes.
  assert.ok(rooms.some((d) => /:piece:salon$/.test(d.external_id) && d.name === 'Salon'));
  assert.ok(rooms.every((d) => d.features.length === 0));
  assert.equal(gladys.fake.transports.length, 0);
  await gladys.fake.deviceCreated(device);
  const badge = () => gladys.fake.transports.at(-1);
  assert.equal(badge().transport, 'local');
  assert.equal(badge().degraded, true);
  assert.match(badge().message.fr, /capteur muet/);
  assert.equal(gladys.fake.states.length, 2);
  const sent = gladys.fake.transports.length;
  await app.observer.refresh();
  assert.equal(gladys.fake.transports.length, sent);
});

test('badge : local, injoignable et clé refusée', () => {
  const live = { at: 1000, faults: [] };
  assert.deepEqual(connection({ linked: true, live, now: 2000 }), { transport: 'local' });
  assert.equal(connection({ linked: false, live: null, now: 0 }).transport, 'unreachable');
  const refused = connection({ linked: true, live, now: 1e6, error: 'Clé refusée' });
  assert.equal(refused.transport, 'unreachable');
  assert.equal(refused.message.fr, 'Clé refusée');
});

test('listes : la valeur actuelle aide à reconnaître un appareil', () => {
  const { choices } = indexDevices(devices());
  const now = (list, value) => choices[list].find((c) => c.value === value).now;
  assert.equal(now('heater', 'c-salon'), 'allumé');
  assert.equal(now('meter', 'p-salon'), '1380 W');
  assert.equal(now('sensor', 't-salon'), '17 °C');
  assert.equal(now('sensor', 't-cuisine'), '12 °C, sans nouvelle valeur depuis 9 j');
});

test('notre appareil n’est pas proposé comme compteur', () => {
  const own = {
    name: 'Thermopilote',
    external_id: 'ext:x:thermopilote',
    features: [feature('own', 'energy-sensor', 'power', 1)],
  };
  assert.equal(indexDevices([own]).choices.meter.length, 0);
});

test('carte « Maison » : l’image est acceptée par Gladys, et une clé inconnue est refusée', async () => {
  const { data } = await gladys.fake.widgetGet('maison', {});
  const { key } = (data.content ?? data).components.find((c) => c.type === 'image');
  const answer = await gladys.fake.widgetGetImage(key);
  assert.ok(answer.success, answer.error);
  assert.deepEqual(validateWidgetImage(answer.data.image), []);
  assert.equal((await gladys.fake.widgetGetImage('maison-inconnue')).success, false);
});

test('vue de biais : noms protégés, maison vide ou sans lecture', async () => {
  const house = maison();
  house.rooms[0].name = '<script>';
  const svg = drawHouse({ house, live: null }, { turns: 3 });
  assert.ok(!svg.includes('<script>') && !/NaN|undefined|Infinity/.test(svg));
  assert.match(drawHouse({ house: { ...house, rooms: [] }, live: null }), /Dessine d’abord/);
  const { body } = await api('GET', '/api/view?turns=1&level=0');
  assert.match(body.svg, /data-room="salon"/);
});

test('température changée depuis la carte et depuis l’interface', async () => {
  const act = (key, values) =>
    gladys.fake.widgetAction('piece', key, { room: 'salon' }, { values });
  const room = () => app.observer.snapshot().live.decision.rooms.salon;
  await api('PUT', '/api/house', { ...app.observer.house, abs: { on: false } });
  const { usual } = room();
  assert.equal((await act('temperature', { t: '21', how: '2' })).success, true);
  assert.equal(room().hold.t, 21);
  const { data } = await gladys.fake.widgetGet('piece', {
    settings: { card: '1', room: 'salon', view: 'etat', graph: 'courbe' },
  });
  const content = data.content ?? data;
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(JSON.stringify(content), /Température choisie jusqu/);
  // La carte « Consommation » ne parle que de consommation.
  const plain = (await gladys.fake.widgetGet('piece', { settings: { card: '1', room: 'salon' } }))
    .data;
  // Ce que le cadran écrit déjà n'est pas répété.
  assert.match(JSON.stringify(plain), /En ce moment.*Hier.*7 jours.*30 jours/);
  const rows = (card) => (card.content ?? card).components.find((c) => c.type === 'status').items;
  assert.ok(!rows(plain).some((r) => (r.label.fr ?? r.label) === 'Aujourd’hui'));
  // Jour d'avant, puis 7 et 30 jours : mêmes lignes, mêmes boutons, autre image.
  const buttons = (card) => (card.content ?? card).components.filter((c) => c.type === 'button');
  const show = async (key) => {
    const { data: card } = await gladys.fake.widgetGet('piece', { settings: { room: 'salon' } });
    const { action } = buttons(card).find((b) => b.action.key === key);
    const done = await gladys.fake.widgetAction('piece', key, action.params, {
      settings: { room: 'salon' },
    });
    assert.equal(done.success, true);
    const { data: after } = await gladys.fake.widgetGet('piece', { settings: { room: 'salon' } });
    assert.deepEqual(validateWidgetContent(after.content ?? after), []);
    assert.equal(rows(after).length, rows(plain).length);
    return (after.content ?? after).components.find((c) => c.type === 'image').key;
  };
  const keys = [];
  for (const key of ['conso_7', 'conso_30', 'conso_suite']) keys.push(await show(key));
  assert.match(keys[0], /^conso-salon-7/);
  assert.match(keys[1], /^conso-salon-30/);
  assert.match(keys[2], /^cadran-salon/);
  assert.ok(!/°C|Consigne|Mesurée|"temperature"/.test(JSON.stringify(plain)));
  assert.equal((await act('normal')).success, true);
  assert.equal(room().hold, null);

  const post = (body) => api('POST', '/api/temperature', { room: 'salon', ...body });
  assert.equal((await post({ t: 50, how: 'hours', hours: 1 })).status, 400);
  assert.equal((await post({ t: 20, how: 'change' })).body.live.decision.rooms.salon.hold.t, 20);
  const { body } = await post({ t: 18.5, how: 'always' });
  assert.equal(body.live.decision.rooms.salon.hold, null);
  assert.equal(body.live.decision.rooms.salon.usual, 18.5);
  await post({ t: usual, how: 'always' });
});

test('carte thermostat : − et +, changement de mode, retour au réglage normal', async () => {
  const act = async (key, values = null) => {
    const done = await gladys.fake.widgetAction('piece', key, { room: 'salon' }, { values });
    assert.equal(done.success, true, done.error);
  };
  const room = () => app.observer.snapshot().live.decision.rooms.salon;
  const heater = () =>
    app.observer.snapshot().live.decision.heaters.find((h) => h.rooms.includes('salon'));
  const card = async () => {
    const settings = { card: '1', room: 'salon', view: 'etat' };
    const { data } = await gladys.fake.widgetGet('piece', { settings });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), []);
    assert.ok(content.components.length <= 8);
    return content.components;
  };
  // L'essai d'avant finit par un bouton : relue dans le même dixième de seconde, la carte change exprès de clé
  // une fois (src/relecture.js). Ici, on regarde une carte au repos.
  await new Promise((resolve) => setTimeout(resolve, 150));
  const before = await card();
  const image = (c) => c.find((x) => x.type === 'image');
  assert.match(image(before).key, /^thermostat-salon/);
  assert.equal(image(await card()).key, image(before).key); // rien n'a changé : pas de clignotement
  const { usual, mode } = room();
  await act('plus');
  assert.equal(room().hold.t, usual + 0.5);
  assert.notEqual(image(await card()).key, image(before).key);
  await act('moins');
  await act('moins');
  assert.equal(room().hold.t, usual - 0.5);

  await act('mode', { mode: 'Arrêt', how: '2' });
  assert.equal(room().hold.mode, 'Arrêt');
  assert.equal(heater().target, null);
  assert.equal(heater().on, false);
  assert.match(JSON.stringify(await card()), /Mode Arrêt choisi jusqu/);
  await act('normal');
  assert.equal(room().hold, null);

  // « Définitif » se règle dans la page web. La carte ne le propose pas, le refuse, et n'y touche pas.
  const fix = () => app.observer.house.rooms.find((r) => r.id === 'salon').fix;
  await app.observer.setMode('salon', { mode: 'Éco', how: 'always' });
  assert.equal(fix(), 'Éco');
  assert.doesNotMatch(JSON.stringify(await card()), /Définitif|always/);
  await act('mode', { mode: 'Confort', how: '1' });
  assert.equal(room().hold.mode, 'Confort');
  await act('mode', { mode: 'auto', how: 'change' });
  // Une température tapée, avec le même bouton. Température et mode ensemble : refusé, rien ne change.
  const form = (await card()).find((c) => c.action?.key === 'mode').action;
  assert.equal(form.fields[0].type, 'number');
  const send = (values) => gladys.fake.widgetAction('piece', 'mode', form.params, { values });
  assert.equal((await send({ t: 21.5, mode: 'same', how: 'change' })).success, true);
  assert.equal(room().hold.t, 21.5);
  assert.match((await send({ t: 20, mode: 'Nuit', how: 'change' })).error, /pas les deux/);
  assert.equal((await send({ t: 40, mode: 'same', how: 'change' })).success, false);
  assert.equal(room().hold.t, 21.5);
  await act('mode', { mode: 'auto', how: 'change' });
  assert.equal(room().hold, null);
  assert.equal(room().mode, 'Éco');
  assert.equal(fix(), 'Éco');
  await app.observer.setMode('salon', { mode: 'auto', how: 'always' });
  assert.equal(room().mode, mode);
  const never = await gladys.fake.widgetAction(
    'piece',
    'mode',
    { room: 'salon' },
    { values: { mode: 'Éco', how: 'always' } },
  );
  assert.equal(never.success, false);
  assert.match((await api('GET', '/api/graph?of=salon&kind=thermostat')).body.svg, /Thermostat/);
});

test('arrêt forcé et second chauffe-eau, depuis les cartes et l’interface', async () => {
  const act = async (key, params, values = null) => {
    const done = await gladys.fake.widgetAction('piece', key, params, { values });
    assert.equal(done.success, true, done.error);
  };
  const card = async (settings, model = 'piece') => {
    const { data } = await gladys.fake.widgetGet(model, { settings });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), []);
    assert.ok(content.components.length <= 8);
    return JSON.stringify(content);
  };
  const before = app.observer.house;
  const { wh_mode } = app.observer.config;
  const dev = before.items.find((i) => i.id === 'h1').dev;
  await act('mode', { room: 'salon' }, { mode: 'stop', how: 'change' });
  assert.ok(app.observer.house.stops[dev]);
  const settings = { card: '1', room: 'salon' };
  for (const over of [{ view: 'etat' }, { view: 'etat', graph: 'cadran' }, {}]) {
    const text = await card({ ...settings, ...over });
    assert.match(text, /Arrêt forcé : coupe le disjoncteur/);
    assert.match(text, /"marche"/);
    assert.ok(!/"plus"|"temperature"/.test(text));
  }
  assert.match(await card({}, 'maison'), /Arrêt forcé : Salon/);
  assert.match(await card({}, 'energie'), /Arrêt forcé : Salon/);
  await act('marche', { id: 'salon' });
  assert.deepEqual(app.observer.house.stops, {});

  assert.match(await card({ card: 'wh2' }), /n’existe pas/);
  const tanks = [{ id: 'wh2', name: 'Cumulus', dev: 'c-cuisine' }];
  await api('PUT', '/api/house', { ...before, wh: { dev: 'c-salon' }, tanks });
  for (const over of [{}, { view: 'etat' }, { graph: 'barres' }])
    assert.match(await card({ card: 'wh2', ...over }), /Cumulus/);
  assert.match(await card({}, 'energie'), /Cumulus/);
  // En manuel, la valeur automatique du moment sert de départ.
  await act('eau_plus', { tank: 'wh2' }, { wh_time: 'auto', wh_power_mode: 'man' });
  const power = app.observer.house.tanks[0].wh_power;
  assert.equal(
    power,
    app.observer.snapshot().live.decision.waters.find((w) => w.id === 'wh2').power,
  );
  await act('eau_plus', { tank: 'wh2' }, { wh_power_mode: 'man', wh_power: 1900 });
  assert.equal(app.observer.house.tanks[0].wh_power, 1900);
  await act('eau', { tank: 'wh2' }, { wh_mode: 'hc' });
  assert.equal(app.observer.house.tanks[0].wh_mode, 'hc');
  assert.equal(app.observer.config.wh_mode, wh_mode); // le premier ne change pas
  await act('eau', { tank: 'wh2' }, { wh_mode: 'stop' });
  assert.deepEqual(Object.keys(app.observer.house.stops), ['c-cuisine']);
  for (const view of ['conso', 'etat'])
    assert.match(await card({ card: 'wh2', view }), /Arrêt forcé.*"marche"/);
  const { body } = await api('POST', '/api/stop', { id: 'wh2', on: false });
  assert.deepEqual(body.house.stops, {});
  assert.equal((await api('POST', '/api/stop', { id: 'rien', on: true })).status, 400);
  await api('PUT', '/api/house', before);
  assert.deepEqual(app.observer.house, before);
});

test('carte du chauffe-eau et graphiques au choix', async () => {
  await api('PUT', '/api/house', { ...app.observer.house, wh: { dev: 'c-cuisine' } });
  const pick = await gladys.fake.widgetAction(
    'piece',
    'piece',
    { card: '3' },
    { values: { room: 'wh' } },
  );
  assert.equal(pick.success, true, pick.error);
  for (const card of ['wh', '3', '1'])
    for (const graph of ['auto', 'courbe', 'cadran', 'anneau', 'anneaux', 'barres']) {
      const { data } = await gladys.fake.widgetGet('piece', { settings: { card, graph } });
      const content = data.content ?? data;
      assert.deepEqual(validateWidgetContent(content), [], `${card} ${graph}`);
      const image = content.components.find((c) => c.type === 'image');
      if (graph === 'cadran')
        assert.deepEqual(
          validateWidgetImage((await gladys.fake.widgetGetImage(image.key)).data.image),
          [],
        );
    }
  const seen = new Set();
  for (const [card, graph] of ['wh', '1'].flatMap((c) =>
    ['auto', 'courbe', 'cadran', 'anneau', 'anneaux', 'barres'].map((g) => [c, g]),
  )) {
    const settings = { card, view: 'etat', graph };
    const { data } = await gladys.fake.widgetGet('piece', { settings });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), [], `état ${card}`);
    assert.ok(content.components.length <= 8);
    assert.match(JSON.stringify(content), /Allumé|Éteint|Inconnu|Chauffe/);
    const image = content.components.find((c) => c.type === 'image');
    seen.add(image.key);
    const png = (await gladys.fake.widgetGetImage(image.key)).data.image;
    assert.deepEqual(validateWidgetImage(png), []);
  }
  assert.equal(seen.size, 12); // chaque choix change vraiment le dessin
  assert.match((await api('GET', '/api/graph?of=wh&kind=etat')).body.svg, /Heures creuses/);
  // Un imprévu signalé, écrit sur la carte, puis annulé avec le même bouton.
  const unusual = (key, values = {}) =>
    gladys.fake.widgetAction('piece', key, { tank: 'wh' }, { values });
  const face = async () =>
    JSON.stringify((await gladys.fake.widgetGet('piece', { settings: { card: 'wh' } })).data);
  await unusual('eau_auto');
  assert.match(await face(), /Signaler un imprévu/);
  assert.equal((await unusual('eau_imprevu', { kind: 'pirate' })).success, false);
  assert.equal((await unusual('eau_imprevu', { kind: 'empty' })).success, true);
  assert.match(await face(), /Plus d’eau chaude : chauffe.*Annuler l’imprévu/);
  assert.equal((await unusual('eau_fini')).success, true);
  assert.match(await face(), /Signaler un imprévu/);
  assert.equal((await gladys.fake.widgetAction('piece', 'eau_force', {}, {})).success, true);
  assert.equal(app.observer.config.wh_mode, 'force');
  await api('PUT', '/api/config', { wh_mode: 'smart', look: 'neon' });
  assert.match((await api('GET', '/api/graph?of=wh&kind=barres')).body.svg, /#0a0716/);
  assert.equal((await api('GET', '/api/graph?of=wh&kind=tarte')).status, 404);
});

test('compteur en retard : puissance disponible estimée ; libellés des cases jamais coupés', async () => {
  const { WIDGETS } = await import('../src/widgets.js');
  const s = structuredClone(app.observer.snapshot());
  Object.assign(s.live.decision.power, { late: true, over: false, left: 0, guess: 2600 });
  const late = await WIDGETS.energie.get({ snapshot: () => s }, { settings: {} });
  const tile = late.components.find((c) => c.label?.fr === 'Dispo estimé');
  assert.match(tile.value, /^≈ 2.600$/);
  // Une seule consommation, celle du compteur.
  const now = late.components.filter((c) => c.type === 'value').map((c) => c.label.fr);
  assert.deepEqual(now, ['En ce moment', 'Dispo estimé']);
  assert.equal(late.components[0].value, Math.round(s.live.decision.power.meter));
  assert.match(JSON.stringify(late), /Compteur en retard : j’attends/);
  for (const [model, settings] of [
    ['energie', {}],
    ['piece', { card: 'wh', view: 'etat' }],
    ['piece', { card: 'wh' }],
    ['piece', { card: '1' }],
    ['piece', { card: '1', view: 'etat', graph: 'cadran' }],
  ]) {
    const { data } = await gladys.fake.widgetGet(model, { settings });
    for (const c of (data.content ?? data).components)
      if (c.type === 'value') assert.ok(c.label.fr.length <= 15, c.label.fr);
  }
});

test('chauffe-eau : chaque choix de graphique donne un dessin différent', async () => {
  for (const settings of [
    { card: 'wh', view: 'etat' },
    { card: 'wh', view: 'conso' },
  ]) {
    const images = new Set();
    const kinds = ['thermostat', 'courbe', 'cadran', 'anneau', 'anneaux', 'barres'];
    for (const graph of kinds) {
      const { data } = await gladys.fake.widgetGet('piece', { settings: { ...settings, graph } });
      const content = data.content ?? data;
      assert.deepEqual(validateWidgetContent(content), [], graph);
      const drawing = content.components.find((c) => c.type === 'image');
      images.add(
        drawing
          ? (await gladys.fake.widgetGetImage(drawing.key)).data.image
          : content.components.find((c) => c.type === 'chart')?.chart_type,
      );
    }
    assert.equal(images.size, kinds.length, settings.view);
  }
});

test('chauffe-eau : la date de la prochaine chauffe est dans l’image, pas dans la phrase', async () => {
  const s = app.observer.snapshot();
  const card = async (nextAt, view, later = 0, over = {}) => {
    const why = `Absence prévue : prochaine chauffe ${dayClock(nextAt)}`;
    const water = {
      ...s.live.decision.waters[0],
      on: false,
      forced: false,
      real: false,
      usual: false,
      next: nextAt,
      why,
      ...over,
    };
    const live = { ...s.live, at: s.now + later };
    live.decision = { ...s.live.decision, waters: [water] };
    const fake = { snapshot: () => ({ ...s, now: s.now + later, live }) };
    const { components } = await WIDGETS.piece.get(fake, {
      settings: { card: 'wh', view, graph: 'thermostat' },
    });
    return {
      key: components.find((c) => c.type === 'image').key,
      text: components.filter((c) => c.type === 'text').at(-1).text,
    };
  };
  // Demain et après-demain : une date fixe finirait par être passée.
  const [first, second] = [
    [1, 2, 55],
    [2, 4, 0],
  ].map(([days, hour, minute]) => {
    const date = new Date(s.now);
    date.setDate(date.getDate() + days);
    return date.setHours(hour, minute, 0, 0);
  });
  for (const view of ['etat', 'conso']) {
    const before = await card(first, view, 1000);
    const after = await card(second, view, 2000);
    // La date n'est que dans l'image, refaite aussitôt : la phrase ne peut pas la contredire.
    assert.notEqual(after.key, before.key, view);
    assert.match(after.text, /Absence prévue\./);
    assert.doesNotMatch(after.text, /04h00|Prochaines? /);
    // Rien d'inhabituel : aucune phrase, l'état et l'heure sont déjà écrits.
    const usual = await card(second, view, 3000, { usual: true });
    assert.doesNotMatch(usual.text, /Absence|éteint|chauffe à/);
  }
});

test('absence en cours : changer le retour garde le vrai départ', async () => {
  const s = app.observer.snapshot();
  const local = (hours) => {
    const date = new Date(Date.now() + hours * 36e5);
    return [localDay(date), `${String(date.getHours()).padStart(2, '0')}:07`];
  };
  const [[d1, h1], [d2, h2], [far, late]] = [local(-30), local(10), local(40)];
  const abs = { on: true, d1, h1, d2, h2, how: 'auto' };
  const house = { ...s.house, abs };
  const form = async (over) => {
    const snapshot = () => ({
      ...s,
      now: Date.now(),
      house: { ...house, abs: { ...abs, ...over } },
    });
    const content = await WIDGETS.absence.get({ snapshot }, {});
    content.components.forEach((c) => assert.doesNotMatch(JSON.stringify(c), /undefined/));
    assert.deepEqual(validateWidgetContent(content), []);
    // Pas encore parti : l'eau chauffe aussi d'ici là, la ligne ne parle donc que du retour.
    assert.doesNotMatch(JSON.stringify(content), /Prochaine chauffe de l’eau.*Changer les dates/);
    return content.components.find((c) => c.type === 'button');
  };
  const fields = (await form()).action.fields;
  assert.deepEqual(
    fields.map((f) => [f.key, f.default]),
    [
      ['d2', d2],
      ['h2', h2], // 07 minutes : hors de la liste des demi-heures, gardé quand même
    ],
  );
  const ahead = (await form({ d1: d2, h1: h2, d2: far, h2: late })).action.fields;
  assert.deepEqual(
    ahead.map((f) => f.default),
    [d2, h2, far, late],
  );

  const observer = { house, setHouse: async (next) => (observer.house = next) };
  const act = (values) => WIDGETS.absence.action(observer, 'absence', {}, values);
  await act({ d2: far, h2: late });
  assert.deepEqual(observer.house.abs, { ...abs, d2: far, h2: late });
  // Nouvelle absence avec un départ déjà passé : elle commence à la minute de la validation.
  observer.house = { ...house, abs: { ...abs, on: false } };
  await act({ d1, h1, d2: far, h2: late });
  const { abs: fresh } = observer.house;
  assert.ok(Math.abs(at(`${fresh.d1}T${fresh.h1}`) - Date.now()) < 2 * 60e3);
  observer.house = { ...house, abs: { ...abs, d2: far, h2: late } };
  const [past, hour] = local(-2);
  await assert.rejects(act({ d2: past, h2: hour }), /déjà passée/);
  assert.deepEqual(observer.house.abs, { ...abs, d2: far, h2: late });
});

test('carte Maison : quatre façons de nommer les pièces', async () => {
  const texts = {};
  for (const names of [undefined, 'cotes', 'numeros', 'chiffres', 'bulles', 'autre']) {
    const { data } = await gladys.fake.widgetGet('maison', { settings: { names } });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), [], names);
    // Chaque carte a sa clé : on compare les images elles-mêmes.
    const image = await imageOf(content.components.find((c) => c.type === 'image').key);
    texts[names] = { image, rows: content.components.find((c) => c.type === 'status').items };
    assert.doesNotMatch(JSON.stringify(texts[names].rows), /→/);
  }
  assert.equal(texts.undefined.image, texts.cotes.image);
  assert.equal(texts.autre.image, texts.cotes.image);
  assert.equal(new Set(Object.values(texts).map((t) => t.image)).size, 4);
  assert.match(texts.numeros.rows[0].label.fr ?? texts.numeros.rows[0].label, /^1 · /);
  assert.ok(texts.chiffres.rows.every((r) => r.label));

  // Pièce sans chauffage : une bulle sans flamme, pas de ligne, sauf avec des numéros.
  const s = app.observer.snapshot();
  const plan = {
    ...s.house,
    rooms: [...s.house.rooms, { ...s.house.rooms[0], id: 'wc', name: 'Toilettes', x: 30, w: 2 }],
  };
  const shown = async (names, over = {}) => {
    const fake = { snapshot: () => ({ ...s, house: plan, live: { ...s.live, ...over } }) };
    const { components } = await WIDGETS.maison.get(fake, { settings: { names } });
    return JSON.stringify(components.filter((c) => c.type !== 'image'));
  };
  assert.doesNotMatch(await shown('cotes'), /Toilettes/);
  assert.match(await shown('numeros'), /Toilettes/);
  const [first] = s.live.decision.heaters;
  const heaters = [{ ...first, real: true, realPower: 1000 }, ...s.live.decision.heaters.slice(1)];
  const over = { decision: { ...s.live.decision, heaters }, windows: {} };
  const svg = drawHouse({ ...s, house: plan, live: { ...s.live, ...over } }, { names: 'cotes' });
  assert.match(svg, />Toilettes</);
  assert.equal(svg.match(/data-flame="on"/g).length, heaters.filter((h) => h.real).length);
  assert.equal(svg.match(/data-flame/g).length, s.house.rooms.length);
  // L'interface montre la même image que la carte ; sur un téléphone, les bulles sont en rangs.
  const web = await api('GET', '/api/view?turns=0&level=');
  const card = drawHouse(app.observer.snapshot(), { names: 'cotes' });
  assert.equal(web.body.svg, card);
  for (const count of [1, 3, 7, 14]) {
    const many = Array.from({ length: count }, (_, i) => ({
      ...s.house.rooms[0],
      id: `p${i}`,
      name: `Pièce ${i}`,
      x: 2 + (i % 4) * 3,
      y: 2 + Math.floor(i / 4) * 3,
      w: 3,
      h: 3,
    }));
    const frame = frameOf(count, true);
    const narrow = drawHouse({ ...s, house: { ...plan, rooms: many, items: [] } }, frame);
    const boxes = [
      ...narrow.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx/g),
    ];
    const all = boxes.map((m) => m.slice(1).map(Number));
    assert.equal(all.length, count);
    for (const [x, y, w, h] of all) {
      assert.ok(x >= 0 && y >= 0 && x + w <= frame.width && y + h <= frame.height);
      const over = all.filter(([a, b, c, d]) => a < x + w && x < a + c && b < y + h && y < b + d);
      assert.equal(over.length, 1, 'deux bulles ne se touchent pas');
    }
  }
  // Capteur en panne : l'état du chauffage reste écrit, la panne est en dessous.
  const sensor = s.house.items.find((i) => i.k === 'sensor');
  const broken = await shown('cotes', {
    ...over,
    faults: [{ key: `capteur:${sensor.id}`, text: 'x' }],
  });
  assert.match(broken, /"chauffe(,| jusqu’à)/);
  assert.match(broken, / : capteur en panne/);
});

test('l’interface s’ouvre par sa vraie adresse, même depuis Gladys Plus', async () => {
  assert.match(
    gladys.fake.connectionStatus.message.fr,
    /\nInterface, sur le réseau de la maison : http:\/\/10\.0\.0\.10:33113$/,
  );
  const { data } = await gladys.fake.widgetGet('maison', { settings: {} });
  const content = data.content ?? data;
  assert.deepEqual(validateWidgetContent(content), []);
  const { url: link } = content.components.find((c) => c.link).link;
  assert.match(link, /^https:.*ouvrir\.html#10\.0\.0\.10:33113$/);
});

test('carte Énergie : liste ou graphique de toute la maison, et alerte d’essai', async () => {
  for (const graph of [
    undefined,
    'liste',
    'total',
    'direct',
    'cadran',
    'anneau',
    'anneaux',
    'barres',
    'courbe',
    'jours',
    'mois',
    'dernier',
  ]) {
    const { data } = await gladys.fake.widgetGet('energie', { settings: { graph } });
    const content = data.content ?? data;
    assert.deepEqual(validateWidgetContent(content), [], graph);
    assert.ok(content.components.length <= 8, graph);
    const wanted = ['total', 'direct', 'cadran', 'anneau', 'anneaux', 'barres'].includes(graph);
    assert.equal(
      content.components.some((c) => c.type === 'image'),
      wanted,
      graph,
    );
    if (graph === undefined || graph === 'liste')
      assert.ok(content.components.some((c) => c.type === 'status'));
  }
  const said = async (key, settings) => {
    const { data } = await gladys.fake.widgetGet(key, { settings });
    return (data.content ?? data).components;
  };
  // Le chauffe-eau se règle sur sa carte, pas ici.
  assert.equal((await said('energie')).filter((c) => c.type === 'button').length, 0);
  const choose = (period) =>
    gladys.fake.widgetAction(
      'energie',
      'bilan',
      {},
      { values: { period }, settings: { graph: 'jours' } },
    );
  assert.equal((await choose('annees')).success, true);
  assert.equal((await choose('1999-01')).success, false);
  const [pick, back] = (await said('energie', { graph: 'jours' })).filter(
    (c) => c.type === 'button',
  );
  assert.equal(pick.action.fields[0].default, 'annees');
  assert.equal(back.label.fr, '30 derniers jours');
  await gladys.fake.widgetAction('energie', back.action.key, back.action.params, {
    settings: { graph: 'jours' },
  });
  assert.match(
    (await said('maison')).find((c) => c.type === 'value').value.fr,
    /^H\. (creuses|pleines)$/,
  );
  const list = (await said('energie')).find((c) => c.type === 'status').items[1];
  assert.match(`${list.label.fr} ${list.value.fr}`, /^Heures (creuses|pleines) jusqu’à \d\dh\d\d$/);
  const rows = (await said('energie')).find((c) => c.type === 'status').items;
  assert.equal(rows[0].label.fr, 'Chauffe-eau');
  assert.ok(rows.length <= 10);
  const { power } = app.observer.snapshot().live.decision;
  const before = { ...power };
  Object.assign(power, { late: true, left: 0, over: false });
  assert.match(
    JSON.stringify(await said('energie')),
    /Dispo estimé.*Compteur en retard : j’attends/,
  );
  Object.assign(power, before);
  const text = (await said('energie', { graph: 'cadran' })).find((c) => c.type === 'text').text;
  assert.match(text, /^Heures (creuses|pleines) jusqu’à \d\dh\d\d\.$/); // le chauffe-eau est sur sa carte
  assert.doesNotMatch(text, /Chauffe :/);
  const live = (await said('energie', { graph: 'direct' })).find((c) => c.type === 'image');
  assert.match(live.alt.fr ?? live.alt, /^En ce moment : Chauffe-eau .*Salon/);
  assert.match((await api('GET', '/api/graph?of=all&kind=direct')).body.svg, /En ce moment/);
  assert.match((await api('GET', '/api/graph?of=all&kind=barres')).body.svg, /^<svg/);
  assert.match(
    (await api('GET', '/api/graph?of=all&kind=total')).body.svg,
    /Hier.*7 derniers jours/,
  );
  const count = gladys.fake.sceneEvents.length;
  assert.equal((await api('POST', '/api/alert', {})).status, 200);
  const { key, data } = gladys.fake.sceneEvents.at(-1);
  assert.equal(gladys.fake.sceneEvents.length, count + 1);
  assert.equal(key, 'alerte');
  assert.match(data.message, /essai/);
});

test('réglages : l’interface et la Configuration Gladys se suivent', async () => {
  const { config_schema } = JSON.parse(
    await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
  );
  const page = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  for (const { key, type } of config_schema)
    if (type !== 'section') assert.ok(page.includes(key), key);

  // Interface → Gladys : seul ce qui change est écrit.
  const change = { max_power: 7000, off_peak: '01:00-07:00, 12:30-14:30' };
  const saved = await api('PUT', '/api/config', change);
  assert.equal(saved.body.config.max_power, 7000);
  assert.equal(gladys.fake.config.off_peak, '01:00-07:00, 12:30-14:30');
  for (const bad of [
    { max_power: 10 },
    { max_power: '7000' },
    { wh_mode: 'pirate' },
    { night: 'tard' },
    { ui_password: 'x' },
    { inconnu: 1 },
  ])
    assert.equal((await api('PUT', '/api/config', bad)).status, 400);

  // Gladys → interface, avec une trace dans le journal.
  await gladys.fake.configUpdated({ ...gladys.fake.config, max_power: 8000, night: '22h-6h' });
  const { body } = await api('GET', '/api/state');
  assert.equal(body.config.max_power, 8000);
  assert.equal(body.config.night, '22:00-06:00');
  assert.ok(body.journal.some((j) => /Puissance maximale \(W\) : 7000 → 8000/.test(j.text)));

  // Page de Gladys actualisée : elle enregistre des valeurs par défaut par-dessus les vraies.
  const plain = Object.fromEntries(
    config_schema.filter((f) => f.default !== undefined).map((f) => [f.key, f.default]),
  );
  const mine = { ...gladys.fake.config };
  await gladys.fake.configUpdated({ ...plain });
  const { lost } = (await api('GET', '/api/state')).body;
  assert.ok(lost.lines.includes('Puissance maximale (W) : 8000'));
  const after = (await api('POST', '/api/lost', { back: true })).body;
  assert.equal(after.lost, null);
  assert.equal(after.config.max_power, 8000);
  assert.equal(gladys.fake.config.off_peak, mine.off_peak);
  // Un seul réglage remis par défaut, les autres gardés : c'est un vrai choix.
  await gladys.fake.configUpdated({ ...gladys.fake.config, max_power: 6000 });
  assert.equal((await api('GET', '/api/state')).body.lost, null);

  // Gladys injoignable : rien n'est perdu en silence.
  const { setConfig } = gladys;
  gladys.setConfig = async () => {
    throw new Error('coupé');
  };
  assert.equal((await api('PUT', '/api/config', { margin: 300 })).status, 502);
  gladys.setConfig = setConfig;
  assert.equal(app.observer.config.margin, 200);
});

test('sauvegarde de Gladys : sur une machine vide, le plan revient tout seul, sans la clé', async () => {
  const read = (text) => JSON.parse(gunzipSync(Buffer.from(text, 'base64')));
  let copie;
  await app.observer.restore(undefined);
  await app.observer.backUp(async (text) => void (copie = text));
  assert.ok(copie.length < 20e3, `${copie.length} caractères`);
  assert.doesNotMatch(JSON.stringify(read(copie)), /CLE-SECRETE/);
  assert.ok(sent, 'une copie est partie toute seule');

  const files = {};
  const store = {
    read: async (n, or) => files[n] ?? or,
    write: async (n, v) => void (files[n] = v),
  };
  const other = createObserver({ store, base: 'http://x', log: silent });
  await other.load();
  assert.equal(await other.restore(copie), true);
  assert.deepEqual(other.house, app.observer.house);
  assert.deepEqual(files.maison, app.observer.house);
  assert.equal(other.snapshot().linked, false);
  // Rien de changé : pas de nouvelle copie.
  await other.backUp(() => assert.fail('copie inutile'));

  // Un plan déjà là n'est jamais remplacé ; une copie absente ou abîmée est ignorée.
  const again = createObserver({ store, base: 'http://x', log: silent });
  await again.load();
  assert.equal(await again.restore(copie), false);
  for (const bad of [undefined, 'abîmée', Buffer.from('{}').toString('base64')]) {
    const empty = { read: async (n, or) => or, write: async () => assert.fail('rien à écrire') };
    const lone = createObserver({ store: empty, base: 'http://x', log: silent });
    await lone.load();
    assert.equal(await lone.restore(bad), false);
    await lone.backUp(() => assert.fail('plan vide copié'));
  }
});

test('exporter, importer, annuler : par l’interface, et jamais un secret dans le fichier', async () => {
  const secrets = ['CLE-SECRETE', 'a@b.c', '10.0.0.10'];
  assert.equal((await api('GET', '/api/export')).status, 409, 'rien de prêt');
  const prepare = async (wanted) => {
    const first = await api('POST', '/api/export', wanted);
    assert.equal(first.body.state, 'busy');
    for (let i = 0; i < 400; i += 1) {
      const { state } = (await api('GET', '/api/export/state')).body;
      if (state === 'ready') return (await api('GET', '/api/export')).body;
      assert.equal(state, 'busy');
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('trop long');
  };
  const mine = await prepare({ kind: 'reglages' });
  const help = await prepare({ kind: 'probleme' });
  assert.ok(mine.journal.length > 3 && Array.isArray(mine.year) && !mine.live);
  const part = await prepare({ kind: 'reglages', parts: ['learned'] });
  assert.ok(part.learned && !part.house && !part.config && !part.journal && !part.year);
  for (const file of [mine, help]) {
    const text = JSON.stringify(file);
    for (const secret of secrets) assert.ok(!text.includes(secret), secret);
    assert.ok(!('ui_password' in file.config));
  }
  // Dossier pour un problème : noms et appareils remplacés partout.
  for (const name of ['Papa', 'papa', 'Salon', 'c-salon', 't-salon', 'compteur'])
    assert.ok(!JSON.stringify(help).includes(name), name);
  assert.ok(help.journal.length > 3 && help.live && help.devices.length);
  assert.ok(JSON.stringify(await prepare({ kind: 'probleme', names: true })).includes('Salon'));

  const before = (await api('GET', '/api/state')).body;
  mine.house.rooms[0].t[0] = 21;
  mine.house.items.find((i) => i.dev === 'c-salon').dev = 'ailleurs';
  mine.config.min_on = 7;
  mine.learned.rates = { salon: 1.5, cuisine: 'x' };
  const seen = await api('POST', '/api/import', { file: mine });
  assert.equal(seen.status, 200, JSON.stringify(seen.body));
  assert.deepEqual(seen.body.shown.gone, ['Chauffage (Salon)']);
  assert.ok(
    seen.body.shown.settings.some((l) => l.endsWith('5 → 7')),
    'réglage annoncé',
  );
  assert.equal(
    (await api('GET', '/api/state')).body.rev,
    before.rev,
    'rien ne change avant l’accord',
  );

  const done = (await api('POST', '/api/import', { file: mine, apply: true })).body;
  assert.equal(done.house.rooms[0].t[0], 21);
  assert.equal(done.config.min_on, 7);
  assert.equal(done.learned.rates.salon, 1.5);
  assert.equal(done.learned.rates.cuisine, undefined);
  assert.equal(done.house.items.find((i) => i.id === 'h1').dev, '');

  const back = (await api('POST', '/api/import/undo', {})).body;
  assert.deepEqual(back.house.rooms, before.house.rooms);
  assert.deepEqual(back.house.items, before.house.items);
  assert.equal(back.config.min_on, before.config.min_on);
  assert.deepEqual(back.learned.rates, before.learned.rates);
  assert.equal(back.undo, null);
  assert.equal((await api('POST', '/api/import/undo', {})).status, 409);
  assert.equal((await api('POST', '/api/import', { file: { kind: 'autre' } })).status, 400);

  // Recommencer un apprentissage, puis l'annuler : les réglages ne bougent pas.
  const known = (await api('GET', '/api/state')).body;
  const fresh = await api('POST', '/api/relearn', { what: 'room', id: 'salon' });
  assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
  assert.match(fresh.body.forgot.label, /toute la pièce/);
  assert.equal(fresh.body.learned.rates.salon, undefined);
  assert.deepEqual(fresh.body.house, known.house);
  assert.deepEqual(fresh.body.config, known.config);
  const again = (await api('POST', '/api/relearn', { undo: true })).body;
  assert.equal(again.forgot, null);
  assert.equal(again.learned.rates.salon, known.learned.rates.salon);
  assert.equal((await api('POST', '/api/relearn', { undo: true })).status, 409);
  assert.equal((await api('POST', '/api/relearn', { what: 'room', id: 'rien' })).status, 400);
  assert.equal((await api('POST', '/api/relearn', {})).status, 400);
  const cookieBefore = cookie;
  cookie = '';
  assert.equal((await api('GET', '/api/export')).status, 401);
  assert.equal((await api('POST', '/api/export', { kind: 'reglages' })).status, 401);
  assert.equal((await api('POST', '/api/import', { file: mine })).status, 401);
  cookie = cookieBefore;
});

test('AUCUNE commande n’a été envoyée à Gladys', () => {
  const allowed =
    /^(GET \/api\/v1\/(device|user|house|system\/info|device_feature\/aggregated_states|energy_contract|energy_calendar(\/[a-z0-9-]+)?)|POST \/api\/v1\/(login|session\/api_key|session\/s\d\/revoke))$/;
  assert.deepEqual(
    seen.filter((r) => !allowed.test(r)),
    [],
  );
  // Les seules valeurs écrites sont celles de notre propre appareil.
  assert.ok(
    gladys.fake.states.every((s) =>
      s.device_feature_external_id.startsWith(gladys.externalId('thermopilote:')),
    ),
  );
});

test('connexion gardée après une mise à jour, prolongée, et coupée pour tous', async () => {
  const { createWeb } = await import('../src/web.js');
  const { createStore } = await import('../src/fichiers.js');
  const DAY = 24 * 3600e3;
  let now = Date.now();
  // Un nouveau démarrage, avec le même dossier de données.
  const restart = async () => {
    const web = await createWeb({
      observer: app.observer,
      store: createStore(directory),
      relaySecret: 'x',
      clock: () => now,
    });
    await new Promise((r) => web.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${web.server.address().port}`;
    return {
      web,
      state: async (sent = cookie) => {
        const res = await fetch(`${base}/api/state`, {
          headers: { cookie: sent, 'x-thermopilote-relais': 'x' },
        });
        await res.arrayBuffer();
        return { status: res.status, again: res.headers.get('set-cookie') };
      },
      stop: () => new Promise((r) => web.server.close(r)),
    };
  };
  let run = await restart();
  assert.equal((await run.state()).status, 200);
  assert.equal((await run.state(`tp=${'0'.repeat(64)}`)).status, 401);
  // Une visite par mois suffit pour rester connecté.
  now += 29 * DAY;
  assert.match((await run.state()).again, /Max-Age=2592000/);
  assert.equal((await run.state()).again, null);
  await run.stop();
  now += 29 * DAY;
  run = await restart();
  assert.equal((await run.state()).status, 200);
  now += 31 * DAY;
  assert.equal((await run.state()).status, 401);
  await run.stop();
  const old = cookie;
  assert.equal((await api('POST', '/api/logout-all', {})).status, 200);
  cookie = old;
  assert.equal((await api('GET', '/api/state')).status, 401);
});

test('huit essais ratés, même envoyés d’un coup, ferment la porte cinq minutes', async () => {
  const many = await Promise.all(Array.from({ length: 20 }, () => login('faux')));
  // Deux essais ratés ont déjà eu lieu au début du fichier.
  assert.equal(many.filter((r) => r.status === 401).length, 6);
  assert.equal(many.filter((r) => r.status === 429).length, 14);
  assert.equal((await login()).status, 429);
});

test('un réglage changé ici s’affiche sans relire Gladys', async () => {
  let reads = 0;
  let value = 1;
  const { createObserver } = await import('../src/observateur.js');
  const observer = createObserver({
    store: { read: async (_, d) => d, write: async () => {} },
    base: 'http://gladys',
    fetcher: async (url) => {
      if (url.endsWith('/device')) reads += 1;
      const body = /login$/.test(url)
        ? { access_token: 'j' }
        : /api_key$/.test(url)
          ? { api_key: 'K', session_id: 's' }
          : /device$/.test(url)
            ? [
                {
                  name: 'Fenêtre',
                  features: [
                    {
                      name: 'Ouverture',
                      selector: 'win',
                      category: 'opening-sensor',
                      type: 'binary',
                      last_value: value,
                      last_value_changed: new Date(Date.now() - 36e5).toISOString(),
                    },
                  ],
                },
              ]
            : [];
      return new Response(JSON.stringify(body));
    },
  });
  await observer.link('a@b.fr', 'x');
  const plan = (inv) => ({
    levels: ['RDC'],
    rooms: [{ id: 'r', l: 0, name: 'Chambre', x: 0, y: 0, w: 4, h: 4 }],
    items: [{ id: 'f', k: 'window', l: 0, x: 2, y: 0, dev: 'win', inv }],
  });
  const before = reads;
  for (const inv of [false, true, false]) {
    await observer.setHouse(plan(inv));
    const [o] = observer.snapshot().live.openings;
    assert.deepEqual([o.open, o.inv], [inv, inv]);
  }
  assert.equal(reads, before);
  value = 0;
  await observer.refresh();
  assert.equal(observer.snapshot().live.openings[0].open, true);
});

test('entre deux lectures complètes, seuls les appareils utilisés sont relus', async () => {
  let now = Date.parse('2026-12-31T10:00:00Z');
  const asked = [];
  const temperature = { used: 18, other: 20 };
  const { createObserver } = await import('../src/observateur.js');
  const observer = createObserver({
    store: { read: async (_, d) => d, write: async () => {} },
    base: 'http://gladys',
    clock: () => now,
    fetcher: async (link) => {
      const url = new URL(link);
      const reply = (body) => new Response(JSON.stringify(body));
      if (url.pathname.endsWith('/login')) return reply({ access_token: 'j' });
      if (url.pathname.endsWith('/api_key')) return reply({ api_key: 'K', session_id: 's' });
      if (!url.pathname.endsWith('/device')) return reply([]);
      const only = url.searchParams.get('device_feature_selectors');
      asked.push(only);
      return reply(
        Object.entries(temperature)
          .filter(([selector]) => !only || only.split(',').includes(selector))
          .map(([selector, last_value]) => ({
            name: selector,
            selector,
            features: [
              {
                name: 'T',
                selector,
                category: 'temperature-sensor',
                type: 'decimal',
                last_value,
                last_value_changed: new Date(now).toISOString(),
              },
            ],
          })),
      );
    },
  });
  await observer.link('a@b.fr', 'x');
  await observer.setHouse({
    levels: ['RDC'],
    rooms: [{ id: 'r', l: 0, name: 'Chambre', x: 0, y: 0, w: 4, h: 4 }],
    items: [{ id: 's', k: 'sensor', l: 0, x: 2, y: 2, dev: 'used' }],
  });
  const next = async (wait) => {
    now += wait;
    asked.length = 0;
    await observer.refresh();
    return [...asked];
  };
  temperature.used = 17;
  assert.deepEqual(await next(30e3), ['used']);
  assert.equal(observer.snapshot().live.temps.r.t, 17);
  assert.equal(observer.snapshot().choices.sensor.length, 2);
  // Interface ouverte : tout est à jour. Fermée : retour aux seuls appareils utilisés.
  observer.watch();
  assert.deepEqual(await next(30e3), [null]);
  assert.deepEqual(await next(120e3), ['used']);
  assert.deepEqual(await next(10 * 60e3), [null]);
  // Appareil supprimé de Gladys : vu tout de suite.
  delete temperature.used;
  assert.deepEqual(await next(30e3), ['used', null]);
  // Sa dernière température sert encore un peu, marquée comme estimée, puis plus rien n'est inventé.
  assert.equal(observer.snapshot().live.temps.r.estimated, true);
  await next(16 * 60e3);
  assert.equal(observer.snapshot().live.temps.r.t, null);
});

test('carte Maison : la température cible est sous celle de chaque pièce chauffée', () => {
  const s = app.observer.snapshot();
  const [first, ...rest] = s.live.decision.heaters;
  const draw = (target) => {
    const heaters = [{ ...first, target }, ...rest.map((h) => ({ ...h, target: null }))];
    const live = { ...s.live, decision: { ...s.live.decision, heaters } };
    return drawHouse({ ...s, live }, { names: 'cotes' });
  };
  const rooms = first.rooms.length;
  assert.equal(draw(17.5).match(/>Cible 17,5°</g).length, rooms);
  assert.doesNotMatch(draw(null), /Cible/); // à l'arrêt
});
