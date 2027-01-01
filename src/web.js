// Serveur de l'interface à part. Il n'est joignable que par le petit relais (relais.js).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readFile } from 'node:fs/promises';
import {
  GRAPHS,
  HOUSE_GRAPHS,
  drawGraph,
  drawHouseGraph,
  drawLive,
  drawMonth,
  monthRows,
  drawTotal,
  houseRows,
} from './graphes.js';
import { liveRows, stateSvg, tankSvg, thermostatSvg } from './widgets.js';
import { parseRanges } from './temps.js';
import { drawHouse, frameOf } from './vue.js';
import { configChange } from './reglages.js';

const PAGE = new URL('../web/index.html', import.meta.url);
const DAY = 24 * 3600e3;
const MAX_BODY = 512 * 1024;
// Un fichier exporté porte jusqu'à un an d'apprentissage, de journal et de relevés.
const MAX_IMPORT = 60 * 1024 * 1024;
const MAX_TRIES = 8;
const TRY_WINDOW = 5 * 60e3;
const STAYS = 30 * DAY; // connexion gardée, prolongée à chaque visite
const NO_COOKIE = 'tp=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';

const hash = (text) => createHash('sha256').update(String(text)).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));

async function readJson(req, most = MAX_BODY) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? ''))
    throw Object.assign(new Error('JSON attendu'), { status: 415 });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > most) throw Object.assign(new Error('Envoi trop gros'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object') return value;
  } catch {
    // réponse commune ci-dessous
  }
  throw Object.assign(new Error('Envoi illisible'), { status: 400 });
}

