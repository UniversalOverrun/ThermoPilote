// Cartes du tableau de bord. Boutons de mode visibles seulement en gestion manuelle.
import { createHash } from 'node:crypto';
import { itemsOf } from './maison.js';
import { drawHouse, roomFacts } from './vue.js';
import { HOUR, dayClock, localDay, localTime } from './temps.js';

const T = (fr, en) => ({ fr, en });
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const watts = (value) => `${Math.round(value).toLocaleString('fr-FR').replace(/\s/g, ' ')} W`;
const degrees = (temp) =>
  temp?.t == null ? '?' : `${temp.estimated ? '≈ ' : ''}${temp.t.toFixed(1).replace('.', ',')} °C`;
const button = (label, key, extra = {}) => ({
  type: 'button',
  label,
  style: extra.style ?? 'secondary',
  action: {
    key,
    params: extra.params ?? {},
    ...(extra.fields ? { fields: extra.fields } : {}),
    ...(extra.confirm ? { confirm: true } : {}),
  },
});

const WATER = [
  ['smart', T('Automatique : l’intégration décide', 'Automatic: the integration decides')],
  ['auto', T('Heures creuses si présence', 'Off-peak if someone is home')],
  ['hc', T('Heures creuses, même absent', 'Off-peak, even when away')],
  ['force', T('Marche forcée', 'Always on')],
  ['off', T('Arrêt', 'Off')],
];
const FROST = [
  ['auto', T('Calcul automatique', 'Automatic')],
  ['frost', T('Toujours', 'Always')],
  ['abs', T('Jamais', 'Never')],
];
// Gladys retire un bouton dont la clé d'action est déjà prise sur la même carte.
const MODES = [
  ['confort', 'Confort'],
  ['eco', 'Éco'],
  ['absence', 'Absence'],
  ['arret', 'Arrêt'],
];
const options = (list) => list.map(([value, label]) => ({ value, label }));
const HOURS = Array.from({ length: 48 }, (_, i) => {
  const value = `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  return { value, label: { fr: value.replace(':', 'h'), en: value } };
});
const days = (now) =>
  Array.from({ length: 90 }, (_, i) => {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + i);
    const format = (language) =>
      date.toLocaleDateString(language, { weekday: 'short', day: 'numeric', month: 'short' });
    return { value: localDay(date), label: { fr: format('fr-FR'), en: format('en-GB') } };
  });
const within = (list, value, fallback) => (list.some((o) => o.value === value) ? value : fallback);

const pending = (snapshot) => ({
  ttl_seconds: 30,
  components: [
    {
      type: 'text',
      variant: 'body',
      text: snapshot.error
        ? T(cut(snapshot.error, 300), 'Gladys cannot be read. Open Thermopilote.')
        : T(
            'Ouvre Thermopilote (onglet Supervision) pour relier Gladys et dessiner ta maison.',
            'Open Thermopilote (Supervision tab) to link Gladys and draw your home.',
          ),
    },
  ],
});
const stale = (snapshot) => snapshot.now - snapshot.live.at > 5 * 60e3;
const withLive = (get) => (observer, request) => {
  const s = observer.snapshot();
  if (!s.live) return pending(s);
  const content = get(s, request);
  if (stale(s))
    content.components.unshift({
      type: 'text',
      variant: 'caption',
      text: T(`Valeurs anciennes : ${dayClock(s.live.at)}`, `Old values: ${dayClock(s.live.at)}`),
    });
  return { ttl_seconds: 30, ...content };
};

// Gladys garde une image une heure d'après sa clé : un dessin différent a donc une autre clé.
const drawings = new Map();
const picture = (s) => {
  const svg = drawHouse(s);
  const key = `maison-${createHash('sha256').update(svg).digest('hex').slice(0, 16)}`;
  drawings.delete(key);
  drawings.set(key, svg);
  if (drawings.size > 20) drawings.delete(drawings.keys().next().value);
  return key;
};
export const drawingOf = (key) => drawings.get(key);

const house = withLive((s) => {
  const d = s.live.decision;
  const rows = s.house.rooms.slice(0, 10).map((room) => {
    const facts = roomFacts(s, room);
    const heated = itemsOf(s.house, room, 'heater').length > 0;
    const extra = facts.window
      ? ' · fenêtre ouverte'
      : facts.heating
        ? ' · chauffe'
        : facts.alert
          ? ' · à vérifier'
          : '';
    const goal = facts.target == null ? '' : ` → ${String(facts.target).replace('.', ',')} °C`;
    return {
      label: cut(room.name, 40),
      value: cut(`${degrees(s.live.temps[room.id])}${goal}${extra}`, 40),
      color:
        facts.alert || facts.t == null
          ? 'danger'
          : facts.window
            ? 'info'
            : facts.heating
              ? 'warning'
              : heated
                ? 'success'
                : 'neutral',
    };
  });
  return {
    components: [
      { type: 'text', variant: 'body', text: cut(`Observation. Mode ${d.mode} : ${d.why}`, 300) },
      ...(rows.length
        ? [
            {
              type: 'image',
              key: picture(s),
              fit: 'contain',
              alt: T(
                'La maison vue de biais, avec la température de chaque pièce',
                'The home seen at an angle, with each room temperature',
              ),
            },
            { type: 'status', items: rows },
          ]
        : []),
      ...(s.config.auto
        ? []
        : MODES.map(([key, mode]) =>
            button(mode, key, { style: s.house.manual === mode ? 'primary' : 'secondary' }),
          )),
    ],
  };
});

const energy = withLive((s) => {
  const { power, water, heaters } = s.live.decision;
  const name = (h) =>
    s.house.rooms
      .filter((r) => h.rooms.includes(r.id))
      .map((r) => r.name)
      .join(' + ');
  return {
    components: [
      {
        type: 'value',
        label: T('Prévu', 'Planned'),
        value: Math.round(power.total),
        unit: 'W',
        color: power.over ? 'danger' : 'primary',
      },
      { type: 'value', label: T('Restant', 'Left'), value: Math.round(power.left), unit: 'W' },
      ...(power.meter == null
        ? []
        : [
            {
              type: 'value',
              label: T('Mesuré', 'Measured'),
              value: Math.round(power.meter),
              unit: 'W',
            },
          ]),
      {
        type: 'text',
        variant: 'body',
        text: cut(
          `Chauffe-eau ${water.on ? 'à chauffer' : 'à laisser éteint'} : ${water.why}`,
          300,
        ),
      },
      ...(heaters.length
        ? [
            {
              type: 'status',
              items: heaters.slice(0, 10).map((h) => ({
                label: cut(name(h), 40),
                value: cut(h.on ? `Chauffe, ${watts(h.power)}` : h.state, 40),
                color: h.on ? 'warning' : 'neutral',
              })),
            },
          ]
        : []),
      s.config.wh_mode === 'force'
        ? button(T('Chauffe-eau en auto', 'Water heater auto'), 'eau_auto')
        : button(T('Chauffer l’eau', 'Heat water now'), 'eau_force'),
      button(T('Mode du chauffe-eau', 'Water heater mode'), 'eau', {
        fields: [
          {
            key: 'wh_mode',
            type: 'select',
            required: true,
            label: T('Fonctionnement', 'Mode'),
            default: s.config.wh_mode,
            options: options(WATER),
          },
        ],
      }),
    ],
  };
});

const absence = withLive((s) => {
  const { abs } = s.house;
  const { trip, phase } = s.live.decision;
  const list = days(s.now);
  const d1 = within(list, abs.d1, list[0].value);
  const form = button(
    abs.on ? T('Changer les dates', 'Change dates') : T('Prévoir une absence', 'Plan an absence'),
    'absence',
    {
      style: abs.on ? 'secondary' : 'primary',
      fields: [
        {
          key: 'd1',
          type: 'select',
          required: true,
          label: T('Jour du départ', 'Departure day'),
          options: list,
          default: d1,
        },
        {
          key: 'h1',
          type: 'select',
          required: true,
          label: T('Heure du départ', 'Departure time'),
          options: HOURS,
          default: within(HOURS, abs.h1, '10:00'),
        },
        {
          key: 'd2',
          type: 'select',
          required: true,
          label: T('Jour du retour', 'Return day'),
          options: list,
          default: within(list, abs.d2, list[2].value),
        },
        {
          key: 'h2',
          type: 'select',
          required: true,
          label: T('Heure du retour', 'Return time'),
          options: HOURS,
          default: within(HOURS, abs.h2, '18:00'),
        },
      ],
    },
  );
  if (!abs.on)
    return {
      components: [
        { type: 'text', variant: 'body', text: T('Aucune absence prévue', 'No planned absence') },
        form,
      ],
    };
  return {
    components: [
      {
        type: 'text',
        variant: 'body',
        text: cut(
          trip
            ? `${phase.text}. ${trip.why}`
            : 'Les dates ne vont pas : le retour doit être après le départ.',
          300,
        ),
      },
      ...(trip
        ? [
            {
              type: 'status',
              items: [
                { label: T('Départ', 'Departure'), value: dayClock(trip.from) },
                { label: T('Retour', 'Return'), value: dayClock(trip.back) },
                {
                  label: T('Relance du chauffage', 'Heating restarts'),
                  value: dayClock(trip.start),
                },
                {
                  label: T('Prochaine chauffe de l’eau', 'Next water heating'),
                  value: trip.water ? dayClock(trip.water) : T('Au retour', 'On return'),
                },
              ],
            },
          ]
        : []),
      form,
      button(T('Choix du hors-gel', 'Frost protection'), 'hors_gel', {
        fields: [
          {
            key: 'how',
            type: 'select',
            required: true,
            label: T('Passer en hors-gel', 'Use frost protection'),
            default: abs.how,
            options: options(FROST),
          },
        ],
      }),
      button(T('Annuler l’absence', 'Cancel absence'), 'annuler', { confirm: true }),
    ],
  };
});

const CARDS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const plain = (name) =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Pièce d'une carte : celle choisie sur la carte, sinon celle du nom tapé, sinon une pièce
 * chauffée différente pour chaque numéro. Gladys n'accepte pas de liste remplie par une
 * intégration dans les réglages d'une carte : le choix se fait donc par un bouton.
 */
export function cardRoom(house, { card = '1', room: name } = {}) {
  const chosen = house.rooms.find((r) => r.id === house.cards[card]);
  if (chosen) return chosen;
  const wanted = plain(name);
  if (wanted) {
    const same = house.rooms.find((r) => plain(r.name) === wanted);
    const close = house.rooms.filter((r) => plain(r.name).startsWith(wanted));
    return same ?? (close.length === 1 ? close[0] : undefined);
  }
  const heated = house.rooms.filter((r) => itemsOf(house, r, 'heater').length);
  const rest = house.rooms.filter((r) => !heated.includes(r));
  return [...heated, ...rest][Number(card) - 1];
}

const roomButton = (s, card, found) =>
  button(T('Choisir la pièce', 'Pick the room'), 'piece', {
    style: found ? 'secondary' : 'primary',
    params: { card },
    fields: [
      {
        key: 'room',
        type: 'select',
        required: true,
        label: T('Pièce', 'Room'),
        ...(found ? { default: found.id } : {}),
        options: s.house.rooms.map((r) => ({ value: r.id, label: { fr: r.name, en: r.name } })),
      },
    ],
  });

const room = withLive((s, { settings }) => {
  const card = CARDS.includes(settings?.card) ? settings.card : '1';
  const found = cardRoom(s.house, { ...settings, card });
  if (!found)
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: s.house.rooms.length
            ? T('Quelle pièce afficher ici ?', 'Which room should be shown here?')
            : T('Dessine d’abord tes pièces dans l’interface.', 'Draw your rooms first.'),
        },
        ...(s.house.rooms.length ? [roomButton(s, card)] : []),
      ],
    };
  const temp = s.live.temps[found.id];
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(found.id));
  const target = heaters[0]?.target;
  const points = (s.history[found.id] ?? []).map(([t, v]) => ({ t: new Date(t).toISOString(), v }));
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      {
        type: 'value',
        label: temp?.estimated ? T('Estimée', 'Estimated') : T('Mesurée', 'Measured'),
        value: degrees(temp).slice(0, 12),
      },
      ...(target == null
        ? []
        : [{ type: 'value', label: T('Consigne', 'Target'), value: target, unit: '°C' }]),
      ...(heaters.length
        ? [
            {
              type: 'value',
              label: T('Prévu', 'Planned'),
              value: heaters.filter((h) => h.on).reduce((a, h) => a + h.power, 0),
              unit: 'W',
            },
          ]
        : []),
      ...(points.length > 1
        ? [
            {
              type: 'chart',
              chart_type: 'line',
              unit: '°C',
              series: [{ name: cut(found.name, 24), points }],
            },
          ]
        : []),
      ...(heaters.length
        ? [
            {
              type: 'text',
              variant: 'body',
              text: cut(heaters.map((h) => h.state).join('. '), 300),
            },
          ]
        : []),
      roomButton(s, card, found),
    ],
  };
});

const settings = withLive((s) => ({
  components: [
    {
      type: 'text',
      variant: 'body',
      text: cut(
        s.live.faults.length
          ? `À vérifier : ${s.live.faults.map((f) => f.text).join('. ')}`
          : 'Aucun défaut vu.',
        300,
      ),
    },
    {
      type: 'status',
      items: [
        {
          label: T('Gestion', 'Control'),
          value: s.config.auto ? T('Automatique', 'Automatic') : T('Manuelle', 'Manual'),
        },
        { label: T('Puissance maximale', 'Maximum power'), value: watts(s.config.max_power) },
        {
          label: T('Avance', 'Lead time'),
          value: s.house.adv === 'auto' ? T('Automatique', 'Automatic') : `${s.house.advMin} min`,
        },
        ...s.live.people.slice(0, 7).map((p) => ({
          label: cut(p.name, 40),
          value: p.in ? T('Présent', 'Home') : T('Absent', 'Away'),
          color: p.in ? 'success' : 'neutral',
        })),
      ],
    },
    button(
      s.config.auto
        ? T('Passer en manuel', 'Switch to manual')
        : T('Passer en auto', 'Switch to automatic'),
      'gestion',
      { params: { auto: !s.config.auto } },
    ),
    button(T('Modifier', 'Edit'), 'reglages', {
      fields: [
        {
          key: 'max_power',
          type: 'number',
          required: true,
          min: 500,
          max: 36000,
          default: s.config.max_power,
          label: T('Puissance maximale (W)', 'Maximum power (W)'),
        },
        {
          key: 'adv_auto',
          type: 'boolean',
          default: s.house.adv === 'auto',
          label: T('Avance automatique', 'Automatic lead time'),
        },
        {
          key: 'adv_min',
          type: 'number',
          min: 5,
          max: 240,
          default: s.house.advMin,
          label: T('Avance fixe (min)', 'Fixed lead time (min)'),
        },
        {
          key: 'boost',
          type: 'boolean',
          default: s.config.off_peak_boost,
          label: T('1 °C de plus en fin d’heures creuses', '1 °C more before off-peak ends'),
        },
      ],
    }),
  ],
}));

const DONE = T('C’est enregistré', 'Saved');
const patch = (observer, change) => observer.setHouse({ ...observer.house, ...change });

const known = (list, value) => {
  if (!list.some(([key]) => key === value)) throw new Error('Choix inconnu');
  return value;
};

export const WIDGETS = {
  maison: {
    get: house,
    async action(observer, key) {
      if (observer.config.auto) throw new Error('Passe d’abord en gestion manuelle');
      await patch(observer, { manual: MODES.find(([k]) => k === known(MODES, key))[1] });
      return DONE;
    },
  },
  energie: {
    get: energy,
    async action(observer, key, params, values) {
      const mode = { eau_auto: 'smart', eau_force: 'force', eau: values?.wh_mode }[key];
      await observer.saveConfig({ wh_mode: known(WATER, mode) });
      return DONE;
    },
  },
  absence: {
    get: absence,
    async action(observer, key, params, values) {
      const { abs } = observer.house;
      if (key === 'annuler') await patch(observer, { abs: { ...abs, on: false } });
      else if (key === 'hors_gel' && values)
        await patch(observer, { abs: { ...abs, how: known(FROST, values.how) } });
      else if (key === 'absence' && values) {
        const from = localTime(values.d1, values.h1);
        const back = localTime(values.d2, values.h2);
        if (from === null || back === null || back - from < HOUR)
          throw new Error('Le retour doit être après le départ');
        await patch(observer, { abs: { ...abs, ...values, on: true } });
      } else throw new Error('Action inconnue');
      return DONE;
    },
  },
  piece: {
    get: room,
    async action(observer, key, params, values) {
      const { rooms, cards } = observer.house;
      const chosen = rooms.find((r) => r.id === values?.room);
      if (key !== 'piece' || !chosen || !CARDS.includes(params.card))
        throw new Error('Pièce inconnue');
      await patch(observer, { cards: { ...cards, [params.card]: chosen.id } });
      return T(`Cette carte affiche ${chosen.name}`, `This card shows ${chosen.name}`);
    },
  },
  reglages: {
    get: settings,
    async action(observer, key, params, values) {
      if (key === 'gestion') await observer.saveConfig({ auto: Boolean(params.auto) });
      else if (key === 'reglages' && values) {
        await patch(observer, {
          adv: values.adv_auto ? 'auto' : 'fix',
          advMin: values.adv_min ?? observer.house.advMin,
        });
        await observer.saveConfig({
          max_power: values.max_power,
          off_peak_boost: Boolean(values.boost),
        });
      } else throw new Error('Action inconnue');
      return DONE;
    },
  },
};
