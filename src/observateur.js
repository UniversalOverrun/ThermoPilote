// Boucle principale : lire Gladys, apprendre, décider, noter. Jamais de commande.
import { readSun, sunSource } from './soleil.js';
import { randomUUID } from 'node:crypto';
import { isOwn } from './appareil.js';
import { midnight, programmeBySlices } from './programme.js';
import { createArchive, rowOf, slotOf } from './archive.js';
import { changesOf, pour, readGladys } from './dossier.js';
import { DAY, makeCopy, readCopy } from './copie.js';
import {
  allMarks,
  learnedOf,
  makeExport,
  masker,
  namesIn,
  readExport,
  readLines,
  refsOf,
  sharedConfig,
  unnamed,
} from './partage.js';
import { PARTS as PAST_PARTS, mergePast, mixPoints, progressOf } from './historiques.js';
import { feelMonth, keepMonths, monthReport, periodsOf, reportOf, yearsOf } from './bilan.js';
import { mergeSuite } from './suite.js';
import { tripDone } from './absence.js';
import { decide } from './decision.js';
import { alertData, newAlerts } from './alertes.js';
import { placeName } from './cartes.js';
import {
  allowed,
  isCooling,
  isSet,
  isSoft,
  messagesOf,
  orderText,
  orderWords,
} from './reglables.js';
import { SEEN, isFree, paceOf, startRate } from './types.js';
import { findFaults, watchUnheated } from './defauts.js';
import { lasting, shownPlugs } from './graphes.js';
import {
  ENOUGH,
  FACTORS,
  climbSpeed,
  hourOf,
  seasonOf,
  studyClimbs,
  sunAt,
  trackClimb,
} from './montees.js';
import {
  chillShare,
  estimate,
  heatShare,
  humidities,
  itemsOf,
  lessonOf,
  neighbours,
  roomOf,
  sharedFloor,
} from './maison.js';
import {
  MONEY,
  indexDevices,
  readHeater,
  readMeter,
  readPlug,
  readTemperature,
  trackChanges,
} from './lectures.js';
import { confirmPresence, fillDay, habitsReady, learnPresence, readPeople } from './presence.js';
import {
  agree,
  calmRate,
  keepRuns,
  COOL_HOURS,
  cooledHours,
  learnCooling,
  learnOffsets,
  learnPower,
  forgetStart,
  learnCoast,
  learnRate,
  followSeason,
  learnWater,
  rateOf,
  replayRate,
  trackPauses,
  trustOf,
} from './apprentissage.js';
import {
  FIXED,
  MODES,
  MONEYS,
  TANKS,
  normalizeConfig,
  normalizeHouse,
  tanksOf,
} from './reglages.js';
import { costAt, pricesSigned } from './argent.js';
import {
  KEPT,
  circuitsUsed,
  countUse,
  PAST,
  emptyUse,
  priceUse,
  readPast,
  readSpans,
  useOf,
} from './consommation.js';
import { followSurprise, newSurprise, surpriseText } from './imprevu.js';
import {
  autoHours,
  currentRange,
  daysLike,
  lastHeat,
  longest,
  trackWater,
  waterHours,
  waterPlan,
  keepDay,
} from './ballon.js';
import { circuitsOf, heatPower, powerOf, warmedByStove } from './decision.js';
import { UNDO, forget, remember } from './oubli.js';
import { learnDelay, meterDelay, quickLag, watchPace } from './puissance.js';
import { ignoreNear, otherHeat, settling, steamy, trackBreak, watchOf } from './appoint.js';
import { ACTIVITIES, estimates, guessTypes, learnWords, unknownRooms } from './usages.js';
import { doorBetween, doorRooms, offsetsNow, readDoors, withDoors } from './portes.js';
import { dropLimit, openings, readWindows } from './fenetres.js';
import { GladysError, reader, revokeKey, sendValue, signIn } from './gladys.js';
import { cutPower, followResets, needsReset, ruleOf } from './rearmement.js';
import { planOrders, realStates, trustPower } from './commande.js';
import {
  CONTRACTS,
  cheapHoursOf,
  daysFrom,
  fetchDays,
  keepDays,
  parseNext,
  sayOf,
  dayFrom,
  daysOfCalendar,
  pricesOf,
  rateAt,
  rateNow,
} from './tarif.js';
import { makeDeal, readDeal } from './contrat.js';
import { HOUR, MIN, formatRanges, localDay, parseRanges } from './temps.js';
import {
  forGood,
  holdOver,
  holdable,
  newHold,
  rangeOf,
  untilText,
  usualTarget,
} from './consigne.js';

const READING = 20e3; // temps donné à l'historique à chaque passage
const REPLAYED = 14; // jours relus pour connaître la vitesse de chauffe
const WEEK = 7 * 24 * HOUR;
const JOURNAL = { days: WEEK, alerts: 30 * 24 * HOUR, most: 4000 };
const calm = (text) =>
  text.replace(/minimale encore \d+ min/, 'minimale').replace(/encore \d+ min/, 'minimal');
const FULL = 10 * MIN; // entre deux lectures de tous les appareils de Gladys
const STILL = 15 * MIN; // température gardée quand plus rien ne répond : elle change peu en si peu de temps
const PHOTOS = 60 * MIN; // une nouvelle photo de profil est vue dans l'heure
const FRESH = MIN; // une lecture de Gladys plus récente peut resservir
const AGAIN = 6e3; // un ordre envoyé est vérifié peu après
const HISTORY = 288; // 24 heures, un point toutes les 5 minutes

/** « muet 9 j » ; sans durée le premier jour, ou si Gladys n'a jamais reçu de valeur. */
const silence = (days) => (days >= 1 && days < 1000 ? `muet ${days} j` : 'muet');