export async function createWeb({
  observer,
  store = null,
  relaySecret,
  clock = Date.now,
  log = console,
  version = '',
  labels = {},
}) {
  const page = await readFile(PAGE, 'utf8');
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
  );
  const headers = {
    'Content-Security-Policy': `default-src 'none'; script-src ${scripts.join(' ')}; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  };
  // Connexions gardées d'une mise à jour à l'autre : { [empreinte]: fin }. Le fichier ne permet pas de se connecter.
  const sessions = new Map(Object.entries((await store?.read('connexions', {})) ?? {}));
  const keep = () => store?.write('connexions', Object.fromEntries(sessions));
  let tries = [];
  // Routes servies sans connexion.
  const FREE = ['GET /api/hello', 'POST /api/login'];

  const cookieOf = (req) => /(?:^|;\s*)tp=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];
  const markOf = (id) => hash(id).toString('hex');
  const logged = (req) => {
    const id = cookieOf(req);
    return Boolean(id && sessions.get(markOf(id)) > clock());
  };
  const cookieFor = (id) =>
    `tp=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${(STAYS / 1000).toFixed()}`;
  const open = async () => {
    const now = clock();
    for (const [mark, until] of sessions) if (!(until > now)) sessions.delete(mark);
    const id = randomBytes(32).toString('hex');
    sessions.set(markOf(id), now + STAYS);
    await keep();
    return cookieFor(id);
  };
  /** Une connexion qui sert est prolongée, une fois par jour au plus : le mot de passe se retape rarement. */
  const extend = async (req) => {
    const id = cookieOf(req);
    if (sessions.get(markOf(id)) - clock() > STAYS - DAY) return undefined;
    sessions.set(markOf(id), clock() + STAYS);
    await keep();
    return cookieFor(id);
  };
  const closeSessions = async () => {
    sessions.clear();
    await keep();
  };
  // Les réglages sont gardés par Gladys : la page Configuration et l'interface lisent les mêmes.
  const saveConfig = (change) =>
    observer.saveConfig(change).catch((e) => {
      log.warn(`Réglages non enregistrés : ${e.message}`);
      throw Object.assign(new Error('Gladys ne répond pas'), { status: 502 });
    });

  const routes = {
    'GET /api/hello': async () => ({ body: { first: !observer.linked } }),
    // Le compte Gladys est la seule entrée. Le mot de passe va à Gladys, et n'est gardé nulle part.
    'POST /api/login': async (req) => {
      const { email, password } = await readJson(req);
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password)
        return { status: 400, body: { error: 'E-mail et mot de passe nécessaires' } };
      const now = clock();
      tries = tries.filter((t) => now - t.at < TRY_WINDOW);
      if (tries.length >= MAX_TRIES)
        return { status: 429, body: { error: 'Trop d’essais. Réessaie dans 5 minutes.' } };
      // Compté avant la réponse : cent essais envoyés d'un coup ne passent pas.
      const mine = { at: now };
      tries.push(mine);
      const free = () => (tries = tries.filter((t) => t !== mine));
      try {
        await observer.admit(email, password);
      } catch (e) {
        if (![401, 403].includes(e.status)) free();
        throw e.status === 0 ? Object.assign(e, { status: 502 }) : e;
      }
      free();
      return { body: { ok: true }, cookie: await open() };
    },
    'POST /api/logout': async (req) => {
      sessions.delete(markOf(cookieOf(req)));
      await keep();
      return { body: { ok: true }, cookie: NO_COOKIE };
    },
    'GET /api/state': async (req) => {
      observer.watch();
      return { body: observer.snapshot(), cookie: await extend(req) };
    },
    'GET /api/view': async (req) => {
      const query = new URL(req.url, 'http://x').searchParams;
      const turns = Number(query.get('turns')) % 4 || 0;
      const level = /^\d+$/.test(query.get('level') ?? '') ? Number(query.get('level')) : null;
      const state = observer.snapshot();
      return {
        body: {
          svg: drawHouse(state, {
            // La même image que sur la carte Maison du tableau de bord.
            ...frameOf(state.house.rooms.length, Boolean(query.get('narrow'))),
            turns,
            level,
            look: query.get('look') ?? undefined,
          }),
        },
      };
    },
    'GET /api/graph': async (req) => {
      const query = new URL(req.url, 'http://x').searchParams;
      const state = observer.snapshot();
      const { use, house, config, cheap, now } = state;
      const sign = state.tariff.money;
      const id = query.get('of');
      const kind = query.get('kind');
      if (id === 'all' && kind === 'direct') {
        const rows = state.live ? liveRows(state) : [];
        return { body: { svg: rows.length ? drawLive({ rows, look: config.look }) : '' } };
      }
      if (id === 'all' && kind === 'total') {
        const { whole } = state;
        return { body: { svg: whole ? drawTotal({ use: whole, look: config.look, sign }) : '' } };
      }
      if (id === 'all' && ['mois', 'dernier'].includes(kind)) {
        const report = monthRows(state, kind === 'mois' ? 0 : 1);
        return { body: { svg: report ? drawMonth(report, { look: config.look, sign }) : '' } };
      }
      if (id === 'all' && Object.hasOwn(HOUSE_GRAPHS, kind)) {
        const all = houseRows(state);
        if (!(kind === 'courbe' ? all.temps : all.rows).length) return { body: { svg: '' } };
        const ranges = parseRanges(cheap.hours);
        return {
          body: { svg: drawHouseGraph(kind, { ...all, ranges, now, look: config.look, sign }) },
        };
      }
      const name = [{ id: 'wh', ...house.wh }, ...house.tanks, ...house.rooms].find(
        (r) => r.id === id,
      )?.name;
      const room = house.rooms.find((r) => r.id === id);
      if (kind === 'thermostat')
        return {
          body: {
            svg: !state.live
              ? ''
              : room
                ? thermostatSvg(state, room)
                : name && use[id]
                  ? tankSvg(state, { id, name })
                  : '',
          },
        };
      if (name && kind === 'etat')
        return { body: { svg: use[id] ? stateSvg(state, { id, name }) : '' } };
      if (!name || !Object.hasOwn(GRAPHS, kind)) return { status: 404, body: { error: 'Inconnu' } };
      const ranges = parseRanges(cheap.hours);
      const svg =
        use[id] && drawGraph(kind, { use: use[id], name, ranges, now, look: config.look, sign });
      return { body: { svg: svg || '' } };
    },
    'PUT /api/house': async (req) => {
      const query = new URL(req.url, 'http://x').searchParams;
      const from = query.get('rev');
      await observer.setHouse(
        await readJson(req),
        from === null ? undefined : Number(from),
        query.get('by'),
      );
      return { body: observer.snapshot() };
    },
    'PUT /api/config': async (req) => {
      await saveConfig(configChange(await readJson(req)));
      return { body: observer.snapshot() };
    },
    'POST /api/alert': async () => {
      await observer.testAlert().catch((e) => {
        log.warn(`Alerte d'essai non envoyée : ${e.message}`);
        throw Object.assign(new Error('Gladys ne répond pas'), { status: 502 });
      });
      return { body: { ok: true } };
    },
    'POST /api/lost': async (req) => {
      const { back } = await readJson(req);
      await observer.settleLost(back === true).catch((e) => {
        log.warn(`Réglages non remis : ${e.message}`);
        throw Object.assign(new Error('Gladys ne répond pas'), { status: 502 });
      });
      return { body: observer.snapshot() };
    },
    'POST /api/logout-all': async () => {
      await closeSessions();
      return { body: { ok: true }, cookie: NO_COOKIE };
    },
    'POST /api/temperature': async (req) => {
      const { room, ...change } = await readJson(req);
      const said = await observer.setTemperature(room, change);
      return { body: { ...observer.snapshot(), said } };
    },
    'POST /api/stop': async (req) => {
      const { id, on } = await readJson(req);
      if (typeof id !== 'string' || typeof on !== 'boolean')
        return { status: 400, body: { error: 'Demande incomplète' } };
      const said = await observer.setStop(id, on);
      return { body: { ...observer.snapshot(), said } };
    },
    'GET /api/journal': async () => ({ body: { journal: observer.journal } }),
    'GET /api/export': async () => {
      const chunks = observer.exported;
      return chunks
        ? { chunks }
        : { status: 409, body: { error: 'Le fichier n’est pas prêt. Prépare-le d’abord' } };
    },
    'GET /api/export/state': async () => ({ body: observer.exportState }),
    'POST /api/export': async (req) => {
      const { kind, names, parts } = await readJson(req);
      return {
        body: observer.startExport(version, {
          kind: kind === 'probleme' ? kind : 'reglages',
          names: names === true,
          // Sans liste : tout.
          parts: Array.isArray(parts) ? parts.filter((p) => typeof p === 'string') : undefined,
        }),
      };
    },
    'POST /api/import': async (req) => {
      const { file, apply, control } = await readJson(req, MAX_IMPORT);
      const shown = await observer.importFile(file, {
        apply: apply === true,
        control: control === true,
        labels,
      });
      return { body: apply === true ? { ...observer.snapshot(), shown } : { shown } };
    },
    'GET /api/import/state': async () => ({ body: observer.importState ?? { percent: 100 } }),
    'POST /api/import/undo': async () => {
      await observer.undoImport();
      return { body: observer.snapshot() };
    },
    'POST /api/rearm': async (req) => {
      const { id } = await readJson(req);
      if (typeof id !== 'string') return { status: 400, body: { error: 'Demande incomplète' } };
      const said = await observer.rearm(id);
      return { body: { ...observer.snapshot(), said } };
    },
    'POST /api/link': async (req) => {
      const { email, password } = await readJson(req);
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
        return { status: 400, body: { error: 'E-mail et mot de passe nécessaires' } };
      }
      try {
        await observer.link(email, password);
      } catch (error) {
        return { status: 400, body: { error: error.message } };
      }
      return { body: observer.snapshot() };
    },
    'POST /api/unlink': async () => {
      await observer.unlink();
      return { body: observer.snapshot() };
    },
  };

  const server = createServer(async (req, res) => {
    const send = (status, body, extra = {}) => {
      res.writeHead(status, {
        ...headers,
        'Content-Type': 'application/json; charset=utf-8',
        ...extra,
      });
      res.end(JSON.stringify(body));
    };
    try {
      if (!same(req.headers['x-thermopilote-relais'] ?? '', relaySecret))
        return send(403, { error: 'Accès refusé' });
      const path = new URL(req.url, 'http://x').pathname;
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(page);
      }
      const route = `${req.method} ${path}`;
      const handler = Object.hasOwn(routes, route) ? routes[route] : null;
      if (!handler) return send(404, { error: 'Page inconnue' });
      if (!FREE.includes(route) && !logged(req))
        return send(401, { error: 'Connexion nécessaire' });
      const { status = 200, body, cookie, chunks } = await handler(req);
      if (chunks) {
        res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
        return await pipeline(Readable.from(chunks), res);
      }
      return send(status, body, cookie ? { 'Set-Cookie': cookie } : {});
    } catch (error) {
      if (!error.status) log.error(`Interface : ${error.message}`);
      if (res.headersSent) return res.destroy();
      return send(error.status ?? 500, { error: error.status ? error.message : 'Erreur interne' });
    }
  });
  server.requestTimeout = 30e3;
  return { server, closeSessions };
}
