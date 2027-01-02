// Relie les morceaux : Gladys, l'observateur, l'interface et les cartes.
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createDevice } from './appareil.js';
import { createObserver } from './observateur.js';
import { createStore } from './fichiers.js';
import { createWeb } from './web.js';
import { createReadings } from './relecture.js';
import { VIEWS, WIDGETS, imageOf, moodOf, watchImages } from './widgets.js';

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
const CALM = 500;
const FULL = 3000;
const PULLS = 20; // lectures par minute au-delà desquelles une actualisation attend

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
  pulls = PULLS,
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
    store,
    relaySecret,
    log,
    version: manifest.version,
    labels: LABELS,
  });
  await new Promise((resolve, reject) => web.server.once('error', reject).listen(port, resolve));

  const readings = createReadings(Date.now, pulls, (key) => nudge(key));
  watchImages(readings.missing);
  const draw = (key, request) => WIDGETS[key].get(observer, request ?? {});
  const imageIn = (content) => content?.components?.find((c) => c.type === 'image')?.key;
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, async (request) => {
      const done = readings.start(key, request);
      let content = null;
      try {
        content = await draw(key, request);
        if (readings.again(key, request, imageIn(content))) content = await draw(key, request);
        const image = content?.components?.find((c) => c.type === 'image');
        const safe = readings.safe(key, request, image?.key);
        if (image && safe !== image.key) {
          image.key = safe;
          nudge(key);
        }
        return content;
      } finally {
        done({ image: imageIn(content), ttl: content?.ttl_seconds, mark: JSON.stringify(content) });
      }
    });
    if (widget.action) {
      gladys.onWidgetAction(key, async (action, params, extra) => {
        readings.press(key, 1);
        let message;
        try {
          message = await widget.action(
            observer,
            action,
            params ?? {},
            extra?.values,
            extra?.settings,
          );
        } finally {
          readings.press(key, -1);
        }
        readings.forgotten(key); // Gladys oublie les cartes de ce modèle dès cette réponse
        // Gladys relit déjà la carte touchée. Changer d'onglet ou de page ne regarde qu'elle : redessiner toutes
        // les autres retarderait son image.
        if (!VIEWS.has(action)) refreshWidgets(key);
        return message;
      });
    }
  }
  gladys.onWidgetGetImage(async (key) => {
    const image = await imageOf(key);
    if (!image) throw new Error('Image inconnue');
    readings.served(key);
    return image;
  });
  /** Une carte de ce modèle, à l'écran, montrerait-elle autre chose ? Sinon, la relire ne sert à rien. */
  const differs = async (cards) => {
    for (const { model, request, mark } of cards) {
      const content = await draw(model, { ...request, trial: true }).catch(() => null);
      if (JSON.stringify(content) !== mark) return true;
    }
    return false;
  };
  // Une demande trop proche de la précédente serait ignorée par Gladys et la carte garderait
  // l'ancien état : on la fait alors partir dès que Gladys peut l'accepter.
  const nudges = new Map(); // carte → { at, timer, busy, more }
  const nudge = (key, tries = 0) => {
    const own = nudges.get(key) ?? { at: -Infinity };
    nudges.set(key, own);
    if (own.busy) own.more = true;
    if (own.timer || own.busy) return;
    // Une image est en route : on la laisse arriver. Peu de lectures restent : on les garde pour les boutons.
    // Sans attendre toujours.
    const cards = readings.alive(key);
    const calm = readings.recent(key) && tries < 10 ? CALM : 0;
    const full = !readings.room(cards?.length ?? 1) && tries < 30 ? FULL : 0;
    const wait = Math.max(calm, full, own.at + pause - Date.now());
    if (wait > 0) {
      own.timer = setTimeout(() => {
        own.timer = null;
        nudge(key, calm || full ? tries + 1 : tries);
      }, wait);
    } else if (gladys.connected) {
      own.busy = true;
      const since = readings.lastForgotten(key);
      (cards ? differs(cards) : Promise.resolve(true))
        .then((yes) => {
          if (!yes || !gladys.connected) return;
          // Un bouton a déjà fait relire ces cartes pendant ce calcul : on regardera de nouveau après.
          if (readings.lastForgotten(key) !== since) {
            own.more = true;
            return;
          }
          own.at = Date.now();
          readings.forgotten(key);
          gladys.requestWidgetRefresh(key);
        })
        .finally(() => {
          own.busy = false;
          if (own.more) {
            own.more = false;
            nudge(key);
          }
        });
    }
  };
  const refreshWidgets = (except) =>
    Object.keys(WIDGETS)
      .filter((key) => key !== except)
      .forEach((key) => nudge(key));

  /** Port choisi par Gladys pour l'interface : avec l'adresse de Gladys, il donne son lien. */
  async function findPort() {
    const found = await gladys.getContainers().catch(() => []);
    observer.setPort(found.find((c) => c.name === 'interface')?.ports?.[0]?.host_port ?? null);
  }

  /**
   * L'adresse de la maison avant la liaison : Gladys s'annonce elle-même sur le réseau (mDNS), et fait la
   * recherche à notre place. Plusieurs Gladys, ou aucune réponse : on ne devine pas.
   */
  const search = { at: -Infinity, tries: 0 };
  async function findHome() {
    if (observer.snapshot().site || search.tries >= 6 || Date.now() - search.at < 10 * 60e3) return;
    search.at = Date.now();
    search.tries += 1;
    const found = await gladys.scanNetwork('mdns', { timeoutSeconds: 4 }).catch(() => []);
    const homes = new Set(
      (Array.isArray(found) ? found : [])
        .filter((s) => s.txt?.includes('product=gladys'))
        .flatMap((s) => (s.addresses ?? []).filter((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a))),
    );
    if (homes.size !== 1) return;
    observer.setNear([...homes][0]);
    await status();
  }

  async function status() {
    if (!gladys.connected) return;
    if (!observer.snapshot().port) await findPort();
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
            fr: 'À faire : ouvrir l’interface et t’y connecter avec ton compte Gladys',
            en: 'To do: open the interface and sign in with your Gladys account',
          };
    // Écrite ici parce que le bouton « Ouvrir » de Gladys, retiré, se trompait depuis Gladys Plus.
    // Avant la liaison aussi : c'est là qu'on en a le plus besoin.
    const message = s.site
      ? {
          fr: `${state.fr}.\nInterface, sur le réseau de la maison : http://${s.site}`,
          en: `${state.en}.\nInterface, on your home network: http://${s.site}`,
        }
      : s.port
        ? {
            fr: `${state.fr}.\nSur le réseau de la maison, tape l’adresse IP de ta Gladys suivie de :${s.port}. Elle est dans Gladys : Paramètres, Système, « IP Hôte ». Tu peux aussi essayer http://gladys.local:${s.port}`,
            en: `${state.en}.\nOn your home network, type the IP address of your Gladys followed by :${s.port}. It is in Gladys: Settings, System. You can also try http://gladys.local:${s.port}`,
          }
        : state;
    const key = `${ok}${message.fr}`;
    if (key === status.last) return;
    status.last = key;
    await gladys.setConnectionStatus(ok, message);
  }
  const device = createDevice(gladys, () => observer.house);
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
  observer.onChange(() =>
    status()
      .then(findHome)
      .catch((e) => log.warn(`État non envoyé : ${e.message}`)),
  );

  async function applyConfig(raw) {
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
      // Sans attendre : la recherche dure quelques secondes.
      findHome().catch((e) => log.warn(`Adresse de la maison pas trouvée : ${e.message}`));
    } catch (error) {
      log.error(`Mise en route incomplète : ${error.message}`);
    }
  });

  const timer = setInterval(() => observer.refresh(), period);
  // Les capteurs de fenêtre et le compteur seuls, plus souvent : au rythme du délai choisi, 10 s au plus. L'heure de
  // l'ouverture est connue de Gladys : le chauffage est donc coupé à la fin du délai, pas au tour d'après.
  let glance = null;
  const look = () => {
    const wait = Math.min(10, observer.config.window_delay) * 1000;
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