export function createObserver({
  store,
  base,
  fetcher,
  clock = Date.now,
  log: output = console,
  saveConfig = async () => {},
  sendAlert = async () => {},
}) {
  let house = normalizeHouse();
  let config = normalizeConfig();
  let access = null;
  const archive = createArchive(store);
  let events = []; // lignes du journal, pas encore gardées pour un an
  let before = null; // ce qui était en place avant le dernier import
  let forgot = null; // dernier apprentissage recommencé, pour pouvoir l'annuler : { at, label, kept }
  let configured = false; // le premier réglage reçu n'est pas un changement
  let job = null; // fichier d'aide en préparation ou prêt
  let failed = null; // erreur du dernier passage, hors panne de Gladys
  let memory = {
    home: null,
    names: {}, // noms donnés, aussi les anciens : à masquer dans un fichier envoyé
    power: {},
    rates: {},
    cooling: {},
    runs: {}, // mesures en cours, gardées pendant un redémarrage
    months: {}, // totaux par mois, pendant dix ans, et par jour pendant deux mois
    breaks: {}, // dernière pause de l'apprentissage, par pièce
    coasts: {}, // de combien chaque pièce monte encore après l'arrêt
    coasting: {},
    coolRates: {}, // °C par heure, clim en froid
    coolRuns: {},
    season: {}, // saison des clims réversibles, d'après la température dehors
    lights: {}, // allumages des poêles
    nearby: {}, // pièces à côté d'un appoint : depuis quand leurs chauffes sont ignorées
    settling: {}, // capteurs de retour après un long silence
    others: {}, // chaleur qui ne vient pas du radiateur, pièce par pièce
    coolings: {},
    climbs: {}, // un an de montées en température, par pièce
    climbing: {},
    replay: {},
    filled: {},
    air: null,
    trip: null,
    started: null, // chauffes lancées en avance, pour aller jusqu'au bout
    early: null, // départ choisi d'après les prix, pour le prochain retour habituel
    offsets: {},
    water: {},
    waters: {},
    habits: {},
    presence: {},
    people: {},
    virtual: {},
    orders: {},
    heat: {},
    chill: {},
    history: {},
    marks: {},
    emptySince: null,
    powerSeen: {},
    pauses: {},
    resets: {},
    holds: {},
    delay: {},
    balance: {},
    unheated: {},
    days: {},
    windows: {},
    changes: {},
    alerts: {},
    use: emptyUse(),
    whole: emptyUse(), // toute la maison, d'après le compteur général
  };
  let journal = [];
  let live = null;
  let choices = {
    sensor: [],
    heater: [],
    meter: [],
    presence: [],
    window: [],
    day: [],
    price: [],
    sun: [],
  };
  let users = [];
  const photos = { at: 0, list: [] };
  let error = null;
  let counted = null; // personnes présentes à la dernière lecture
  let running = null;
  let circuits = {};
  let plugs = {};
  let reread = null;
  const tries = new Map(); // lectures d'historique sans réponse : { n, next }
  let importing = null; // import en cours : { done, total }
  let wishes = 0; // températures et modes choisis à la main, depuis le démarrage
  let following = null; // passage demandé après un choix fait sur une carte
  let given = null; // ce que la dernière décision a reçu, pour prévoir la suite
  let programmeNow = { key: null, value: null };
  let preparing = null; // programme en cours de calcul
  let last = null; // dernière lecture de Gladys
  let whole = null; // dernière lecture complète : { at, devices }
  let watched = 0; // dernier passage de quelqu'un sur l'interface
  let saved = 0;
  let quarter = null; // quart d'heure du dernier relevé
  let weather = { at: -Infinity, t: null };
  let port = null;
  let near = null;
  let fresh = true; // aucun plan sur cette machine
  let copied = null; // dernière copie envoyée à Gladys : { at, plan }
  let host = { at: -Infinity, ip: null };
  let recheck = null; // relecture peu après un ordre
  const studies = {}; // ce que les montées de chaque pièce permettent de prévoir
  let speeds = {}; // vitesse de chauffe prévue dans les conditions du moment
  let drops = {}; // baisse qui fait croire à une fenêtre ouverte, par pièce
  let seenInside = {}; // températures vraiment mesurées au dernier passage
  let resume = null; // fin d'une coupure qui réarme un radiateur
  let settle = null; // relecture à la fin du délai d'une fenêtre qui vient de s'ouvrir
  let peeking = false;
  let summed = -Infinity; // derniers totaux par mois
  let sunState = {}; // ce que le courant en trop des panneaux chauffe en ce moment
  const steam = {}; // humidité récente de chaque pièce
  const rateLog = {}; // vitesses d'avant les dernières chauffes
  const blanks = new Set(); // pièces sans température en ce moment
  const lastTemps = {}; // dernière température trouvée, pièce par pièce
  let overAt = 0; // dernière valeur du compteur au-dessus de la limite, déjà traitée
  // Numéro du plan enregistré : une page restée ouverte ne doit pas remplacer un plan plus récent.
  let rev = Date.now();
  let writer = null;
  let previous = {};
  let passed = false; // un passage complet depuis le démarrage
  const listeners = new Set();

  const note = (at, key, text) => {
    if (previous[key] === text) return;
    previous[key] = text;
    const alert = key.startsWith('d:') ? { alert: true } : {};
    journal.unshift({ at, text, ...alert });
    events.push([at, text]);
  };

  /** Seulement dans le journal d'un an, pour le fichier d'aide : trop technique pour l'interface. */
  const trace = (at, text, detail) => events.push([at, text, { ...detail, x: 1 }]);
  const told = new Map();
  /** Une erreur technique est gardée, une fois par heure au plus si c'est la même. */
  const tell = (level) => (text) => {
    output[level]?.(text);
    if (clock() - (told.get(text) ?? -Infinity) < HOUR) return;
    if (told.size > 200) told.clear();
    told.set(text, clock());
    trace(clock(), `Erreur : ${text}`);
  };
  const log = { info: (text) => output.info?.(text), warn: tell('warn'), error: tell('error') };

  /** Les dernières lignes vont dans le journal d'un an sans attendre le prochain relevé. */
  async function flush() {
    const news = events;
    events = [];
    await archive.close(clock(), news).catch((e) => log.warn(`Journal non gardé : ${e.message}`));
  }

  function measure(index, now) {
    const sensors = [];
    const measured = {};
    for (const room of house.rooms) {
      const values = [];
      for (const item of itemsOf(house, room, 'sensor')) {
        const read = readTemperature(index, item.dev, now, config.sensor_hours);
        sensors.push({ id: item.id, dev: item.dev, room: room.name, ...read });
        if (read.state === 'ok') values.push(read.value);
      }
      if (values.length) measured[room.id] = values.reduce((a, b) => a + b, 0) / values.length;
    }
    return { sensors, measured };
  }

  /**
   * Lire tous les appareils coûte cher à Gladys. Entre deux lectures complètes, on ne demande que
   * ceux qui servent. Quand l'interface est ouverte, elle montre tout : on lit tout.
   */
  async function readDevices(client, now) {
    const used = new Set(
      [
        house.meter,
        config.sun_use !== 'off' && sunSource(house, choices.sun),
        house.wh.dev,
        ...Object.values(house.colors),
        ...Object.values(house.rates),
        ...house.tanks.map((t) => t.dev),
        ...house.items.map((i) => i.dev),
        // Mesures données par un autre appareil que le contacteur, et appareils seulement mesurés.
        ...Object.values(house.gauges),
        ...house.plugs.map((p) => p.dev),
      ]
        .concat(house.people.map((p) => p.ref))
        .filter(Boolean),
    );
    const mine = (whole?.devices ?? []).filter((d) =>
      d.features?.some((f) => used.has(f.selector)),
    );
    const selectors = mine.flatMap((d) => d.features.map((f) => f.selector));
    const enough =
      whole && now - whole.at < FULL && now - watched > MIN && selectors.join().length < 6000;
    if (!enough) {
      whole = { at: now, devices: await client.devices() };
      return whole.devices;
    }
    if (!selectors.length) return whole.devices;
    const found = new Map((await client.devices(selectors)).map((d) => [d.selector, d]));
    // Un appareil retiré de Gladys ne revient pas : la lecture complète tranche.
    if (mine.some((d) => !found.has(d.selector))) {
      whole = { at: now, devices: await client.devices() };
      return whole.devices;
    }
    whole.devices = whole.devices.map((d) => found.get(d.selector) ?? d);
    return whole.devices;
  }

  /** Une absence finie se décoche seule. Sans setHouse : il attendrait la fin de ce passage. */
  async function endTrip(home, now) {
    memory.inside = home ? (memory.inside ?? now) : null;
    if (!tripDone(house.abs, now, memory.inside)) return;
    house = { ...house, abs: { ...house.abs, on: false } };
    rev = Math.max(rev + 1, Date.now());
    previous.absence = null;
    note(now, 'absence', home ? 'Absence terminée : quelqu’un est rentré' : 'Absence terminée');
    await store.write('maison', house);
  }

  async function step(quick) {
    const now = clock();
    const client = reader(base, access.key, fetcher);
    if (!quick || !last || now - last.at >= FRESH) {
      const [devices, people] = await Promise.all([
        readDevices(client, now),
        client.users().catch(() => null),
      ]);
      last = { at: now, devices, people };
    }
    const { devices, people } = last;
    if (people) users = people;
    if (now - photos.at >= PHOTOS || now < photos.at) {
      photos.at = now; // un refus attend aussi son tour : la carte garde ses lettres
      client.photos().then(
        (list) => (photos.list = list),
        () => {},
      );
    }
    const index = indexDevices(devices, now, house.gauges);
    choices = index.choices;
    dayDevices(index, now);
    livePrices(index);
    await readContract(client, now);

    trackChanges(
      index,
      [
        house.wh.dev,
        ...house.tanks.map((t) => t.dev),
        ...house.items
          .filter((i) => ['heater', 'window', 'door'].includes(i.k))
          .flatMap((i) => [i.dev, index.features[i.dev]?.binary]),
      ],
      memory.changes,
    );
    const { sensors, measured } = measure(index, now);
    const unsure = new Set(); // pièces dont le capteur vient de revenir : rien n'y est appris
    for (const s of sensors)
      if (settling(memory.settling, s.id, s, now))
        unsure.add(
          house.rooms.find((r) => itemsOf(house, r, 'sensor').some((i) => i.id === s.id)).id,
        );
    const steady = Object.fromEntries(Object.entries(measured).filter(([id]) => !unsure.has(id)));
    const readings = {};
    for (const item of house.items) {
      if (item.k === 'heater' && item.dev && roomOf(house, item))
        readings[item.id] = guessIdle(readOne(index, item), item);
    }
    const tanks = tanksOf(house, config).map((tank) => ({
      ...tank,
      // Un chauffe-eau s'allume ou s'éteint : rien d'autre ne lui convient.
      reading: tank.dev && !index.features[tank.dev]?.drive ? readHeater(index, tank.dev) : null,
    }));
    if (config.control) {
      for (const i of house.items) trustPower(readings[i.id], memory.orders[i.dev]);
      for (const t of tanks) trustPower(t.reading, memory.orders[t.dev]);
    }
    const tankReadings = Object.fromEntries(
      tanks.filter((t) => t.reading).map((t) => [t.id, t.reading]),
    );
    const meterAt = index.features[house.meter]?.at ?? now;
    // Une lecture resservie vieillit toute seule : elle ne dit rien du compteur.
    if (house.meter && last.at === now)
      watchPace(memory.delay, { meter: index.features[house.meter]?.value ?? null, meterAt, now });
    const delay = meterDelay(config, memory.delay);
    const meter = house.meter ? readMeter(index, house.meter, now, delay) : null;
    const heatingNow = Object.fromEntries(
      house.rooms.map((room) => [
        room.id,
        itemsOf(house, room, 'heater').some(
          (i) =>
            readings[i.id]?.on && (readings[i.id].power ?? (readings[i.id].idle ? 0 : 50)) >= 50,
        ),
      ]),
    );
    const air = await outside(client, now);
    // Clims réversibles : la saison vaut pour toute la maison, jamais chaud et froid en même temps.
    const clims = house.items.filter((i) => readings[i.id]?.drive === 'ac').map((i) => i.id);
    const warmOut = followSeason(memory.season, {
      outside: air,
      inside: Object.values(measured),
      now,
    });
    const cooling =
      clims.length > 0 && (config.season === 'auto' ? warmOut : config.season === 'summer');
    const cooled = new Set(
      house.rooms
        .filter((r) => itemsOf(house, r, 'heater').some((i) => isCooling(readings[i.id], cooling)))
        .map((r) => r.id),
    );
    followLights(readings, now);
    const byStove = warmedByStove(house, (i) => readings[i.id]?.on);
    seenInside = measured;
    drops = Object.fromEntries(
      house.rooms.map((r) => [
        r.id,
        dropLimit(config, {
          tau: memory.cooling[r.id],
          inside: measured[r.id] ?? null,
          outside: air,
        }),
      ]),
    );
    const windows = readWindows({
      drops,
      house,
      index,
      // Une pièce que la clim refroidit chute vite, fenêtre fermée.
      measured: Object.fromEntries(Object.entries(steady).filter(([id]) => !cooled.has(id))),
      memory: memory.windows,
      config,
      heating: heatingNow,
      others: memory.others,
      // Température demandée au passage d'avant : celle de maintenant dépend des fenêtres.
      targets: Object.fromEntries(
        (live?.decision.heaters ?? []).flatMap((h) => h.rooms.map((id) => [id, h.target])),
      ),
      now,
    });
    const { doors, sensors: doorSensors } = readDoors({ house, index, now });
    const real = withDoors(house, doors);
    const airing = (room) => Boolean(windows.rooms[room.id]);
    clearTimeout(settle);
    if (windows.next !== null) {
      settle = setTimeout(() => observer.refresh(), windows.next - now + 50);
      settle.unref?.();
    }

    circuits = circuitsUsed({ ...readings, ...tankReadings });
    // Appareils seulement mesurés. Une mesure déjà comptée ailleurs ne l'est pas deux fois.
    plugs = {};
    for (const plug of house.plugs) {
      if (!plug.dev || plug.dev === house.meter || circuits[plug.dev]) continue;
      const reading = readPlug(index, plug.dev);
      if (!reading.known) continue;
      plugs[plug.id] = reading;
      circuits[plug.dev] = { ...reading, items: [plug.id] };
    }
    priceDays(now);
    countUse(memory.use, circuits, {
      ranges: cheapTime(),
      cost: costTime(),
      now,
      watts: (id) =>
        plugs[id]?.power ??
        (plugs[id] ? 0 : null) ??
        tanks.find((t) => t.id === id)?.config.wh_power ??
        powerOf(house.items.find((i) => i.id === id) ?? {}, memory.power),
    });
    // Compteur muet : rien n'est compté, et rien n'est inventé.
    countUse(
      memory.whole,
      meter === null ? {} : { [house.meter]: { on: true, power: meter, items: ['meter'] } },
      { ranges: cheapTime(), cost: costTime(), now },
    );
    fetchPast(client, index);

    // Apprentissage
    const warming = {};
    for (const [id, reading] of Object.entries(readings)) {
      warming[id] = trackPauses(memory.pauses, id, reading, now) && !isCooling(reading, cooling);
      learnPower(memory.power, id, reading, memory.powerSeen);
    }
    feelMonth(memory.months, { outside: air, now });
    if (now - summed >= 10 * MIN) {
      summed = now;
      for (const use of [memory.use, memory.whole])
        keepMonths(memory.months, use, { kept: KEPT, now });
    }
    await locate(client, now);
    if (air !== null) {
      // Moyenne d'une demi-journée environ : la nuit et le jour comptent tous les deux.
      const share = memory.air ? Math.min(1, (now - memory.air.at) / (12 * HOUR)) : 1;
      memory.air = { at: now, t: (memory.air?.t ?? air) * (1 - share) + air * share };
    }
    for (const { id, reading, config: own } of tanks) {
      if (!reading) continue;
      const water = id === 'wh' ? memory.water : (memory.waters[id] ??= {});
      const range = currentRange(own.ranges, now);
      if (range)
        water.heatBefore = Math.max(
          water.heatBefore ?? 0,
          lastHeat(memory.use.spans?.[reading.measure], range),
        );
      learnPower(memory.power, id, reading, memory.powerSeen);
      learnWater(water, reading, now);
      const before = water.surprise;
      water.surprise = followSurprise(before, { ranges: own.ranges, reading, water, now });
      if (before && !water.surprise)
        note(
          now,
          `i:${id}`,
          `${tanks.find((t) => t.id === id).name} : imprévu terminé, fonctionnement normal`,
        );
      trackWater(water, {
        ranges: own.ranges,
        plan: waterPlan({ config: own, house }),
        reading,
        outside: air,
        people: counted,
        sun: Boolean(reading.on && sunState.runs?.[id]),
        now,
      });
    }
    learnDelay(memory.delay, {
      circuits: circuitsOf({
        house,
        readings,
        tanks: tanks.map((t) => ({
          reading: t.reading,
          dev: t.dev,
          power: memory.power[t.id] ?? t.config.wh_power,
        })),
        learned: memory.power,
      }),
      meter,
      meterAt,
      now,
    });
    const temps = {};
    const pairs = [];
    // Le chauffage d'une pièce compte aussi pour l'estimation des autres : on les suit toutes d'abord.
    const heating = {};
    const heats = {};
    const powers = {};
    const chills = {};
    for (const room of house.rooms) {
      const heaters = itemsOf(house, room, 'heater');
      heating[room.id] = heaters.some((i) => warming[i.id]);
      memory.heat[room.id] = heatShare(memory.heat[room.id], heating[room.id], now);
      memory.chill[room.id] = chillShare(memory.chill[room.id], airing(room), now);
      chills[room.id] = memory.chill[room.id].v;
      if (!heaters.length) continue;
      heats[room.id] = memory.heat[room.id].v;
      powers[room.id] = heatPower(house, heaters, memory.power);
    }
    keepRuns(memory.runs, now);
    const others = {};
    for (const room of house.rooms) {
      const t = steady[room.id] ?? null;
      const before = Boolean(memory.others[room.id]?.since);
      others[room.id] = otherHeat(
        memory.others,
        room.id,
        {
          t,
          heating: heating[room.id],
          helped: neighbours(house, room).some(
            ({ room: r }) => (heats[r.id] ?? 0) > 0.2 && !others[r.id] && measured[r.id] > t,
          ),
          // Refermée, une pièce qui a chuté vite remonte seule : ce n'est pas un appoint.
          airing: airing(room) || (Boolean(windows.quick[room.id]) && !before),
          // Température demandée au passage d'avant.
          target: live?.decision.heaters.find((h) => h.rooms.includes(room.id))?.target ?? null,
        },
        now,
      );
      if (others[room.id] !== before)
        note(
          now,
          `o:${room.id}`,
          others[room.id]
            ? `${room.name} : chauffée par autre chose que son radiateur (appoint, sèche-linge, douche, soleil). Rien n’est appris en attendant`
            : `${room.name} : plus d’autre chaleur, l’apprentissage reprend`,
        );
    }
    // Ce que la pièce vaut pour apprendre : rien si la fenêtre est ouverte, si la pièce vient de chuter vite, ou si
    // autre chose la chauffe.
    const shower = Object.fromEntries(
      house.rooms.map((room) => {
        const known = itemsOf(house, room, 'sensor')
          .map((i) => index.features[i.dev]?.humidity ?? null)
          .filter((h) => h !== null);
        return [room.id, steamy(steam, room.id, known.length ? Math.max(...known) : null, now)];
      }),
    );
    const unusual = (room) =>
      airing(room) ||
      windows.quick[room.id] ||
      others[room.id] ||
      shower[room.id] ||
      cooled.has(room.id) ||
      byStove.has(room.id) ||
      unsure.has(room.id);
    // Un appoint dans une pièce voisine plus chaude passe par la porte : la chauffe d'ici paraîtrait trop rapide.
    const near = (room) =>
      neighbours(real, room).some(
        (n) =>
          (['open', 'passage', 'door'].includes(n.link) ||
            // La chaleur monte : le haut d'un escalier ne réchauffe pas le bas.
            (n.link === 'stairs' && room.l > n.room.l)) &&
          others[n.room.id] &&
          // Presque aussi chaude suffit : la pièce ne perd plus sa chaleur comme d'habitude.
          measured[n.room.id] > (measured[room.id] ?? Infinity) - 0.5,
      );
    const ignored = Object.fromEntries(
      house.rooms.map((r) => [r.id, ignoreNear(memory.nearby, r.id, near(r), now)]),
    );
    const spoiled = (room) => unusual(room) || ignored[room.id];
    for (const room of house.rooms) {
      const why = airing(room)
        ? 'fenetre'
        : others[room.id]
          ? 'chaleur'
          : shower[room.id]
            ? 'douche'
            : windows.quick[room.id]
              ? 'chute'
              : unsure.has(room.id)
                ? 'capteur'
                : spoiled(room)
                  ? 'voisine'
                  : null;
      trackBreak(memory.breaks, room.id, why, now, memory.others[room.id]?.since);
    }
    for (const room of house.rooms) {
      const heaters = itemsOf(house, room, 'heater');
      forgetStart(rateLog, memory, room.id, { spoiled: spoiled(room) && !unusual(room), now });
      if (heaters.length) {
        const climbed = trackClimb(
          memory.climbs,
          memory.climbing,
          room.id,
          {
            heating: heating[room.id],
            temperature: spoiled(room) ? null : (measured[room.id] ?? null),
            facts: {
              ...factsOf(room, { measured, heats, now }),
              power: heatPower(
                house,
                heaters.filter((i) => warming[i.id]),
                memory.power,
              ),
            },
          },
          now,
        );
        // Une chauffe ordinaire : les suivantes, près de l'appoint, peuvent attendre de nouveau.
        if (climbed && !near(room)) delete memory.nearby[room.id];
      }
      learnRate(
        memory.rates,
        memory.runs,
        room.id,
        {
          heating: heating[room.id],
          temperature: spoiled(room) ? null : (measured[room.id] ?? null),
        },
        now,
      );
      learnCoast(
        memory.coasts,
        memory.coasting,
        room.id,
        {
          heating: heating[room.id],
          temperature: spoiled(room) ? null : (measured[room.id] ?? null),
        },
        now,
      );
      // Une clim en froid : la même mesure, à l'envers.
      if (cooled.has(room.id) || memory.coolRuns[room.id])
        learnRate(
          memory.coolRates,
          memory.coolRuns,
          room.id,
          {
            heating: cooled.has(room.id) && !airing(room),
            temperature: measured[room.id] === undefined ? null : -measured[room.id],
          },
          now,
        );
      learnCooling(
        memory.cooling,
        memory.coolings,
        room.id,
        {
          // Une pièce ouverte sur celle-ci la réchauffe ou la refroidit : elle doit être au repos aussi.
          resting: [room, ...openTo(room)].every(
            // Même près d'un appoint habituel : il ralentit la baisse.
            (r) => !heating[r.id] && !unusual(r) && !near(r),
          ),
          temperature: measured[room.id] ?? null,
          outside: air,
        },
        now,
      );
      // Toutes les pièces, pas seulement les voisines : elles servent quand plusieurs capteurs se taisent.
      for (const other of house.rooms)
        if (other !== room && !spoiled(room) && !spoiled(other))
          pairs.push([room.id, other.id, doorBetween(doors, room.id, other.id)]);
      if (measured[room.id] !== undefined) temps[room.id] = { t: measured[room.id] };
      else {
        const own = sensors.filter((s) => s.room === room.name && s.days);
        const guess = estimate(real, room, {
          measured,
          offsets: agree(offsetsNow(memory.offsets.v, doors), true),
          heats,
          powers,
          chills,
          // Un appoint dans la pièce d'à côté ne dit rien de celle-ci, sauf si elles sont ouvertes l'une sur l'autre.
          airing: (r) => airing(r) || (others[r.id] && !openTo(room).includes(r)),
          outside: air,
          silentDays: own.length ? Math.min(...own.map((s) => s.days)) : 0,
        });
        // Un capteur peut manquer le temps d'une lecture : la dernière température connue sert encore un peu.
        const kept = lastTemps[room.id];
        temps[room.id] = guess
          ? { ...guess, estimated: true }
          : kept && now - kept.at < STILL
            ? { ...kept.temp, estimated: true, confidence: kept.temp.confidence ?? 30 }
            : { t: null };
        if (!guess) {
          // Pour comprendre après coup : ce que chaque pièce donnait à cet instant.
          if (!blanks.has(room.id))
            trace(now, `${room.name} : aucune température proche`, {
              rooms: house.rooms.map((r) => [
                r.name,
                measured[r.id] ?? null,
                airing(r) ? 1 : 0,
                others[r.id] ? 1 : 0,
              ]),
            });
          blanks.add(room.id);
          continue;
        }
      }
      blanks.delete(room.id);
      lastTemps[room.id] = { at: now, temp: temps[room.id] };
    }
    learnOffsets(memory.offsets, pairs, measured, now, heats);

    // Présence
    const atHome = people ? people.filter((u) => u.home).map((u) => u.selector) : null;
    const present = confirmPresence(
      readPeople(house.people, index, atHome, now),
      memory.presence,
      now,
      config.away_delay,
    );
    const home = present.some((p) => p.in);
    await endTrip(home || !present.length, now);
    if (present.length) learnPresence(memory.habits, home, now);
    const known = new Set(present.map((p) => p.id));
    for (const id of Object.keys(memory.people)) if (!known.has(id)) delete memory.people[id];
    counted = present.length ? present.filter((p) => p.in).length : null;
    const from = midnight(now);
    for (const p of present) {
      const habits = (memory.people[p.id] ??= {});
      fillDay(memory.presence[p.id], {
        habits,
        rows: archive.since(from),
        count: present.length,
        from,
        now,
      });
      learnPresence(habits, p.in, now);
    }
    memory.emptySince = home || !present.length ? null : (memory.emptySince ?? now);

    const byDev = Object.fromEntries(
      house.items.filter((i) => readings[i.id]).map((i) => [i.dev, readings[i.id]]),
    );
    for (const dev of followResets(memory.resets, byDev, now)) {
      previous[`r:${dev}`] = null;
      note(now, `r:${dev}`, `${namesOf(dev)} : le radiateur chauffe de nouveau après la coupure`);
    }
    // En commande, les durées minimales partent de l'état réel des contacteurs.
    if (config.control)
      memory.virtual = realStates({
        house,
        readings,
        orders: memory.orders,
        virtual: memory.virtual,
        now,
        resets: memory.resets,
      });
    speeds = speedsNow({ measured, heats, powers, now });
    followHands(readings, now);
    given = {
      house,
      config,
      people: present,
      temps,
      meter,
      meterAt,
      delay,
      lag: quickLag(memory.delay),
      balance: memory.balance,
      plugs,
      windows: windows.rooms,
      holds: memory.holds,
      readings,
      whReading: tankReadings.wh ?? null,
      tankReadings,
      now,
      habits: memory.habits,
      peopleHabits: memory.people,
      learned: { ...memory, rates: speeds },
      days: memory.days,
      outside: memory.air && now - memory.air.at < 24 * HOUR ? memory.air.t : null,
      tripLock: memory.trip,
      sign: costAt(config, memory.days, now, memory.former) === null ? null : tariff().money,
      early: memory.early,
      started: memory.started,
      doors,
      sun: config.sun_use === 'off' ? null : readSun(index, sunSource(house, choices.sun), now),
      sunState: config.sun_use === 'off' ? {} : sunState,
      virtual: memory.virtual,
      clims,
      cooling,
      lights: memory.lights,
      emptyHours: memory.emptySince ? (now - memory.emptySince) / HOUR : 0,
    };
    const wished = wishes;
    const decision = decide(given);
    memory.virtual = decision.virtual;
    memory.trip = decision.tripLock;
    memory.early = decision.ahead.early;
    memory.started = decision.started;
    memory.balance = decision.balance;
    sunState = decision.sunState;
    for (const tank of decision.waters) {
      const water = tank.id === 'wh' ? memory.water : memory.waters[tank.id];
      if (water) water.run = tank.on || tank.held ? (tank.run ?? null) : null;
    }
    for (const room of house.rooms) {
      const hold = memory.holds[room.id];
      if (!hold || !holdOver(hold, decision.rooms[room.id], now)) continue;
      delete memory.holds[room.id];
      previous[`t:${room.id}`] = null;
      note(now, `t:${room.id}`, `${room.name} : fin du changement à la main, réglage normal`);
    }

    if (config.control) rearm(decision, temps, readings, now);

    for (const item of house.items) {
      const reading = readings[item.id];
      const room = reading && roomOf(house, item);
      if (!room || reading.power !== null || house.items.find((i) => i.dev === item.dev) !== item)
        continue;
      const seen = temps[room.id];
      watchUnheated(memory.unheated, {
        dev: item.dev,
        on: reading.on === true && !reading.idle && !cooled.has(room.id),
        t: seen.estimated ? null : seen.t,
        closed: !windows.rooms[room.id]?.open,
        now,
      });
    }

    const faults = findFaults({
      house: {
        meter: house.meter,
        stops: house.stops,
        heaters: house.items
          .filter((i) => i.k === 'heater' && roomOf(house, i))
          .map((i) => ({
            ...i,
            room: roomOf(house, i).name,
            roomId: roomOf(house, i).id,
            eco: roomOf(house, i).t[1],
          })),
      },
      temps,
      sensors,
      openings: [...windows.sensors, ...doorSensors],
      leaks: config.door_mode === 'warn' ? decision.leaks : [],
      readings,
      meter,
      config,
      learned: memory,
      now,
    });
    if (dayLost(now))
      faults.push({
        key: 'tarif',
        text: `${CONTRACTS[config.contract].name} : ${config.contract === 'ejp' ? 'jour de pointe ou non, pas encore connu. Compté comme un jour normal' : 'couleur du jour pas encore connue. Comptée comme un jour bleu'}${config.days_mode === 'man' && !house.colors.today ? '. Choisis l’appareil qui la donne, page Réglages' : ''}`,
      });

    if (config.contract === 'gladys' && !deal)
      faults.push({
        key: 'contrat',
        text: memory.deal?.why
          ? `Contrat « ${memory.deal.name} » : ${memory.deal.why}. Thermopilote compte avec les heures creuses saisies à la main`
          : 'Aucun contrat d’électricité trouvé dans Gladys. Thermopilote compte avec les heures creuses saisies à la main',
      });

    if (config.control) faults.push(...(await command({ decision, meter, now, temps })));
    else memory.orders = {};

    if (config.alerts)
      for (const alert of newAlerts(memory.alerts, faults, now))
        try {
          await sendAlert(alertData(alert));
          memory.alerts[alert.key].sent = now;
        } catch (e) {
          log.warn(`Alerte non envoyée : ${e.message}`);
          break;
        }

    // Journal : seulement ce qui change
    note(now, 'mode', `Mode ${decision.mode} : ${decision.why}`);
    for (const { id, name, dev } of tanks) {
      const water = decision.waters.find((w) => w.id === id);
      if (dev)
        note(
          now,
          id === 'wh' ? 'eau' : `eau:${id}`,
          `${name} ${water.on ? 'à chauffer' : 'à laisser éteint'} : ${calm(water.why)}`,
        );
    }
    for (const room of house.rooms) {
      const own = decision.rooms[room.id];
      if (own.why === decision.why || !itemsOf(house, room, 'heater').length) continue;
      note(now, `m:${room.id}`, `${room.name} en ${own.mode} : ${own.why}`);
    }
    for (const room of house.rooms) {
      const w = windows.rooms[room.id];
      if (w) note(now, `f:${room.id}`, `${room.name} : ${w.why.toLowerCase()}`);
      else if (previous[`f:${room.id}`]) {
        note(now, `f:${room.id}`, `${room.name} : fenêtre refermée, chauffage de nouveau possible`);
        delete previous[`f:${room.id}`];
      }
    }
    for (const h of decision.heaters) {
      const names = house.rooms.filter((r) => h.rooms.includes(r.id)).map((r) => r.name);
      note(now, `h:${h.id}`, `${names.join(' et ')} : ${calm(h.state)}`);
    }
    const open = Object.fromEntries(faults.map((f) => [f.key, f.text]));
    for (const f of faults) {
      const text = `À vérifier. ${f.text}`;
      // Premier passage après un redémarrage : un défaut déjà écrit n'est pas nouveau.
      if (!passed && journal.some((j) => j.alert && j.text === text && now - j.at < 24 * HOUR))
        previous[`d:${f.key}`] = text;
      else note(now, `d:${f.key}`, text);
    }
    passed = true;
    for (const key of Object.keys(previous))
      if (key.startsWith('d:') && !(key.slice(2) in open)) delete previous[key];

    for (const room of house.rooms) {
      const points = (memory.history[room.id] ??= []);
      const t = temps[room.id].t;
      if (t !== null && now - (points.at(-1)?.[0] ?? 0) >= 5 * MIN)
        points.push([now, Math.round(t * 10) / 10]);
      while (points.length > HISTORY || points[0]?.[0] < now - 24 * HOUR) points.shift();
      // Consigne et fenêtre : seuls les changements sont gardés, plus celui d'avant les 24 h.
      const marks = (memory.marks[room.id] ??= []);
      const target = decision.heaters.find((h) => h.rooms.includes(room.id))?.target ?? null;
      const mark = [target, windows.rooms[room.id] ? 1 : 0];
      if (marks.at(-1)?.slice(1).join() !== mark.join()) marks.push([now, ...mark]);
      while (marks.length > HISTORY || marks[1]?.[0] < now - 24 * HOUR) marks.shift();
    }

    const health = {};
    for (const room of house.rooms) {
      const own = itemsOf(house, room, 'sensor').filter((i) => i.dev);
      const reads = own.map((i) => sensors.find((s) => s.id === i.id));
      const good = reads.findIndex((read) => read?.state === 'ok');
      const at = Math.max(0, good);
      const seen = index.features[own[at]?.dev]?.health ?? null;
      if (good >= 0) health[room.id] = seen;
      // Capteur muet : son dernier signal ne veut plus rien dire, sa dernière pile est gardée.
      else if (reads.length)
        health[room.id] = {
          battery: null,
          low: false,
          ...seen,
          signal: null,
          lost: reads[at]?.state === 'muet' ? silence(reads[at].days) : 'en panne',
        };
    }
    const damp = {};
    for (const room of house.rooms) {
      if (temps[room.id].t === null || temps[room.id].estimated) continue;
      const sensor = itemsOf(house, room, 'sensor').find((i) => index.features[i.dev]);
      damp[room.id] = index.features[sensor?.dev]?.humidity ?? null;
    }
    live = {
      at: last.at,
      temps,
      humidity: humidities(house, temps, damp),
      health,
      warming,
      sensors,
      windows: windows.rooms,
      // Pièces chauffées par autre chose que leur radiateur, avec l'heure où cela s'est vu.
      others: Object.fromEntries(
        house.rooms.filter((r) => others[r.id]).map((r) => [r.id, memory.others[r.id].since]),
      ),
      openings: [...windows.sensors, ...doorSensors],
      doors,
      people: present,
      plugs,
      clims: clims.length,
      decision,
      faults,
    };
    // Choisi pendant ce passage : le suivant enverra les ordres, mais les cartes le montrent déjà.
    if (wished !== wishes) redecide();
    if (now - saved >= 15 * MIN) await persist(now);
    // À part : un réglage changé enregistre aussi, et repousserait sinon le relevé.
    const slot = slotOf(now);
    if (slot !== quarter) {
      quarter = slot;
      memory.names = { ...namesIn(house, users), ...memory.names };
      const outside = memory.air && now - memory.air.at < HOUR ? memory.air.t : null;
      // Un an de relevés : utile, mais jamais au point d'arrêter le chauffage si le disque est plein.
      const news = events;
      events = [];
      await archive
        .add(now, rowOf({ live, outside, now }), news)
        .catch((e) => log.warn(`Relevé non gardé : ${e.message}`));
    }
  }

  /** Adresse locale de Gladys, relue une fois par heure. Une lecture ratée garde la précédente. */
  async function locate(client, now) {
    if (now - host.at < HOUR) return;
    host = { at: now, ip: await client.address().catch(() => host.ip) };
  }

  /** Température dehors, d'après la météo de Gladys, lue une fois par heure. Sans météo : null. */
  async function outside(client, now) {
    if (now - weather.at < HOUR) return weather.t;
    weather = { at: now, ...(await client.outside().catch(() => ({ t: null }))) };
    return weather.t;
  }

  /** Heures au petit prix, pour compter la consommation : pas les mêmes chaque jour avec certains contrats. */
  const cheapTime = () =>
    ['hc', 'super'].includes(config.contract)
      ? config.ranges
      : (t) => rateAt(config, memory.days, t).low;

  /** Le programme, refait toutes les 5 minutes et dès que quelque chose change. */
  function programmeOf() {
    if (!given || !live) return null;
    const { decision } = live;
    const key = JSON.stringify([
      Math.floor(given.now / (5 * MIN)),
      rev,
      config,
      decision.mode,
      live.people.map((p) => p.in),
      Object.values(decision.rooms).map((r) => [r.mode, r.usual, r.hold]),
      decision.waters.map((w) => w.on),
    ]);
    // Calculé à côté, par morceaux : ni la commande ni les cartes n'attendent. D'ici là, le précédent est donné.
    // Un réglage enregistré pendant ce calcul le rend inutile : il s'arrête, et le suivant part aussitôt. Gladys ne lit que
    // deux cartes à la fois : celles qui l'attendent retiendraient toutes les autres.
    if (key !== programmeNow.key && !preparing) {
      const asked = rev;
      const stale = () => rev !== asked;
      preparing = programmeBySlices(
        { ...given, house, config },
        archive.since(midnight(given.now) - HOUR),
        stale,
      )
        .catch((e) => {
          log.warn(`Programme du jour non calculé : ${e.message}`);
          return null;
        })
        .then((value) => {
          if (!stale()) programmeNow = { key, value };
          preparing = null;
        });
    }
    return programmeNow.value;
  }
  /** Attend que le programme suive les derniers changements. */
  async function settled() {
    for (let i = 0; i < 4; i += 1) {
      programmeOf();
      if (!preparing) return;
      await preparing;
    }
  }

  const costTime = () => (t) => costAt(config, memory.days, t, memory.former);
  /** Prix des jours déjà comptés. Un prix corrigé à la main recompte les jours gardés, pas un prix prévu. */
  let priced = -Infinity;
  function priceDays(now) {
    const signed = pricesSigned(config);
    const again = memory.priced !== signed;
    if (!again && now - priced < 10 * MIN) return;
    priced = now;
    for (const use of [memory.use, memory.whole])
      priceUse(use, {
        ranges: cheapTime(),
        cost: costTime(),
        again: again && memory.priced !== undefined,
      });
    memory.priced = signed;
  }

  /** Couleur Tempo ou jour EJP, lus seulement si ce contrat est choisi. Sans réponse, on réessaie. */
  let asked = -Infinity;
  const tariffDay = (now) => localDay(now - (config.contract === 'tempo' ? 6 : 1) * HOUR);
  const nextDay = (day) => localDay(new Date(`${day}T12:00`).getTime() + 24 * HOUR);
  const sameSource = (kind) => {
    const source = `${kind} ${config.days_mode}`;
    if (memory.daysOf === source) return;
    Object.assign(memory, { daysOf: source, days: {} });
    asked = -Infinity;
  };
  /** La même chose d'après les appareils choisis dans l'interface. */
  function dayDevices(index, now) {
    const kind = CONTRACTS[config.contract].days;
    if (!kind || config.days_mode !== 'man') return;
    sameSource(kind);
    const { today, tomorrow } = house.colors;
    const found = daysFrom(
      kind,
      { today: index.features[today], tomorrow: index.features[tomorrow] },
      now,
      house.says,
    );
    memory.days = keepDays({ ...memory.days, ...found }, now);
    // Un mot que Thermopilote ne comprend pas : l'interface demande à quoi il correspond.
    unread = Object.values(house.colors)
      .map((ref) => index.features[ref])
      .filter((f) => f && sayOf(f) && !dayFrom(kind, f, house.says))
      .map(sayOf)
      .filter((w) => !/inconnu|unknown|pas encore|attente/.test(w));
  }
  /** Prix donnés par des appareils : ils passent avant ceux saisis. */
  function livePrices(index) {
    config.live = null;
    config.money = null;
    if (config.price_mode !== 'dev') return;
    const live = {};
    for (const key of Object.keys(CONTRACTS[config.contract].prices)) {
      const feature = index.features[house.rates[key]];
      const value = Number(feature?.value);
      if (!feature || !(value > 0 && value <= 10)) continue;
      live[key] = value;
      config.money = MONEY[feature.unit] ?? null;
    }
    config.live = live;
  }
  /**
   * Contrat connu de Gladys. Lu même quand un autre est choisi ici, pour le proposer. Une lecture ratée
   * garde le contrat d'avant ; le chauffage n'attend jamais cette réponse pour décider.
   */
  let dealAt = -Infinity;
  let dealOf = null;
  async function readContract(client, now) {
    const own = config.contract === 'gladys';
    const wanted = `${house.deal} ${own}`;
    if (wanted !== dealOf || now - dealAt >= (own ? 30 * MIN : 3 * HOUR)) {
      dealAt = now;
      dealOf = wanted;
      try {
        memory.deal = await readDeal(client.deals, { meter: house.deal, now });
        deal = null;
      } catch (e) {
        log.warn(`Contrat d’électricité de Gladys pas lu : ${e.message}`);
      }
    }
    if (!own) return;
    deal ??= makeDeal(memory.deal);
    if (deal) return applyDeal(now);
    // Contrat retiré de Gladys ou illisible : retour aux heures saisies.
    config.deal = null;
    config.shownRanges = null;
    config.ranges = config.waterRanges = parseRanges(config.off_peak);
  }
  function applyDeal(now) {
    if (config.contract !== 'gladys' || !deal) return;
    config.deal = deal;
    config.money = deal.currency;
    // Aucune heure creuse chaque jour (prix réduit le week-end seulement) : celles saisies servent à l'eau.
    const ranges = deal.ranges(now);
    config.shownRanges = ranges;
    config.ranges = ranges.length ? ranges : parseRanges(config.off_peak);
    config.waterRanges = config.ranges;
  }
  let deal = null;
  let unread = [];
  /** Calendrier du même nom dans Gladys : il évite d'aller sur internet. */
  async function gladysDays(kind, now) {
    if (!access) return {};
    const { deals } = reader(base, access.key, fetcher);
    const list = await deals.calendars();
    if (!list.some((c) => c.key === kind && c.granularity === 'day')) return {};
    return daysOfCalendar(kind, await deals.entries(kind, now - 48 * HOUR, now + 48 * HOUR));
  }
  async function readDays(now) {
    const kind = CONTRACTS[config.contract].days;
    if (!kind) return;
    sameSource(kind);
    if (config.days_mode === 'man') return;
    const today = localDay(now);
    const complete = memory.days[today] && memory.days[nextDay(today)];
    if (now - asked < (complete ? 3 * HOUR : 20 * MIN)) return;
    asked = now;
    const source = memory.daysOf;
    try {
      const own = await gladysDays(kind, now).catch(() => ({}));
      const found = own[today] ? own : { ...own, ...(await fetchDays(kind, fetcher)) };
      if (memory.daysOf === source) memory.days = keepDays({ ...memory.days, ...found }, now);
    } catch (e) {
      log.warn(`${CONTRACTS[config.contract].name} : calendrier pas lu, ${e.message}`);
    }
  }
  const dayLost = (now) =>
    Boolean(CONTRACTS[config.contract].days) &&
    // Avant 6 h, c'est encore la nuit du jour Tempo d'avant : le petit prix, quelle que soit la couleur.
    !(config.contract === 'tempo' && new Date(now).getHours() < 6) &&
    !memory.days?.[tariffDay(now)];

  /** Les nouveaux prix deviennent ceux du contrat le jour venu. */
  let moving = false;
  async function movePrices(now) {
    const next = parseNext(config.next_prices, config.contract);
    if (!next || moving || localDay(now) < next.from) return;
    moving = true;
    try {
      const before = pricesOf({ ...config, next_prices: '' }, now);
      const former = before.typed
        ? { until: next.from, contract: config.contract, prices: before.prices }
        : null;
      // Retenu avant d'enregistrer : les jours passés gardent leur ancien prix.
      memory.former = former;
      memory.priced = pricesSigned({ ...config, ...next.prices });
      await saveConfig({ ...next.prices, next_prices: '' });
      note(now, 'prix', `Nouveaux prix de l’électricité appliqués, prévus le ${next.from}`);
    } catch (e) {
      log.warn(`Nouveaux prix pas enregistrés : ${e.message}`);
    } finally {
      moving = false;
    }
  }

  /** Pièces, chauffe-eau et compteur général, pour le bilan du mois. */
  const monthParts = () => [
    ...house.rooms.map((r) => ({
      id: r.id,
      heats: true,
      circuits,
      ids: itemsOf(house, r, 'heater').map((i) => i.id),
    })),
    ...['wh', ...TANKS, ...shownPlugs(house).map((p) => p.id)].map((id) => ({
      id,
      heats: false,
      circuits,
      ids: [id],
    })),
    ...(house.meter
      ? [{ id: 'whole', whole: true, circuits: { [house.meter]: { items: ['m'] } }, ids: ['m'] }]
      : []),
  ];

  /** Contrat et prix, pour l'interface. */
  function tariff() {
    const now = clock();
    const day = tariffDay(now);
    return {
      name: CONTRACTS[config.contract].name,
      order: Object.keys(CONTRACTS[config.contract].prices),
      money: MONEYS[config.money ?? config.currency] ?? config.money,
      live: config.live ?? null,
      unread: config.days_mode === 'man' ? unread : [],
      // Contrat connu de Gladys : proposé, ou suivi si c'est celui choisi.
      deal: memory.deal?.name
        ? {
            name: memory.deal.name,
            why: memory.deal.why,
            meters: memory.deal.meters,
            ...(config.contract === 'gladys' && deal
              ? {
                  market: deal.market,
                  tiers: deal.tiers,
                  today: deal.day(now),
                  tomorrow: deal.day(new Date(now).setHours(36, 0, 0, 0)),
                }
              : {}),
          }
        : null,
      ...pricesOf(config, now),
      next: parseNext(config.next_prices, config.contract),
      days: CONTRACTS[config.contract].days
        ? { today: memory.days?.[day] ?? null, tomorrow: memory.days?.[nextDay(day)] ?? null }
        : null,
    };
  }

  /** Ce qui influence la chauffe d'une pièce en ce moment. Une mesure absente : null. */
  function factsOf(room, { measured, heats, now }) {
    const own = measured[room.id] ?? null;
    const near = neighbours(house, room).map((n) => n.room.id);
    const average = (list) =>
      list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : null;
    const around = average(near.map((id) => measured[id]).filter((t) => t != null));
    return {
      recent: memory.rates[room.id] ?? null,
      out: weather.t,
      near: own === null || around === null ? null : around - own,
      nearHeat: average(near.map((id) => heats[id]).filter((v) => v != null)),
      walls: heats[room.id] ?? 0,
      sun: weather.t === null ? null : sunAt(weather, now),
      wind: weather.wind ?? null,
      humid: weather.humid ?? null,
      people: counted,
      hour: hourOf(now),
      season: seasonOf(now),
    };
  }
  /** Ce que les montées gardées permettent de prévoir. Refait seulement après une nouvelle montée. */
  function studyOf(id) {
    const climbs = memory.climbs[id] ?? [];
    const mark = `${climbs.length} ${climbs.at(-1)?.[0]}`;
    if (studies[id]?.mark !== mark) studies[id] = { mark, study: studyClimbs(climbs) };
    return studies[id].study;
  }
  /** Vitesse de chauffe de chaque pièce dans les conditions du moment. Sans prévision sûre : la moyenne récente. */
  function speedsNow({ measured, heats, powers, now }) {
    const speeds = { ...memory.rates };
    for (const room of house.rooms) {
      const t = measured[room.id];
      if (t == null || !powers[room.id] || memory.rates[room.id] === undefined) continue;
      const facts = {
        ...factsOf(room, { measured, heats, now }),
        power: powers[room.id],
        inside: (t + Math.max(t, room.t[0])) / 2,
      };
      speeds[room.id] = climbSpeed(studyOf(room.id), facts);
    }
    return speeds;
  }

  const openTo = (room) =>
    neighbours(house, room)
      .filter((n) => n.link === 'open')
      .map((n) => n.room);

  /** Un an de chauffes d'une pièce, pour l'écran. Erreurs en minutes par °C. */
  function yearOf(id) {
    const { count, used, before, after } = studyOf(id);
    const round = (v) => (v === null ? null : Math.round(v));
    return {
      count,
      needs: ENOUGH,
      used: used.map((key) => FACTORS[key]),
      before: round(before),
      after: round(after),
      now: used.length ? (speeds[id] ?? null) : null,
    };
  }

  /** Pourquoi le refroidissement d'une pièce n'est pas encore appris, en quelques mots. */
  function coolingWait(room, sensors) {
    if (memory.cooling[room.id]) return null;
    if (!sensors.length) return 'Il faut un capteur de température';
    if (sensors.every((s) => s.state !== 'ok')) return 'Capteur muet';
    if (weather.t === null) return 'Il faut la météo dans Gladys';
    const done = cooledHours(memory.coolings[room.id]);
    if (done >= COOL_HOURS) return 'En cours : la température baisse encore trop peu';
    const others = openTo(room).map((r) => r.name);
    const where = others.length ? `, ici et dans ${others.join(' et ')} en même temps` : '';
    return done >= 1 / 12
      ? `En cours : ${lasting(Math.floor(done * 12) / 12)} sur ${COOL_HOURS} h sans chauffer, en plusieurs fois`
      : `Il faut ${COOL_HOURS} h sans chauffer, en plusieurs fois${where}`;
  }

  /**
   * Ce que chaque pièce a appris, pour l'onglet « Apprentissage ». `from` dit d'où vient chaque valeur :
   * 'learned' (apprise), 'default' (pas encore apprise) ou 'man' (choisie à la main).
   */
  /** Type de chauffage et ce qu'il change : [type, durée minimale, arrêt avant la cible]. */
  function paceShown(room, heaters) {
    if (!heaters.length) return {};
    const coast = memory.coasts[room.id] ?? null;
    const ofAir = (i) => live?.decision.heaters.find((h) => h.id === i.id)?.drive === 'ac';
    const items = heaters.map((i) => (ofAir(i) ? { ...i, ty: 'clim' } : i));
    const pace = paceOf(items, config, coast);
    return {
      types: [...new Set(items.map((i) => i.ty))],
      cut: pace.band ? null : pace.cut,
      coast: coast && { ...coast, sure: coast.n >= SEEN },
      least: pace.on,
    };
  }
  function lessons() {
    const gaps = agree(memory.offsets.v ?? {});
    return house.rooms.map((room) => {
      const own = (live?.sensors ?? []).filter((s) => s.room === room.name);
      const heaters = itemsOf(house, room, 'heater');
      const rate = room.rm === 'man' ? room.rv : memory.rates[room.id];
      const measured = heaters.some((i) => i.pm !== 'man' && memory.power[i.id]);
      const origin = (man, known) => (man ? 'man' : known ? 'learned' : 'default');
      const lesson = lessonOf(house, room, gaps);
      return {
        id: room.id,
        sensor: own.some((s) => s.state === 'ok') ? 'ok' : own.length ? 'mute' : 'none',
        heated: heaters.length > 0,
        ...lesson,
        days: lesson.count / 144,
        pause: memory.breaks[room.id] ?? null,
        // Sans radiateur, tout ce qui chauffe la pièce est surveillé aussi.
        extra: watchOf(memory.others[room.id], clock()),
        trust: trustOf(lesson.count),
        rate: rate ?? startRate(heaters),
        ...paceShown(room, heaters),
        cools: memory.cooling[room.id] ? 10 / memory.cooling[room.id] : null,
        coolWait: coolingWait(room, own),
        year: heaters.length && own.length ? yearOf(room.id) : null,
        power: heatPower(house, heaters, memory.power),
        drop: openings(house, room).length ? (drops[room.id] ?? dropLimit(config)) : null,
        from: {
          rate: origin(room.rm === 'man', rate),
          power: origin(heaters.length && heaters.every((i) => i.pm === 'man'), measured),
          drop: origin(
            config.window_drop_mode === 'man',
            memory.cooling[room.id] && seenInside[room.id] != null,
          ),
        },
      };
    });
  }

  /** Envoie les ordres du moment, arrêts d'abord. Au premier échec, le prochain passage réessaie. */
  const namesOf = (dev) =>
    [
      ...new Set(
        house.items
          .filter((i) => i.k === 'heater' && i.dev === dev)
          .map((i) => roomOf(house, i)?.name)
          .filter(Boolean),
      ),
    ].join(' et ') || 'Chauffage';

  /** Température changée sur le thermostat lui-même : comme avec + et −, jusqu'au prochain changement de mode. */
  function followHands(readings, now) {
    if (!config.control) return;
    for (const item of house.items) {
      const reading = readings[item.id];
      const order = memory.orders[item.dev];
      const room = ['target', 'ac'].includes(reading?.drive) && roomOf(house, item);
      const own = room && live?.decision.rooms[room.id];
      if (!own || !reading.on || !order?.ok || !order.want || isSet(reading.raw, order.set))
        continue;
      const [low, high] = rangeOf(own);
      if (reading.setAt <= order.at || reading.raw < low || reading.raw > high || !holdable(own))
        continue;
      // Une clim passée de chaud à froid peut reprendre la température qu'elle gardait pour ce mode.
      if (order.mode != null && reading.acMode !== order.mode) continue;
      order.set = reading.raw;
      memory.holds[room.id] = newHold({ t: reading.raw, hours: null }, own, now);
      previous[`t:${room.id}`] = null;
      note(
        now,
        `t:${room.id}`,
        `${room.name} : ${orderText('target', memory.holds[room.id].t)} choisis sur le thermostat, jusqu’au prochain changement de mode`,
      );
    }
  }

  const readOne = (index, item) => {
    const reading = readHeater(index, item.dev);
    // L'électricité d'une vanne ou d'un poêle ne dit rien de sa chaleur.
    const power = isFree(item) ? { power: null } : {};
    return { ...reading, ...power, on: allowed(reading, item, memory.orders[item.dev]) };
  };

  /** Allumages des poêles sur 24 h : ils s'usent à chacun. */
  function followLights(readings, now) {
    const stoves = house.items.filter((i) => i.ty === 'poele' && readings[i.id]);
    for (const dev of Object.keys(memory.lights))
      if (!stoves.some((i) => i.dev === dev)) delete memory.lights[dev];
    for (const item of stoves) {
      const { on } = readings[item.id];
      const own = (memory.lights[item.dev] ??= { on: null, list: [] });
      own.list = own.list.filter((t) => now - t < 24 * HOUR);
      // Un réglage changé pendant qu'il chauffe n'est pas un allumage.
      if (on === true && own.on === false) own.list.push(now);
      own.on = on ?? own.on;
    }
  }

  /** Se règle seul et ne dit pas s'il chauffe : au-dessus de sa température, il attend. */
  function guessIdle(reading, item) {
    if (!isSoft(reading, item) || reading.power !== null || reading.idle !== undefined)
      return reading;
    // Une clim ou un poêle est éteint quand la pièce est bien : allumé, il chauffe.
    if (reading.drive === 'ac' || item.ty === 'poele') return reading;
    const t = live?.temps[roomOf(house, item).id]?.t ?? null;
    const aim =
      reading.drive === 'target'
        ? reading.raw
        : (live?.decision.heaters.find((h) => h.ids.includes(item.id))?.target ?? null);
    return t === null || aim === null ? reading : { ...reading, idle: t >= aim };
  }

  /** Radiateur allumé mais en défaut : le courant est coupé un instant, avant les ordres du passage. */
  function rearm(decision, temps, readings, now) {
    for (const h of decision.heaters) {
      const dev = house.items.find((i) => i.id === h.id)?.dev;
      // Un fil pilote ou un thermostat ne coupe pas le courant.
      if (!dev || h.forced || h.drive || h.free) continue;
      const rule = ruleOf(house, dev);
      const room = house.rooms.find((r) => r.id === h.room);
      const need =
        h.on &&
        needsReset({
          state: memory.resets[dev],
          rule,
          reading: readings[h.id],
          zero: memory.pauses[h.id]?.zero,
          temp: temps[h.room],
          target: h.target,
          eco: room.t[1],
          now,
        });
      if (need) {
        const { minutes } = rule;
        const { tries } = cutPower(memory.resets, dev, { minutes, now, t: temps[h.room].t });
        previous[`r:${dev}`] = null;
        note(
          now,
          `r:${dev}`,
          `${namesOf(dev)} : allumé à 0 W depuis 30 min, courant coupé ${minutes} min pour le réarmer (essai ${tries} sur ${rule.tries})`,
        );
      }
      const { cut } = memory.resets[dev] ?? {};
      if (!cut) continue;
      h.on = false;
      h.state = 'Courant coupé un instant pour réarmer le radiateur';
      clearTimeout(resume);
      resume = setTimeout(() => observer.refresh(), cut.minutes * MIN + 2e3);
      resume.unref?.();
    }
  }

  async function command({ decision, meter, now, temps }) {
    const { send, waits, faults } = planOrders({
      house,
      config,
      decision,
      meter,
      orders: memory.orders,
      readAt: last.at,
      now,
    });
    for (const h of decision.heaters) if (waits[h.id]) h.state = waits[h.id];
    for (const w of decision.waters) if (waits[w.id]) w.wait = waits[w.id];
    for (const { dev, id, name, on, again, ...order } of send) {
      // Un arrêt forcé vient peut-être d'être demandé pendant ce passage.
      if (on && house.stops[dev]) continue;
      try {
        for (const [selector, value] of messagesOf({ dev, on, ...order }))
          await sendValue(base, access.key, selector, value, fetcher);
      } catch (e) {
        if (e.status === 401) throw e;
        faults.push({ key: `envoi:${id}`, text: `${name} : ordre non envoyé. ${e.message}` });
        // Gladys ne répond plus : inutile d'attendre pour chaque appareil.
        if (e.status === 0) break;
        continue;
      }
      if (!again) {
        previous[`o:${id}`] = null;
        note(now, `o:${id}`, `Commande : ${name} ${orderWords({ on, ...order })}`);
        // Les chiffres de l'instant : avec eux, le fichier d'aide dit pourquoi.
        const own = [...decision.heaters, ...decision.waters].find((x) => x.id === id);
        const one = own?.rooms?.[0];
        events.at(-1).push({
          why: own?.state ?? own?.why ?? null,
          t: temps[one]?.t != null ? Math.round(temps[one].t * 100) / 100 : null,
          aim: own?.target ?? null,
          meter: Number.isFinite(decision.power?.meter) ? Math.round(decision.power.meter) : null,
          max: config.max_power,
          limit: decision.power ? Math.round(decision.power.limit) : null,
          free: Number.isFinite(decision.power?.guess) ? Math.round(decision.power.guess) : null,
        });
      }
    }
    if (send.length && !recheck) {
      recheck = setTimeout(() => {
        recheck = null;
        observer.refresh();
      }, AGAIN);
      recheck.unref?.();
    }
    return faults;
  }

  /** Mesures dont Gladys garde un historique : puissance de chaque contacteur. */
  const readable = () => Object.keys(circuits).filter((key) => circuits[key].power !== null);
  /** Pièces dont la vitesse de chauffe se relit : un capteur et une puissance mesurée. */
  const replayed = (index, keys) =>
    house.rooms.flatMap((room) => {
      const sensor = itemsOf(house, room, 'sensor').find((i) => i.dev && index.features[i.dev]);
      const ids = itemsOf(house, room, 'heater').map((i) => i.id);
      const power = keys.find((key) => circuits[key].items.some((id) => ids.includes(id)));
      return sensor && power ? [{ room, sensor: sensor.dev, power }] : [];
    });

  /**
   * Relit l'historique par petits morceaux, sans jamais retarder les décisions : une lecture à la fois, puis une pause
   * aussi longue. Une mesure qui ne répond pas est retentée plus tard, et n'arrête pas les autres.
   */
  function fetchPast(client, index) {
    if (reread) return;
    const end = Date.now() + READING;
    const attempt = async (name, go, giveUp) => {
      const miss = tries.get(name);
      if (miss && clock() < miss.next) return false;
      const start = Date.now();
      try {
        await go();
        tries.delete(name);
      } catch (e) {
        const n = (miss?.n ?? 0) + 1;
        tries.set(name, { n, next: clock() + Math.min(HOUR, MIN * 2 ** (n - 1)) });
        log.warn(`Historique non relu : ${e.message}`);
        // Une demi-journée sans réponse : ce qui est compté ici s'affiche quand même.
        if (n >= 15) giveUp?.();
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(2e3, Date.now() - start)));
      return Date.now() < end;
    };
    reread = (async () => {
      const keys = readable();
      const source = (key) => ({
        now: clock(),
        read: client.states,
        factor: index.features[key]?.unit === 'kilowatt' ? 1000 : 1,
      });
      const priced = () => ({ ranges: cheapTime(), cost: costTime() });
      for (const key of keys)
        if (!memory.use.spansRead?.[key])
          await attempt(`s:${key}`, () => readSpans(memory.use, key, source(key)));
      for (const room of house.rooms)
        if (!memory.filled[room.id])
          await attempt(`f:${room.id}`, () => fillHistory(client, index, room));
      // Un jour de chaque à la fois, le plus récent d'abord : aujourd'hui est juste partout en quelques secondes.
      const sources = [
        ...(house.meter ? [[memory.whole, house.meter]] : []),
        ...keys.map((k) => [memory.use, k]),
      ];
      for (let more = true; more;) {
        more = false;
        for (const [use, key] of sources)
          if (use.past[key]?.left)
            more =
              (await attempt(
                `u:${key}`,
                () => readPast(use, key, { ...priced(), ...source(key) }),
                () => Object.assign(use.past[key], { left: 0, no: true }),
              )) || more;
        if (Date.now() >= end) break;
      }
      for (const { room, sensor, power } of replayed(index, keys)) {
        const past = (memory.replay[room.id] ??= {
          left: REPLAYED,
          at: clock(),
          sum: { rise: 0, hours: 0 },
        });
        while (
          past.left > 0 &&
          memory.replay[room.id] === past &&
          (await attempt(`r:${room.id}`, () =>
            replayDay(client, room.id, past, sensor, source(power), power),
          ))
        );
      }
    })()
      .catch((e) => log.warn(`Historique non relu : ${e.message}`))
      .finally(() => {
        reread = null;
        const { busy } = comeback(index);
        if (busy) memory.back = null;
        else if (memory.back === null) memory.back = clock();
      });
  }

  /** Où en est la lecture des historiques, appareil par appareil. */
  function comeback(index) {
    const keys = readable();
    const nameOf = (key) => {
      const ids = circuits[key].items;
      const tank = tanksOf(house, config).find((t) => ids.includes(t.id));
      const rooms = house.rooms.filter((r) =>
        itemsOf(house, r, 'heater').some((i) => ids.includes(i.id)),
      );
      const plug = house.plugs.find((p) => ids.includes(p.id));
      return (tank ?? plug)?.name ?? (rooms.map((r) => r.name).join(' et ') || 'Un appareil');
    };
    const late = (name) => (tries.get(name)?.n ?? 0) >= 3;
    return progressOf([
      ...house.rooms
        .filter((r) => itemsOf(house, r, 'sensor').some((i) => i.dev && index.features[i.dev]))
        .map((r) => ({
          group: 'curves',
          name: `température (${r.name})`,
          total: 1,
          left: memory.filled[r.id] ? 0 : 1,
          wait: late(`f:${r.id}`),
        })),
      ...[
        ...keys.map((k) => ['use', k, `consommation (${nameOf(k)})`, memory.use]),
        ...(house.meter ? [['whole', house.meter, 'total de la maison', memory.whole]] : []),
      ].map(([group, key, name, use]) => ({
        group,
        name,
        total: PAST,
        left: use.past[key]?.left ?? PAST,
        no: use.past[key]?.no,
        wait: late(`u:${key}`),
      })),
      ...replayed(index, keys).map(({ room }) => ({
        group: 'speed',
        name: `vitesse de chauffe (${room.name})`,
        total: REPLAYED,
        left: memory.replay[room.id]?.left ?? REPLAYED,
        wait: late(`r:${room.id}`),
      })),
    ]);
  }

  /** Complète une seule fois la courbe de température avec les dernières 24 h gardées par Gladys. */
  async function fillHistory(client, index, room) {
    if (memory.filled[room.id]) return;
    const sensor = itemsOf(house, room, 'sensor').find((i) => i.dev && index.features[i.dev]);
    if (!sensor) return;
    let states = [];
    try {
      states = await client.states(sensor.dev, 1440, 0);
    } catch (error) {
      if (![400, 403, 404, 422].includes(error.status)) throw error;
    }
    const past = [];
    for (const state of states) {
      const [at, t] = [new Date(state.created_at).getTime(), Number(state.value)];
      if (!Number.isFinite(at) || !Number.isFinite(t)) continue;
      if (at - (past.at(-1)?.[0] ?? 0) >= 5 * MIN) past.push([at, Math.round(t * 10) / 10]);
    }
    memory.history[room.id] = mixPoints(memory.history[room.id] ?? [], past, clock());
    memory.filled[room.id] = true;
  }

  /** Un jour d'historique d'une pièce, du plus ancien au plus récent, pour connaître sa vitesse. */
  async function replayDay(client, id, past, sensor, { factor }, power) {
    const offset = Math.round((clock() - past.at) / MIN) + (past.left - 1) * 1440;
    const read = async (key, by = 1) =>
      (await client.states(key, 1440, offset))
        .map((s) => [new Date(s.created_at).getTime(), Number(s.value) * by])
        .filter(([at, value]) => Number.isFinite(at) && Number.isFinite(value));
    try {
      const [temps, powers] = [await read(sensor), await read(power, factor)];
      if (memory.replay[id] !== past) return; // repris d'un fichier pendant la lecture
      const full = circuits[power]?.items.map((i) => memory.power[i]).find(Boolean);
      const top = Math.max(50, ...powers.map(([, watts]) => watts));
      replayRate(past.sum, temps, powers, full ?? top);
      past.left -= 1;
    } catch (error) {
      // Pas d'historique pour cet appareil : inutile d'insister. Sinon, on réessaiera.
      if (![400, 403, 404, 422].includes(error.status)) throw error;
      past.left = 0;
    }
    const found = rateOf(past.sum);
    if (past.left || found === null) return;
    memory.rates[id] = memory.rates[id] === undefined ? found : (memory.rates[id] + found) / 2;
    note(
      clock(),
      `v:${id}`,
      `${house.rooms.find((r) => r.id === id)?.name} : chauffe d’environ ${String(Math.round(found * 10) / 10).replace('.', ',')} °C par heure, d’après l’historique de Gladys`,
    );
  }

  /** Oublie ce qui a été appris sur une pièce ou un appareil qui n'est plus sur le plan. */
  function forgetGone() {
    const ids = new Set([...house.rooms, ...house.items, ...house.tanks].map((o) => o.id));
    for (const group of [
      'power',
      'powerSeen',
      'pauses',
      'holds',
      'rates',
      'cooling',
      'runs',
      'others',
      'nearby',
      'settling',
      'coolings',
      'coasts',
      'coasting',
      'coolRates',
      'coolRuns',
      'climbs',
      'climbing',
      'replay',
      'filled',
      'virtual',
      'windows',
      'history',
      'marks',
    ]) {
      for (const id of Object.keys(memory[group]))
        if (id !== 'wh' && !ids.has(id)) delete memory[group][id];
    }
    for (const id of Object.keys(memory.waters)) if (!ids.has(id)) delete memory.waters[id];
  }

  /** Remplace le plan, les réglages et ce qui est appris. Les réglages d'abord : ils peuvent couper la commande. */
  async function swap(next) {
    await saveConfig(next.config);
    while (running) await running;
    // Un oubli d'avant parle d'un autre apprentissage : il ne peut plus être annulé.
    if (forgot) await store.write('avant-oubli', (forgot = null));
    house = normalizeHouse({ ...next.house, stops: house.stops });
    const { water, waters } = memory;
    memory = { ...memory, ...next.learned, home: memory.home };
    if (next.learned) {
      memory.water = keepDay(water, memory.water, clock());
      for (const id of Object.keys(memory.waters))
        memory.waters[id] = keepDay(waters[id], memory.waters[id], clock());
    }
    // Les mesures en cours parlent de l'ancien plan.
    if (!next.same) memory.holds = {};
    Object.assign(memory, {
      ...{ runs: {}, coolings: {}, climbing: {}, others: {}, virtual: {} },
      ...{ coasting: {}, coolRuns: {} },
    });
    if (next.suite && mergeSuite(memory, next.suite, { at: next.shown.at ?? 0, now: clock() }))
      // Nouvelle installation : un arrêt forcé d'avant reste un arrêt forcé.
      house = normalizeHouse({ ...house, stops: { ...next.house.stops, ...house.stops } });
    // Une vitesse reprise de cette maison est déjà apprise : la relire dans Gladys la compterait deux fois.
    if (next.same)
      for (const id of Object.keys(next.learned?.rates ?? {}))
        memory.replay[id] = { left: 0, at: clock(), sum: { rise: 0, hours: 0 } };
    forgetGone();
    rev = Math.max(rev + 1, Date.now());
    fresh = false;
    await refresh(true);
    if (failed) throw failed;
    observer.snapshot();
    await Promise.all([store.write('maison', house), persist()]);
  }

  /** Tout ce qui aide à comprendre un problème, lu puis écrit sans gêner les décisions. */
  async function writeFileOf(own, version, { kind, names, parts }) {
    const now = clock();
    const want = (part) => !parts || parts.includes(part);
    const {
      home: id,
      house: plan,
      config: settings,
      learned: taught,
      past: memories,
      state: suite,
      ...top
    } = observer.exportSettings(version);
    const sheet = {
      ...top,
      home: id,
      ...(want('house') ? { house: plan, config: settings } : {}),
      ...(want('learned') ? { learned: taught, state: suite } : {}),
      ...(want('past') ? { past: memories } : {}),
    };
    const { rows, events: kept } =
      want('journal') || want('year') ? await archive.year(now) : { rows: [], events: [] };
    const lines = [...kept, ...events];
    const past = {
      // Les premières lignes viennent du journal court : il existait avant celui d'un an.
      ...(want('journal')
        ? {
            journal: [
              ...journal
                .filter((j) => j.at < (lines[0]?.[0] ?? Infinity))
                .reverse()
                .map((j) => [j.at, j.text]),
              ...lines,
            ],
          }
        : {}),
      ...(want('year') ? { year: rows } : {}),
    };
    if (kind !== 'probleme') {
      own.what = 'write';
      return pour({ ...sheet, ...past });
    }
    const used = new Set(refsOf(house));
    const { features } = indexDevices(last?.devices, clock(), house.gauges);
    const all = (last?.devices ?? []).flatMap((d) => (d.features ?? []).map((f) => [d, f]));
    const kinds = Object.fromEntries(all.map(([, f]) => [f.selector, f.category]));
    const types = Object.fromEntries(all.map(([, f]) => [f.selector, f.type]));
    const keys = [
      ...new Set([...used].flatMap((r) => (features[r] ? [r, features[r].power] : []))),
    ].filter(Boolean);
    // Compteur et puissances d'abord : ce sont elles qui expliquent une coupure.
    keys.sort((a, b) => (types[b] === 'power') - (types[a] === 'power'));
    const client = access && last && want('gladys') ? reader(base, access.key, fetcher) : null;
    const gladys = client
      ? await readGladys({
          client,
          keys,
          now,
          binary: (key) => ['binary', 'push'].includes(types[key]),
          steps: (done, total) => Object.assign(own, { done, total }),
        })
      : { values: {}, cut: {}, missing: [], seconds: 0 };
    own.what = 'write';
    const host =
      access &&
      (await reader(base, access.key, fetcher)
        .machine()
        .catch(() => null));
    const learned = new Set([...Object.keys(learnedOf(memory)), ...PAST_PARTS]);
    const { names: old, lost: _lost, home: _home, ...rest } = memory;
    const file = {
      ...sheet,
      use: 'probleme',
      about: {
        ...host,
        thermopilote: version,
        versions: memory.versions ?? [],
        node: process.version,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        read: {
          journal:
            '[heure, texte, détail]. Détail d’un ordre : t température, aim visée, meter consommation de la maison en W, max puissance de la maison en W, limit la même moins la marge, free puissance encore libre en W',
          year: 'Un relevé tous les quarts d’heure. rooms : [température, estimée 1 ou mesurée 0, visée]',
          gladys:
            'values : [heure, valeur] ou [heure, moyenne, minimum, maximum]. Deux jours complets, puis jusqu’à 7 jours en détail, 60 jours par heure et un an par jour. cut : ce qui a été réduit ou coupé. missing : appareils pas lus',
        },
        absent:
          'Messages de Gladys et des autres intégrations, réseau, nom de la machine, mots de passe, clés, position',
      },
      linked: Boolean(access),
      error,
      live,
      devices: all
        .filter(([, f]) => used.has(f.selector))
        .map(([, f]) => ({
          selector: f.selector,
          category: f.category,
          type: f.type,
          unit: f.unit ?? null,
          value: f.last_value ?? null,
          at: f.last_value_changed ?? null,
        })),
      // Les noms d'avant servent seulement à masquer : jamais dans un fichier masqué.
      state: {
        ...Object.fromEntries(Object.entries(rest).filter(([k]) => !learned.has(k))),
        ...(names ? { names: old } : {}),
      },
      ...past,
      ...(want('gladys') ? { gladys } : {}),
    };
    if (names) return pour(file);
    const refs = {};
    for (const ref of [
      ...used,
      ...keys,
      ...Object.keys(memory.use.past),
      ...all.flatMap(([d, f]) => [f.selector, d.selector]),
      ...users.map((u) => u.selector),
      ...(memory.deal?.meters ?? []).map((m) => m.ref),
    ])
      if (typeof ref === 'string' && ref) refs[ref] ??= `appareil-${Object.keys(refs).length + 1}`;
    // Le nom d'un appareil contient souvent celui d'une personne ou d'une pièce.
    const words = {};
    for (const [d, f] of all)
      if (/[\s_\d-]/.test(d.name ?? '') && d.name.length > 4) words[d.name] = refs[f.selector];
    return pour(unnamed(file), masker({ ...words, ...namesIn(house, users), ...old }, refs, kinds));
  }

  async function persist(now = clock()) {
    saved = now;
    // Une semaine de journal, un mois pour les défauts.
    journal = journal
      .filter((j) => now - j.at < (j.alert ? JOURNAL.alerts : JOURNAL.days))
      .slice(0, JOURNAL.most);
    await Promise.all([store.write('memoire', memory), store.write('journal', journal)]);
  }

  /**
   * Un seul passage à la fois ; une panne de Gladys garde la dernière photo et son heure.
   * `quick` : après un réglage changé ici, la dernière lecture suffit, la réponse est immédiate.
   */
  /** Refait la décision avec ce qui vient d'être choisi, sans rien relire ni commander. */
  function redecide() {
    if (!live || !given) return;
    try {
      const decision = decide({ ...given, holds: memory.holds, now: clock() });
      live = { ...live, decision };
    } catch (e) {
      log.warn(`Décision pas refaite tout de suite : ${e.message}`);
    }
  }
  /**
   * Après un choix fait à la main. Sur une carte (`soon`), la réponse part tout de suite : la décision est déjà à jour,
   * et les ordres suivent sans faire attendre l'écran. Plusieurs choix rapprochés ne font qu'un passage.
   */
  async function follow(soon, now) {
    wishes += 1;
    if (!soon) {
      await persist(now);
      if (running) await running;
      await refresh(true);
      return;
    }
    redecide();
    following ??= (async () => {
      await null;
      if (running) await running;
      following = null;
      await refresh(true);
      await persist();
    })().catch((e) => log.warn(`Choix pas encore enregistré : ${e.message}`));
  }
  let joining = Promise.resolve();
  async function join(created) {
    const old = access;
    last = whole = null;
    access = created;
    await store.write('acces', access);
    if (old) await revokeKey(base, old, fetcher).catch(() => {});
    await refresh();
  }
  function refresh(quick = false) {
    running ??= (async () => {
      // Rend la main d'abord : sinon un passage sans clé finirait avant d'être noté dans running.
      await null;
      try {
        if (!access) return;
        const before = last;
        failed = null;
        await step(quick);
        if (last !== before) error = null;
      } catch (e) {
        if (e.status === undefined) failed = e;
        error =
          e.status === 401 ? 'La clé d’accès est refusée : relie Gladys de nouveau.' : e.message;
        log.warn(`Lecture de Gladys impossible : ${e.message}`);
      } finally {
        running = null;
        // Sans attendre : enregistrer un réglage relance un passage.
        movePrices(clock());
        readDays(clock());
        for (const listener of listeners) listener();
      }
    })();
    return running;
  }

  const observer = {
    async load() {
      const own = await store.read('maison', null);
      fresh = own === null;
      house = normalizeHouse(own ?? {});
      access = await store.read('acces', null);
      memory = { ...memory, ...(await store.read('memoire', {})) };
      memory.home ??= randomUUID();
      if (!memory.calmed) {
        for (const id of Object.keys(memory.rates))
          memory.rates[id] = calmRate(memory.rates[id], memory.climbs[id]?.length ?? 0);
        memory.calmed = true;
      }
      journal = await store.read('journal', []);
      before = (await store.read('avant-import', null)) ?? null;
      forgot = (await store.read('avant-oubli', null)) ?? null;
    },
    refresh,
    /**
     * Regarde seulement les capteurs de fenêtre et le compteur, entre deux lectures : Gladys ne prévient pas quand
     * un appareil d'une autre intégration change. Une fenêtre qui bouge, ou une nouvelle valeur du compteur
     * au-dessus de la limite, lance une vraie lecture.
     */
    async peek() {
      const used = [
        ...new Set(
          house.items
            .filter(
              (i) =>
                i.dev &&
                !i.shut &&
                (i.k === 'window' || (i.k === 'door' && !doorRooms(house, i).length)),
            )
            .map((i) => i.dev),
        ),
      ];
      // Le compteur ne sert ici qu'à couper : sans chauffage allumé par Thermopilote, rien à faire.
      const meter = config.control && live?.decision.heaters.some((h) => h.on) ? house.meter : null;
      if (!access || !(used.length || meter) || peeking || running) return;
      peeking = true;
      try {
        const { features } = indexDevices(
          await reader(base, access.key, fetcher).devices([...used, ...(meter ? [meter] : [])]),
        );
        const moved = used.some(
          (dev) =>
            features[dev] && memory.changes[dev] && features[dev].value !== memory.changes[dev].v,
        );
        // Une lecture déjà en route a pu commencer avant le mouvement : on la laisse finir.
        const now = clock();
        const watts = meter ? readMeter({ features }, meter, now) : null;
        const over =
          watts !== null && watts > config.max_power - config.margin && features[meter].at > overAt;
        if (over) overAt = features[meter].at;
        if (moved || over) {
          await running;
          await refresh();
        }
      } catch {
        // Gladys ne répond pas : la lecture suivante le dira.
      } finally {
        peeking = false;
      }
    },
    persist,
    /** Au démarrage : retrouve le plan dans la copie de Gladys, mais jamais par-dessus un plan d'ici. */
    async restore(text) {
      const found = readCopy(text);
      copied = {
        at: found?.at ?? 0,
        plan: found ? JSON.stringify(found.house) : '',
        tried: 0,
      };
      if (!fresh || !found) return false;
      fresh = false;
      house = normalizeHouse(found.house);
      memory = { ...memory, ...found.learned };
      rev = Math.max(rev + 1, clock());
      const day = new Date(found.at).toLocaleDateString('fr-FR');
      note(clock(), 'copie', `Plan, appareils et réglages retrouvés dans la copie du ${day}`);
      await Promise.all([store.write('maison', house), persist()]);
      return true;
    },
    /** Les réglages et tout ce qui est appris, à garder ou à remettre ici ou ailleurs. */
    exportSettings: (version) =>
      makeExport({
        at: clock(),
        version,
        home: memory.home,
        house,
        config,
        memory,
        devices: last?.devices,
      }),
    /**
     * Prépare un fichier : les réglages, l'apprentissage, le journal et les relevés. `kind` « probleme » : en plus,
     * les décisions du moment et un an de mesures de Gladys. Une seule préparation à la fois. Les noms sont remplacés, sauf si `names`.
     */
    startExport(version, { kind, names, parts }) {
      if (job?.state === 'busy') return observer.exportState;
      clearTimeout(job?.timer);
      const own = (job = { state: 'busy', kind, names, parts, what: 'gladys', done: 0, total: 0 });
      writeFileOf(own, version, { kind, names, parts })
        .then((chunks) => {
          const size = chunks.reduce((sum, c) => sum + Buffer.byteLength(c), 0);
          Object.assign(own, { state: 'ready', chunks, size });
        })
        .catch((e) => {
          log.error(`Fichier d'aide non préparé : ${e.message}`);
          Object.assign(own, {
            state: 'failed',
            error: 'Le fichier n’a pas pu être préparé. Réessaie',
          });
        })
        .finally(() => {
          // Plusieurs mégaoctets : pas gardés plus longtemps que nécessaire.
          own.timer = setTimeout(() => job === own && (job = null), 10 * MIN);
          own.timer.unref?.();
        });
      return observer.exportState;
    },
    get exportState() {
      if (!job) return { state: 'none' };
      const { state, kind, names, parts, what, done, total, size, error: why } = job;
      return { state, kind, names, parts, what, done, total, size, error: why };
    },
    /** Le texte du fichier prêt, par morceaux, ou null. */
    get exported() {
      return job?.state === 'ready' ? job.chunks : null;
    },
    /** Une erreur technique, à retrouver plus tard dans le fichier d'aide. */
    log,
    /** Démarrage et mises à jour : la première question quand quelque chose a changé. */
    async started(version) {
      const old = memory.versions?.at(-1)?.[1];
      trace(clock(), `Thermopilote démarré, version ${version}`);
      if (old === version) return;
      memory.versions = [...(memory.versions ?? []), [clock(), version]].slice(-50);
      if (house.rooms.length)
        note(
          clock(),
          'version',
          `Thermopilote mis à jour${old ? ` de ${old}` : ''} vers ${version}`,
        );
    },
    async close() {
      trace(clock(), 'Thermopilote arrêté');
      await persist();
      await flush();
    },
    /** Ce qui était en place avant le dernier import, s'il peut encore revenir. */
    get undo() {
      return before && { at: before.at };
    },
    /** Lit un fichier exporté. Sans `apply`, dit seulement ce qui va changer. */
    async importFile(raw, options = {}) {
      if (!options.apply) return observer.readImport(raw, options);
      if (importing) throw Object.assign(new Error('Un import est déjà en cours'), { status: 409 });
      importing = { done: 0, total: 3 };
      try {
        return await observer.readImport(raw, options);
      } finally {
        importing = null;
      }
    },
    /** Avancement de l'import en cours, en pourcentage, ou null. */
    get importState() {
      return importing && { percent: Math.floor((100 * importing.done) / importing.total) };
    },
    async readImport(raw, { apply = false, control = false, labels } = {}) {
      if (!last) throw Object.assign(new Error('Relie d’abord Gladys'), { status: 409 });
      const known = new Set(last.devices.flatMap((d) => (d.features ?? []).map((f) => f.selector)));
      for (const u of users) known.add(u.selector);
      const marks = allMarks(last.devices);
      const next = readExport(raw, {
        known,
        home: [memory.home, ...(memory.homes ?? [])],
        house,
        config,
        marks,
        labels,
        control,
        now: clock(),
      });
      // Deux Thermopilote qui commandent les mêmes appareils se contrediraient.
      next.shown.twin = new Set(last.devices.filter(isOwn).map((d) => d.external_id)).size > 1;
      if (!apply) return next.shown;
      const past = raw.masked ? { rows: [], events: [] } : readLines(raw, clock());
      const stamp = clock();
      const own = { at: stamp, house, config: sharedConfig(config), learned: learnedOf(memory) };
      const old = structuredClone(memory);
      await store.write('avant-import', own);
      try {
        await swap(next);
      } catch (e) {
        log.warn(`Import refusé : ${e.message}`);
        memory = old;
        await swap(own);
        throw Object.assign(new Error('Import impossible. Rien n’a changé'), { status: 400 });
      }
      before = own;
      previous.import = null;
      // Cette maison a pu changer de numéro en réinstallant : ses anciens fichiers restent les siens.
      if (next.same && typeof raw.home === 'string' && raw.home !== memory.home)
        memory.homes = [...new Set([raw.home.slice(0, 60), ...(memory.homes ?? [])])].slice(0, 20);
      if (next.past) {
        const own = new Set(readable());
        mergePast(memory, next.past, {
          now: clock(),
          rooms: house.rooms.map((r) => r.id),
          meter: house.meter,
          // Un contacteur pas encore lu : on se fie à ce que Gladys avait donné dans le fichier.
          read: (key) =>
            circuits[key]
              ? own.has(key)
              : Boolean(next.past.use?.past[key]?.at ?? next.past.use?.past[key]?.step),
        });
        memory.back = null;
      }
      importing.done = 1;
      // Les lignes d'ici d'abord, pour ne pas les compter deux fois.
      await flush();
      // Après les réglages : un disque plein ne doit pas défaire un import réussi.
      next.shown.added = await archive
        .merge(stamp, past, stamp, (done, total) => {
          Object.assign(importing, { done: 1 + done, total: 2 + total });
        })
        .catch((e) => {
          log.warn(`Journal et relevés non repris : ${e.message}`);
          return { rows: 0, events: 0, failed: true };
        });
      // Un défaut déjà écrit dans le fichier, et toujours là, n'est pas écrit une deuxième fois.
      const told = new Set(past.events.map(([, words]) => words));
      journal = journal.filter((j) => !(j.alert && j.at >= stamp && told.has(j.text)));
      const seen = new Set(journal.map((j) => `${j.at} ${j.text}`));
      journal.push(
        ...past.events
          .filter(([t, words, more]) => !more.x && !seen.has(`${t} ${words}`))
          .map(([at, words]) => ({
            at,
            text: words,
            i: stamp,
            ...(words.startsWith('À vérifier.') ? { alert: true } : {}),
          })),
      );
      journal.sort((a, b) => b.at - a.at);
      note(clock(), 'import', 'Réglages et apprentissage importés d’un fichier');
      await persist();
      return next.shown;
    },
    async undoImport() {
      if (!before) throw Object.assign(new Error('Rien à annuler'), { status: 409 });
      const { at: stamp } = before;
      await swap(before);
      before = null;
      journal = journal.filter((j) => j.i !== stamp);
      await archive
        .remove(clock(), stamp)
        .catch((e) => log.warn(`Relevés importés non retirés : ${e.message}`));
      await store.write('avant-import', null);
      previous.import = null;
      note(clock(), 'import', 'Import annulé : réglages et apprentissage d’avant remis');
      await persist();
    },
    /** Recommence un apprentissage : voir `forget`. Le dernier peut être annulé. */
    async relearn({ what, id = '' }) {
      while (running) await running;
      const now = clock();
      const tanks = tanksOf(house, config);
      const places = {
        rooms: house.rooms.map((room) => ({
          id: room.id,
          heaters: itemsOf(house, room, 'heater').map((i) => i.id),
          sensors: itemsOf(house, room, 'sensor')
            .filter((i) => i.dev)
            .map((i) => ({ id: i.id, t: lastTemps[room.id]?.temp.t ?? 0 })),
        })),
        people: house.people.map((p) => p.id),
        tanks: tanks.map((t) => t.id),
      };
      const kept = forget(memory, { what, id }, places, now);
      if (!kept) throw Object.assign(new Error('Introuvable. Recharge la page'), { status: 400 });
      for (const key of Object.keys(rateLog)) delete rateLog[key];
      const named = [...house.rooms, ...house.people, ...tanks].find((o) => o.id === id)?.name;
      const label = {
        sensor: `${named}, capteur déplacé`,
        heater: `${named}, chauffage changé`,
        room: `${named}, toute la pièce`,
        person: `habitudes de ${named}`,
        habits: 'habitudes de toute la maison',
        water: named,
        all: 'toute la maison',
      }[what];
      forgot = structuredClone({ at: now, what, id, label, kept });
      await store.write('avant-oubli', forgot);
      previous.relearn = null;
      note(now, 'relearn', `Apprentissage recommencé : ${label}`);
      await persist(now);
      await refresh(true);
      return label;
    },
    /** Remet ce que le dernier oubli avait effacé. */
    async undoRelearn() {
      while (running) await running;
      const now = clock();
      if (!forgot || now - forgot.at > UNDO)
        throw Object.assign(new Error('Rien à annuler'), { status: 409 });
      const { kept, label } = forgot;
      forgot = null;
      remember(memory, kept);
      // Une pièce retirée depuis ne revient pas.
      forgetGone();
      for (const key of Object.keys(rateLog)) delete rateLog[key];
      await store.write('avant-oubli', null);
      previous.relearn = null;
      note(now, 'relearn', `Apprentissage d’avant remis : ${label}`);
      await persist(now);
      await refresh(true);
      return label;
    },
    /** Copie à garder dans Gladys : dès que le plan change, sinon une fois par jour. */
    async backUp(save) {
      const now = clock();
      if (!copied || !house.rooms.length || now - copied.tried < MIN) return;
      const plan = JSON.stringify(house);
      if (plan === copied.plan && now - copied.at < DAY) return;
      copied.tried = now;
      await save(makeCopy(now, house, memory));
      copied = { at: now, plan, tried: now };
    },
    onChange: (listener) => listeners.add(listener),
    async setConfig(raw) {
      const old = config;
      const next = normalizeConfig(raw);
      if (configured) for (const line of changesOf(old, next)) trace(clock(), `Réglage : ${line}`);
      configured = true;
      config = normalizeConfig(raw);
      applyDeal(clock());
      // Un passage déjà lancé a pu décider avec l'ancien réglage.
      if (running) await running;
      await refresh(true);
    },
    saveConfig,
    /** L'interface est ouverte : les listes d'appareils doivent être à jour. */
    watch() {
      watched = clock();
    },
    /**
     * Trace dans le journal ce que la page Configuration de Gladys vient de changer. Actualisée,
     * cette page montre des valeurs par défaut (défaut de Gladys) : les enregistrer efface tout.
     * On garde donc les réglages perdus, pour proposer de les remettre.
     */
    noteConfig(before, labels) {
      const show = (v) => (v === true ? 'oui' : v === false ? 'non' : v === '' ? 'aucune' : v);
      for (const [key, { label, options = {} }] of Object.entries(labels)) {
        const [a, b] = [before[key], config[key]];
        if (a === b) continue;
        const name = (v) => options[v] ?? show(v);
        previous.config = null;
        note(clock(), 'config', `Changé dans Gladys. ${label} : ${name(a)} → ${name(b)}`);
      }
      const plain = normalizeConfig();
      const own = Object.keys(labels).filter((k) => before[k] !== plain[k]);
      const lost = own.filter((k) => config[k] === plain[k]);
      // Tout effacé, ou presque : un réglage gardé ou recoché à la main n'empêche pas de proposer les autres.
      if (
        !lost.length ||
        (lost.length < own.length && (lost.length < 3 || lost.length * 2 <= own.length))
      )
        return null;
      // Effacés avec d'autres réglages, ces deux-là reviennent tout de suite : sans eux, le chauffage
      // resterait figé, ou repartirait en été.
      const vital = lost.filter((k) => ['control', 'summer'].includes(k));
      const back = lost.length > vital.length ? vital : [];
      memory.lost = {
        at: clock(),
        values: Object.fromEntries(lost.map((k) => [k, before[k]])),
        lines: lost.map((k) => {
          const { label, options = {} } = labels[k];
          return `${label} : ${options[before[k]] ?? show(before[k])}`;
        }),
      };
      return back.length
        ? saveConfig(Object.fromEntries(back.map((k) => [k, before[k]]))).then(() => persist())
        : persist();
    },
    /** Remet les réglages perdus, ou oublie la proposition. */
    async settleLost(back) {
      const { lost } = memory;
      if (lost && back) await saveConfig(lost.values);
      memory.lost = null;
      await persist();
    },
    async setHouse(raw, from, by = null) {
      // La même page peut enregistrer de nouveau avant d'avoir reçu la réponse précédente.
      if (from !== undefined && from !== rev && !(by && by === writer)) {
        const text =
          'Le plan a changé ailleurs. La dernière version est affichée : refais ta modification';
        throw Object.assign(new Error(text), { status: 409 });
      }
      writer = by;
      // La place d'une pièce sur les cartes est tenue ici : une page ouverte avant ne la change pas.
      const old = house;
      const places = new Map(house.rooms.map((r) => [r.id, r.place]));
      house = normalizeHouse({
        ...raw,
        rooms: Array.isArray(raw?.rooms)
          ? raw.rooms.map((r) => ({ ...r, place: places.get(r?.id) ?? '' }))
          : [],
        // Un arrêt forcé ne change que par setStop : une page ouverte avant ne peut pas le lever.
        stops: house.stops,
      });
      house.words = learnWords(house.rooms, house.words);
      rev = Math.max(rev + 1, Date.now());
      for (const line of changesOf(old, house)) trace(clock(), `Réglage : ${line}`);
      forgetGone();
      fresh = false;
      await store.write('maison', house);
      // Le passage en cours utilise peut-être l'ancienne maison : on en refait un complet.
      if (running) await running;
      await refresh(true);
      return house;
    },
    /**
     * Arrêt forcé (maintenance) d'un chauffage, de tous ceux d'une pièce, ou d'un chauffe-eau. Il est
     * tenu par contacteur, passe avant tout le reste, et dure jusqu'à ce que quelqu'un le lève.
     */
    async setStop(id, on) {
      const refuse = (text) => Object.assign(new Error(text), { status: 400 });
      const room = house.rooms.find((r) => r.id === id);
      const tank = tanksOf(house, config).find((t) => t.id === id);
      const items = room
        ? itemsOf(house, room, 'heater')
        : house.items.filter((i) => i.id === id && i.k === 'heater');
      const devs = [...new Set((tank ? [tank] : items).map((i) => i.dev).filter(Boolean))];
      if (!devs.length) throw refuse('Aucun contacteur choisi pour cet appareil');
      const now = clock();
      const stops = { ...house.stops };
      for (const dev of devs) {
        if (!on) delete stops[dev];
        else stops[dev] ??= now;
      }
      house = { ...house, stops };
      // Tous ceux du même contacteur sont concernés : on les nomme.
      const all = house.items.filter((i) => i.k === 'heater' && devs.includes(i.dev));
      const names = tank
        ? tank.name
        : [...new Set(all.map((i) => roomOf(house, i)?.name ?? 'hors des pièces'))].join(' et ');
      const count = all.length > 1 ? ` (${all.length} chauffages)` : '';
      note(
        now,
        `a:${devs.join()}`,
        `${names}${count} : ${on ? 'arrêt forcé' : 'arrêt forcé levé'}`,
      );
      await store.write('maison', house);
      if (running) await running;
      await refresh(true);
      if (!on) return `${names}${count} : de nouveau géré par Thermopilote`;
      return `${names}${count} : arrêt forcé. ${
        config.control
          ? 'L’ordre d’arrêt est envoyé'
          : 'La commande des appareils est décochée : éteins-le aussi toi-même'
      }. Coupe le disjoncteur avant toute intervention.`;
    },
    /** Signaler un imprévu pour un chauffe-eau, ou l'annuler sans `kind`. */
    async setSurprise(id, kind = null) {
      const refuse = (text) => Object.assign(new Error(text), { status: 400 });
      const tank = tanksOf(house, config).find((t) => t.id === id);
      if (!tank?.dev) throw refuse('Aucun contacteur choisi pour ce chauffe-eau');
      if (house.stops?.[tank.dev]) throw refuse('Ce chauffe-eau est en arrêt forcé');
      const now = clock();
      const water = id === 'wh' ? memory.water : (memory.waters[id] ??= {});
      const { ranges } = tank.config;
      let text = 'imprévu annulé, fonctionnement normal';
      if (!kind) water.surprise = null;
      else {
        try {
          water.surprise = newSurprise(kind, {
            ranges,
            hours: waterHours(tank.config, water),
            now,
          });
        } catch (e) {
          throw refuse(e.message);
        }
        text = surpriseText(water.surprise, ranges, now);
      }
      note(now, `i:${id}`, `${tank.name} : ${text}`);
      await persist(now);
      if (running) await running;
      await refresh(true);
      return text;
    },
    /** Réarmer tout de suite : coupe puis remet le courant du contacteur de ce chauffage. */
    async rearm(id) {
      const refuse = (text) => Object.assign(new Error(text), { status: 400 });
      const item = house.items.find((i) => i.id === id && i.k === 'heater');
      if (!item?.dev) throw refuse('Aucun contacteur choisi pour ce chauffage');
      if (!config.control) throw refuse('La commande des appareils est décochée');
      if (house.stops[item.dev]) throw refuse('Ce chauffage est en arrêt forcé');
      const minutes = item.rsm;
      if (running) await running;
      const { heaters = [] } = live?.decision ?? {};
      const own = heaters.find((h) => h.ids.includes(id));
      if (own?.drive) throw refuse('Cet appareil ne coupe pas le courant du radiateur');
      if (!own?.real) throw refuse('Ce chauffage est déjà éteint : rien à couper');
      const now = clock();
      cutPower(memory.resets, item.dev, { minutes, now, counted: false });
      previous[`r:${item.dev}`] = null;
      const names = namesOf(item.dev);
      note(now, `r:${item.dev}`, `${names} : courant coupé ${minutes} min, demandé à la main`);
      await refresh(true);
      return `${names} : courant coupé ${minutes} min, puis remis si la pièce a besoin de chauffer`;
    },
    /**
     * Change le mode d'une pièce : pendant quelques heures, jusqu'au prochain changement, ou pour de
     * bon. `mode` vaut 'auto' pour revenir au fonctionnement habituel.
     */
    async setMode(id, { mode, how, hours, soon = false }) {
      const refuse = (text) => Object.assign(new Error(text), { status: 400 });
      const room = house.rooms.find((r) => r.id === id);
      const own = live?.decision.rooms[id];
      if (!room || !own) throw refuse('Pièce inconnue, ou pas encore de décision');
      if (mode === 'auto' && !(how === 'always' && room.fix))
        return observer.setTemperature(id, { how: 'normal', soon });
      if (mode !== 'auto' && mode !== 'Arrêt' && !MODES.includes(mode))
        throw refuse('Mode inconnu');
      const now = clock();
      if (how === 'always') {
        const fix = mode === 'auto' ? '' : mode;
        if (!FIXED.includes(fix)) throw refuse(`Choisis une durée pour le mode ${mode}`);
        delete memory.holds[id];
        const said = fix
          ? `reste en ${fix} quand quelqu’un est là`
          : 'suit de nouveau les activités';
        previous[`t:${id}`] = null;
        note(now, `t:${id}`, `${room.name} : ${said}`);
        await observer.setHouse({
          ...house,
          rooms: house.rooms.map((r) => (r.id === id ? { ...r, fix } : r)),
        });
        return `${room.name} ${said}`;
      }
      if (!holdable(own)) throw refuse('Personne n’est là : le mode Absence passe devant');
      if (how !== 'hours' && how !== 'change') throw refuse('Durée inconnue');
      const t = mode === 'Arrêt' ? null : usualTarget(room, { ...own, mode, t: null });
      try {
        const hold = newHold(
          { t: t ?? rangeOf(own)[0], hours: how === 'hours' ? Number(hours) : null },
          own,
          now,
        );
        memory.holds[id] = { ...hold, t, mode };
      } catch (e) {
        throw refuse(e.message);
      }
      const text = `${mode} ${untilText(memory.holds[id].until, now)}`;
      previous[`t:${id}`] = null;
      note(now, `t:${id}`, `${room.name} : ${text}`);
      await follow(soon, now);
      return text;
    },
    /**
     * Température demandée en ce moment, même si le calcul qui la prend en compte n'est pas fini : deux appuis
     * rapprochés s'ajoutent. null à l'arrêt.
     */
    wantedNow(id) {
      const own = live?.decision.rooms[id];
      const hold = memory.holds[id];
      if (!own) return null;
      return hold && !holdOver(hold, own, clock()) ? hold.t : own.usual;
    },
    /**
     * Change la température d'une pièce : `how` vaut 'hours' (pendant `hours`), 'change' (jusqu'au
     * prochain changement de mode), 'always' (pour de bon) ou 'normal' (annule).
     */
    async setTemperature(id, { t, how, hours, soon = false }) {
      const refuse = (text) => Object.assign(new Error(text), { status: 400 });
      const room = house.rooms.find((r) => r.id === id);
      const own = live?.decision.rooms[id];
      if (!room || !own) throw refuse('Pièce inconnue, ou pas encore de décision');
      const now = clock();
      let text = 'retour au réglage normal';
      if (how === 'normal') delete memory.holds[id];
      else {
        const warm = `${String(t).replace('.', ',')} °C`;
        if (how === 'always') {
          let changed;
          try {
            changed = forGood(house, id, own, t);
          } catch (e) {
            throw refuse(e.message);
          }
          if (own.mode === 'Arrêt') throw refuse('Le chauffage est sur Arrêt');
          delete memory.holds[id];
          text = `${warm} pour de bon en ${own.t != null ? ACTIVITIES[own.act].label : own.mode}`;
          previous[`t:${id}`] = null;
          note(now, `t:${id}`, `${room.name} : ${text}`);
          await persist(now);
          await observer.setHouse(changed);
          return text;
        }
        if (!holdable(own))
          throw refuse(
            own.mode === 'Arrêt'
              ? 'Le chauffage est sur Arrêt'
              : 'Personne n’est là : seule la température définitive peut changer',
          );
        if (how !== 'hours' && how !== 'change') throw refuse('Durée inconnue');
        try {
          memory.holds[id] = newHold(
            { t, hours: how === 'hours' ? Number(hours) : null },
            own,
            now,
          );
        } catch (e) {
          throw refuse(e.message);
        }
        const { until } = memory.holds[id];
        text = `${warm} ${untilText(until, now)}`;
      }
      previous[`t:${id}`] = null;
      note(now, `t:${id}`, `${room.name} : ${text}`);
      await follow(soon, now);
      return text;
    },
    /** Relie Gladys avec ce compte, administrateur ou non. */
    async link(email, password) {
      const user = await signIn(base, email, password, fetcher);
      try {
        await join(await user.key());
      } finally {
        await user.close();
      }
      return user.account;
    },
    /**
     * Vérifie un compte Gladys pour ouvrir l'interface. Seul un administrateur peut changer les réglages d'une
     * intégration dans Gladys : c'est pareil ici. Gladys pas encore reliée : elle l'est avec ce compte.
     */
    async admit(email, password) {
      const user = await signIn(base, email, password, fetcher);
      try {
        if (!user.account.admin)
          throw new GladysError(
            403,
            'Ce compte n’est pas administrateur de Gladys. Les cartes du tableau de bord, elles, sont pour tous.',
          );
        // Deux connexions en même temps ne créent qu'une clé.
        joining = joining
          .catch(() => {})
          .then(async () => {
            if (!access) await join(await user.key());
          });
        await joining;
      } finally {
        await user.close();
      }
      return user.account;
    },
    async unlink() {
      if (access) await revokeKey(base, access, fetcher).catch(() => {});
      access = null;
      last = whole = null;
      live = null;
      await store.write('acces', null);
    },
    /** Tout le journal gardé, demandé seulement quand on l'ouvre en entier. */
    get journal() {
      return journal;
    },
    get linked() {
      return Boolean(access);
    },
    get house() {
      return house;
    },
    /** Bilan à choisir sur la carte Énergie : les mois et années connus, un mois, ou des années. */
    periods: () => periodsOf(memory.months),
    monthOf: (month) => reportOf(memory.months, monthParts(), { month, now: clock() }),
    yearsOf: (years) => yearsOf(memory.months, monthParts(), { years, now: clock() }),
    /** Photo de profil Gladys d'une personne : par son compte, sinon par son prénom. Jamais écrite sur le disque. */
    photoOf(person) {
      const { list } = photos;
      const plain = (name) =>
        String(name ?? '')
          .trim()
          .toLowerCase();
      const same = list.filter((u) => plain(u.name) === plain(person.name));
      const user =
        person.how === 'user'
          ? list.find((u) => u.selector === person.ref)
          : same.length === 1
            ? same[0]
            : null;
      return user?.photo ?? null;
    },
    get config() {
      return config;
    },
    /** Tout ce que l'interface affiche. La clé d'accès n'en fait jamais partie. */
    /** Pour essayer sa scène sans attendre une vraie panne. */
    testAlert: () =>
      sendAlert(alertData({ urgent: true, text: 'essai, tout va bien', again: false })),
    setPort(found) {
      port = found;
    },
    /** Adresse annoncée par Gladys sur le réseau : sert avant la liaison, ou si Gladys ne donne pas la sienne. */
    setNear(found) {
      near = found;
    },
    settled,
    snapshot() {
      const shown = { ...config };
      for (const key of [
        'ranges',
        'nightRanges',
        'superRanges',
        'waterRanges',
        'shownRanges',
        'deal',
        'live',
        'money',
      ])
        delete shown[key];
      return {
        now: clock(),
        peak: rateNow(config, memory.days, clock()),
        // Heures creuses à dessiner, et heures où l'eau chauffe : pas toujours celles saisies.
        cheap: {
          hours: formatRanges(cheapHoursOf(config)),
          water: formatRanges(config.waterRanges),
        },
        tariff: tariff(),
        price: costAt(config, memory.days, clock(), memory.former), // du kWh, ou null
        rev,
        // Clims réversibles : la saison du moment, et la moyenne dehors qui la décide. null sans clim.
        season: live?.clims ? { cool: live.decision.cooling, mean: memory.season.t ?? null } : null,
        house,
        guessed: Object.fromEntries(
          house.rooms.map((r) => [r.id, guessTypes(r.name, house.words)]),
        ),
        unknown: unknownRooms(house),
        places: Object.fromEntries(house.rooms.map((r) => [r.id, placeName(r.place)?.fr ?? ''])),
        // Pièces superposées, en m² communs, pour les échanges de chaleur du plan.
        floors: Object.fromEntries(
          house.rooms.map((r) => [
            r.id,
            house.rooms
              .map((o) => ({ id: o.id, area: sharedFloor(house, r, o) }))
              .filter((o) => o.area),
          ]),
        ),
        estimates: estimates(config.nightRanges),
        config: shown,
        lost: memory.lost ? { at: memory.lost.at, lines: memory.lost.lines } : null,
        resets: Object.fromEntries(
          Object.entries(memory.resets).map(([dev, r]) => [
            dev,
            { cut: Boolean(r.cut), wins: r.wins?.length ?? 0 },
          ]),
        ),
        linked: Boolean(access),
        // Adresse de l'interface sur le réseau de la maison, une fois l'adresse et le port connus.
        site: (host.ip ?? near) && port ? `${host.ip ?? near}:${port}` : null,
        port,
        account: access?.account ?? null,
        error,
        live: live && {
          ...live,
          decision: {
            ...live.decision,
            virtual: undefined,
            balance: undefined,
            sunState: undefined,
          },
        },
        choices,
        users,
        undo: observer.undo,
        forgot:
          forgot && clock() - forgot.at <= UNDO
            ? { at: forgot.at, what: forgot.what, id: forgot.id, label: forgot.label }
            : null,
        back:
          last && access
            ? {
                ...comeback(indexDevices(last.devices, clock(), house.gauges)),
                at: memory.back ?? null,
              }
            : null,
        learned: {
          power: memory.power,
          rates: memory.rates,
          lessons: lessons(),
          delay: meterDelay(config, memory.delay),
          delayCount:
            (memory.delay?.pace?.fast ? memory.delay.quick : memory.delay?.samples)?.length ?? 0,
          drops,
          water: memory.water.hours ?? null,
          waterDay: autoHours(memory.water),
          waterUse: waterPlan({ config: tanksOf(house, config)[0].config, house }).use,
          waterFull: memory.water.full?.length ?? 0,
          waterLong: longest(memory.water),
          waterPeople: daysLike(memory.water).people,
          waterHot: memory.water.hotAt ?? null,
          tanks: Object.fromEntries(
            tanksOf(house, config)
              .slice(1)
              .map((t) => [
                t.id,
                {
                  water: memory.waters[t.id]?.hours ?? null,
                  waterDay: autoHours(memory.waters[t.id]),
                  waterUse: waterPlan({ config: t.config, house }).use,
                  waterFull: memory.waters[t.id]?.full?.length ?? 0,
                  waterLong: longest(memory.waters[t.id]),
                  waterPeople: daysLike(memory.waters[t.id]).people,
                  waterHot: memory.waters[t.id]?.hotAt ?? null,
                },
              ]),
          ),
          outside: memory.water.outside ?? null,
          habits: memory.habits.slots ?? {},
          people: memory.people,
          habitsSince: memory.habits.since ?? null,
          habitsReady: habitsReady(memory.habits, clock()),
        },
        programme: programmeOf(),
        history: memory.history,
        marks: memory.marks,
        use: {
          ...Object.fromEntries(
            house.rooms.map((r) => [
              r.id,
              useOf(
                memory.use,
                circuits,
                itemsOf(house, r, 'heater').map((i) => i.id),
                clock(),
              ),
            ]),
          ),
          ...Object.fromEntries(
            ['wh', ...TANKS, ...house.plugs.map((p) => p.id)].map((id) => [
              id,
              useOf(memory.use, circuits, [id], clock()),
            ]),
          ),
        },
        // Toute la maison, null sans compteur général.
        whole: house.meter
          ? useOf(
              memory.whole,
              { [house.meter]: { power: 0, items: ['meter'] } },
              ['meter'],
              clock(),
            )
          : null,
        // Ce mois-ci, puis le mois dernier.
        // Ce mois-ci, le mois dernier, et les 30 derniers jours (`REPORTS`).
        months: [{ back: 0 }, { back: 1 }, { sliding: true }].map((which) =>
          monthReport(memory.months, monthParts(), { ...which, now: clock() }),
        ),
        journal: journal.slice(0, 100),
      };
    },
  };
  return observer;
}
