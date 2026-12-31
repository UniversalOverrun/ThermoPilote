// Boucle principale : lire Gladys, apprendre, décider, noter. Jamais de commande.
import { decide } from './decision.js';
import { findFaults } from './defauts.js';
import { estimate, itemsOf, neighbours, roomOf } from './maison.js';
import { indexDevices, readHeater, readMeter, readTemperature } from './lectures.js';
import { confirmPresence, habitsReady, learnPresence, readPeople } from './presence.js';
import { learnOffsets, learnPower, learnRate, learnWater } from './apprentissage.js';
import { normalizeConfig, normalizeHouse } from './reglages.js';
import { createKey, reader, revokeKey } from './gladys.js';
import { HOUR, MIN } from './temps.js';

const JOURNAL = 300;
const HISTORY = 288; // 24 heures, un point toutes les 5 minutes

export function createObserver({
  store,
  base,
  fetcher,
  clock = Date.now,
  log = console,
  saveConfig = async () => {},
}) {
  let house = normalizeHouse();
  let config = normalizeConfig();
  let access = null;
  let memory = {
    power: {},
    rates: {},
    offsets: {},
    water: {},
    habits: {},
    presence: {},
    virtual: {},
    history: {},
    emptySince: null,
  };
  let journal = [];
  let live = null;
  let choices = { sensor: [], heater: [], meter: [], presence: [] };
  let users = [];
  let error = null;
  let running = null;
  let saved = 0;
  const runs = {};
  let previous = {};
  const listeners = new Set();

  const note = (at, key, text) => {
    if (previous[key] === text) return;
    previous[key] = text;
    journal.unshift({ at, text });
    journal.length = Math.min(journal.length, JOURNAL);
  };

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

  async function step() {
    const now = clock();
    const client = reader(base, access.key, fetcher);
    const [devices, people] = await Promise.all([
      client.devices(),
      client.users().catch(() => null),
    ]);
    if (people) users = people;
    const index = indexDevices(devices);
    choices = index.choices;

    const { sensors, measured } = measure(index, now);
    const readings = {};
    for (const item of house.items) {
      if (item.k === 'heater' && item.dev && roomOf(house, item))
        readings[item.id] = readHeater(index, item.dev);
    }
    const whReading = house.wh.dev ? readHeater(index, house.wh.dev) : null;
    const meter = house.meter ? readMeter(index, house.meter, now) : null;

    // Apprentissage
    for (const [id, reading] of Object.entries(readings)) learnPower(memory.power, id, reading);
    if (whReading) {
      learnPower(memory.power, 'wh', whReading);
      learnWater(memory.water, whReading, now);
    }
    const temps = {};
    const pairs = [];
    for (const room of house.rooms) {
      const heaters = itemsOf(house, room, 'heater')
        .map((i) => readings[i.id])
        .filter(Boolean);
      const heating = heaters.some((r) => r.on && (r.power === null || r.power >= 50));
      learnRate(
        memory.rates,
        runs,
        room.id,
        { heating, temperature: measured[room.id] ?? null },
        now,
      );
      for (const n of neighbours(house, room)) pairs.push([room.id, n.room.id]);
      if (measured[room.id] !== undefined) temps[room.id] = { t: measured[room.id] };
      else {
        const own = sensors.filter((s) => s.room === room.name && s.days);
        const guess = estimate(house, room, {
          measured,
          offsets: memory.offsets.v,
          heatedRecently:
            heating || heaters.some((r) => r.on === false && now - r.changedAt < 10 * MIN),
          silentDays: own.length ? Math.min(...own.map((s) => s.days)) : 0,
        });
        temps[room.id] = guess ? { ...guess, estimated: true } : { t: null };
      }
    }
    learnOffsets(memory.offsets, pairs, measured, now);

    // Présence
    const atHome = people ? people.filter((u) => u.home).map((u) => u.selector) : null;
    const present = confirmPresence(
      readPeople(house.people, index, atHome, now),
      memory.presence,
      now,
      config.away_delay,
    );
    const home = present.some((p) => p.in);
    if (present.length) learnPresence(memory.habits, home, now);
    memory.emptySince = home || !present.length ? null : (memory.emptySince ?? now);

    const decision = decide({
      house,
      config,
      people: present,
      temps,
      meter,
      readings,
      whReading,
      now,
      habits: memory.habits,
      learned: memory,
      virtual: memory.virtual,
      emptyHours: memory.emptySince ? (now - memory.emptySince) / HOUR : 0,
    });
    memory.virtual = decision.virtual;

    const faults = findFaults({
      house: {
        meter: house.meter,
        heaters: house.items
          .filter((i) => i.k === 'heater' && roomOf(house, i))
          .map((i) => ({
            ...i,
            room: roomOf(house, i).name,
            roomId: roomOf(house, i).id,
            comfort: roomOf(house, i).t[0],
          })),
      },
      temps,
      sensors,
      readings,
      meter,
      config,
      learned: memory,
      now,
    });

    // Journal : seulement ce qui change
    note(now, 'mode', `Mode ${decision.mode} : ${decision.why}`);
    if (house.wh.dev)
      note(
        now,
        'eau',
        `Chauffe-eau ${decision.water.on ? 'à chauffer' : 'à laisser éteint'} : ${decision.water.why}`,
      );
    for (const h of decision.heaters) {
      const names = house.rooms.filter((r) => h.rooms.includes(r.id)).map((r) => r.name);
      note(
        now,
        `h:${h.id}`,
        `${names.join(' et ')} : ${h.state.replace(/encore \d+ min/, 'minimal')}`,
      );
    }
    const open = Object.fromEntries(faults.map((f) => [f.key, f.text]));
    for (const f of faults) note(now, `d:${f.key}`, `À vérifier. ${f.text}`);
    for (const key of Object.keys(previous))
      if (key.startsWith('d:') && !(key.slice(2) in open)) delete previous[key];

    for (const room of house.rooms) {
      const points = (memory.history[room.id] ??= []);
      const t = temps[room.id].t;
      if (t !== null && now - (points.at(-1)?.[0] ?? 0) >= 5 * MIN)
        points.push([now, Math.round(t * 10) / 10]);
      while (points.length > HISTORY || points[0]?.[0] < now - 24 * HOUR) points.shift();
    }

    live = { at: now, temps, sensors, people: present, decision, faults };
    if (now - saved >= 5 * MIN) await persist(now);
  }

  async function persist(now = clock()) {
    saved = now;
    await Promise.all([store.write('memoire', memory), store.write('journal', journal)]);
  }

  /** Un seul passage à la fois ; une panne de Gladys garde la dernière photo et son heure. */
  function refresh() {
    running ??= (async () => {
      // Rend la main d'abord : sinon un passage sans clé finirait avant d'être noté dans running.
      await null;
      try {
        if (!access) return;
        await step();
        error = null;
      } catch (e) {
        error =
          e.status === 401 ? 'La clé d’accès est refusée : relie Gladys de nouveau.' : e.message;
        log.warn(`Lecture de Gladys impossible : ${e.message}`);
      } finally {
        running = null;
        for (const listener of listeners) listener();
      }
    })();
    return running;
  }

  const observer = {
    async load() {
      house = normalizeHouse(await store.read('maison', {}));
      access = await store.read('acces', null);
      memory = { ...memory, ...(await store.read('memoire', {})) };
      journal = await store.read('journal', []);
    },
    refresh,
    persist,
    onChange: (listener) => listeners.add(listener),
    setConfig(raw) {
      config = normalizeConfig(raw);
      return refresh();
    },
    saveConfig,
    async setHouse(raw) {
      house = normalizeHouse(raw);
      const ids = new Set([...house.rooms, ...house.items].map((o) => o.id));
      for (const group of ['power', 'rates', 'virtual', 'history']) {
        for (const id of Object.keys(memory[group]))
          if (id !== 'wh' && !ids.has(id)) delete memory[group][id];
      }
      await store.write('maison', house);
      // Le passage en cours utilise peut-être l'ancienne maison : on en refait un complet.
      if (running) await running;
      await refresh();
      return house;
    },
    async link(email, password) {
      const created = await createKey(base, email, password, fetcher);
      const old = access;
      access = created;
      await store.write('acces', access);
      if (old) await revokeKey(base, old, fetcher).catch(() => {});
      await refresh();
      return created.account;
    },
    async unlink() {
      if (access) await revokeKey(base, access, fetcher).catch(() => {});
      access = null;
      live = null;
      await store.write('acces', null);
    },
    get house() {
      return house;
    },
    get config() {
      return config;
    },
    /** Tout ce que l'interface affiche. La clé d'accès n'en fait jamais partie. */
    snapshot() {
      const { ui_password: _hidden, ranges: _r, nightRanges: _n, ...shown } = config;
      return {
        now: clock(),
        house,
        config: shown,
        linked: Boolean(access),
        account: access?.account ?? null,
        error,
        live: live && { ...live, decision: { ...live.decision, virtual: undefined } },
        choices,
        users,
        learned: {
          power: memory.power,
          rates: memory.rates,
          water: memory.water.hours ?? null,
          habits: memory.habits.slots ?? {},
          habitsSince: memory.habits.since ?? null,
          habitsReady: habitsReady(memory.habits, clock()),
        },
        history: memory.history,
        journal: journal.slice(0, 100),
      };
    },
  };
  return observer;
}
