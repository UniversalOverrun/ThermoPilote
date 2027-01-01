// Relie les morceaux : Gladys, l'observateur, l'interface et les cartes.
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createDevice } from './appareil.js';
import { createObserver } from './observateur.js';
import { createStore } from './fichiers.js';
import { createWeb } from './web.js';
import { WIDGETS, imageOf, moodOf } from './widgets.js';

const WORDS =
  'soleil tuile sapin nuage lampe piano galet violon cabane orage citron radeau moulin velours safran tilleul'.split(
    ' ',
  );
export const newPassword = () =>
  `${Array.from({ length: 3 }, () => WORDS[randomInt(WORDS.length)]).join('-')}-${randomInt(1000, 10000)}`;

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const LABELS = Object.fromEntries(
  manifest.config_schema
    .filter((f) => f.type !== 'section')
    .map((f) => [
      f.key,
      {
        label: f.label.fr,
        options: Object.fromEntries((f.options ?? []).map((o) => [o.value, o.label.fr])),
      },
    ]),
);

// Gladys accepte une demande d'actualisation par carte toutes les 10 secondes.
const NUDGE = 10.5e3;

export async function createApp({
  gladys,
  base,
  selector,
  directory = '/data',
  port = 8080,
  fetcher,
  log: output = console,
  period = 30e3,
  pause = NUDGE,
}) {
  let relayReady = false;
  const store = createStore(directory);
  const observer = createObserver({
    store,
    base,
    fetcher,
    log: output,
    sendAlert: (data) => gladys.publishSceneEvent('alerte', data),
    saveConfig: async (change) => {
      await gladys.setConfig(change);
      await observer.setConfig(await gladys.getConfig());
      refreshWidgets();
    },
  });
  await observer.load();
  await observer.started(manifest.version);
  const { log } = observer;

  // Partagé entre les deux conteneurs, gardé pour ne pas recréer le relais à chaque démarrage.
  let relaySecret = await store.read('relais', null);
  if (!relaySecret) {
    relaySecret = randomBytes(32).toString('hex');
    await store.write('relais', relaySecret);
  }
  const web = await createWeb({
    observer,
    relaySecret,
    log,
    version: manifest.version,
    labels: LABELS,
  });
  await new Promise((resolve, reject) => web.server.once('error', reject).listen(port, resolve));

  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, async (request) => widget.get(observer, request ?? {}));
    if (widget.action) {
      gladys.onWidgetAction(key, async (action, params, extra) => {
        const message = await widget.action(observer, action, params ?? {}, extra?.values);
        refreshWidgets();
        return message;
      });
    }
  }
  gladys.onWidgetGetImage(async (key) => {
    const image = await imageOf(key);
    if (!image) throw new Error('Image inconnue');
    return image;
  });
  // Une demande trop proche de la précédente serait ignorée par Gladys et la carte garderait
  // l'ancien état : on la fait alors partir dès que Gladys peut l'accepter.
  const nudges = new Map(); // carte → { at, timer }
  const nudge = (key) => {
    const { at = -Infinity, timer } = nudges.get(key) ?? {};
    if (timer) return;
    const wait = at + pause - Date.now();
    if (wait > 0) {
      const later = setTimeout(() => {
        nudges.set(key, { at });
        nudge(key);
      }, wait);
      nudges.set(key, { at, timer: later });
    } else if (gladys.connected) {
      nudges.set(key, { at: Date.now() });
      gladys.requestWidgetRefresh(key);
    }
  };
  const refreshWidgets = () => Object.keys(WIDGETS).forEach(nudge);

  /** Port choisi par Gladys pour l'interface : avec l'adresse de Gladys, il donne son lien. */
  async function findPort() {
    const found = await gladys.getContainers().catch(() => []);
    observer.setPort(found.find((c) => c.name === 'interface')?.ports?.[0]?.host_port ?? null);
  }

  async function status() {
    if (!gladys.connected) return;
    if (!observer.snapshot().site) await findPort();
    const s = observer.snapshot();
    const ok = s.linked && !s.error;
    const state = ok
      ? observer.config.control
        ? { fr: 'Thermopilote commande les appareils', en: 'Thermopilote controls the devices' }
        : {
            fr: 'Observation en cours, aucune commande envoyée',
            en: 'Observing, no command is sent',
          }
      : s.linked
        ? { fr: s.error, en: 'Gladys cannot be read' }
        : {
            fr: 'Ouvre l’interface (onglet Supervision) pour relier Gladys',
            en: 'Open the interface (Supervision tab) to link Gladys',
          };
    // Écrite ici parce que le bouton « Ouvrir » de Gladys se trompe depuis Gladys Plus.
    const message =
      ok && s.site
        ? {
            fr: `${state.fr}.\nInterface, sur le réseau de la maison : http://${s.site}`,
            en: `${state.en}.\nInterface, on your home network: http://${s.site}`,
          }
        : state;
    const key = `${ok}${message.fr}`;
    if (key === status.last) return;
    status.last = key;
    await gladys.setConnectionStatus(ok, message);
  }
  const device = createDevice(gladys);
  const badge = () =>
    device
      .publish(observer.snapshot())
      .catch((e) => log.warn(`Badge ou mesures non envoyés : ${e.message}`));
  observer.onChange(badge);
  gladys.onDeviceCreated(() => {
    device.forget();
    return badge();
  });
  let mood = null;
  observer.onChange(() => {
    const next = moodOf(observer.snapshot());
    if (mood && next !== mood) for (const key of ['maison', 'energie', 'piece']) nudge(key);
    mood = next;
  });
  // Les sauvegardes de Gladys prennent sa base, pas nos fichiers : on y garde une copie.
  observer.onChange(() => {
    if (!gladys.connected) return;
    observer
      .backUp((copie) => gladys.setConfig({ copie }))
      .catch((e) => log.warn(`Copie non gardée dans Gladys : ${e.message}`));
  });
  observer.onChange(() => status().catch((e) => log.warn(`État non envoyé : ${e.message}`)));

  async function applyConfig(raw) {
    const before = observer.config.ui_password;
    if (!raw.ui_password) {
      // Jamais de mot de passe par défaut commun à tout le monde : on en crée un, visible dans Gladys.
      const ui_password = newPassword();
      await gladys.setConfig({ ui_password });
      raw = { ...raw, ui_password };
    }
    if (before && before !== raw.ui_password) web.closeSessions();
    await observer.setConfig(raw);
    refreshWidgets();
  }
  gladys.onConfigUpdated(async (raw) => {
    const before = observer.config;
    await applyConfig(raw);
    await observer.noteConfig(before, LABELS);
  });
  gladys.on('connected', async () => {
    try {
      status.last = null;
      await device.announce();
      const raw = await gladys.getConfig();
      if (await observer.restore(raw.copie)) log.info('Plan retrouvé dans la copie de Gladys');
      await applyConfig(raw);
      if (!relayReady) {
        await gladys.startContainer('interface', {
          env: {
            THERMOPILOTE_CIBLE: `http://gladys-${selector}:${port}`,
            THERMOPILOTE_SECRET: relaySecret,
          },
        });
        relayReady = true;
      }
      await status();
    } catch (error) {
      log.error(`Mise en route incomplète : ${error.message}`);
    }
  });

  const timer = setInterval(() => observer.refresh(), period);
  // Les capteurs de fenêtre seuls, plus souvent : au rythme du délai choisi. L'heure de
  // l'ouverture est connue de Gladys : le chauffage est donc coupé à la fin du délai, pas au tour d'après.
  let glance = null;
  const look = () => {
    const wait = observer.config.window_delay * 1000;
    glance = setTimeout(async () => {
      await observer.peek();
      if (glance) look();
    }, wait);
  };
  look();
  return {
    observer,
    web,
    async stop() {
      for (const { timer } of nudges.values()) clearTimeout(timer);
      clearInterval(timer);
      clearTimeout(glance);
      glance = null;
      await observer.close();
      web.server.closeAllConnections();
      await new Promise((resolve) => web.server.close(resolve));
    },
  };
}
