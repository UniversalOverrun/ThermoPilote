// La carte « Toute l'interface » : l'image d'un onglet de la page web, et sous elle les boutons pour changer d'onglet,
// avancer dans la page et modifier. Gladys accepte quatre boutons par carte.
import { graphs, screen, sharp, tabs } from './ecran.js';
import { formButton } from './menus.js';
import { tanksOf } from './reglages.js';

const T = (fr, en) => ({ fr, en });
const EN = {
  vue: 'Home',
  maison: 'Plan',
  appareils: 'Devices',
  energie: 'Energy',
  personnes: 'People',
  temp: 'Temperatures',
  appris: 'Learning',
  absences: 'Absences',
  journal: 'Log',
  reglages: 'Settings',
};
// Parties à ouvrir, par onglet : [clé, nom, partie de la page, menu, numéro du formulaire].
// Onglet Réglages :
const PARTS = [
  ['heat', T('Allumage des chauffages', 'Heater switching'), 'heat', 'heat', 0],
  ['window', T('Fenêtres', 'Windows'), 'window', 'window', 0],
  ['door', T('Porte intérieure restée ouverte', 'Inside door left open'), 'door', 'window', 1],
  ['power', T('Puissance', 'Power'), 'power', 'power', 0],
  ['order', T('Ordre des pièces', 'Room order'), 'order'],
  ['hours', T('Contrat : type', 'Contract: type'), 'hours', 'contract', 0],
  ['off', T('Contrat : heures creuses', 'Contract: off-peak hours'), 'hours', 'contract', 1],
  ['prices', T('Contrat : prix', 'Contract: prices'), 'hours', 'prices', 0],
  [
    'prices2',
    T('Contrat : prix des jours rouges', 'Contract: red day prices'),
    'hours',
    'prices',
    1,
  ],
  ['sun', T('Panneaux solaires', 'Solar panels'), 'sun', 'sun', 0],
  ['look', T('Style des images', 'Picture style'), 'look', 'look', 0],
  ['places', T('Noms des pièces sur les cartes', 'Room names on cards'), 'places'],
  ['alerts', T('Général et alertes', 'General and alerts'), 'alerts', 'general', 0],
  ['link', T('Accès à Gladys', 'Access to Gladys'), 'link'],
  ['gladys', T('Lien avec Gladys', 'Link with Gladys'), 'gladys'],
  ['export', T('Exporter ou importer', 'Export or import'), 'export'],
  ['help', T('Exporter pour un problème', 'Export for a problem'), 'help'],
  ['password', T('Connexion', 'Sign-in'), 'password'],
];
const roomParts = (s, letter) =>
  s.house.rooms.map((r) => [`${letter}-${r.id}`, T(r.name, r.name), `${letter}-${r.id}`]);
const PARTS_OF = {
  reglages: () => PARTS,
  temp: (s) => [['t-night', T('Nuit', 'Night'), 't-night', 'back', 0], ...roomParts(s, 't')],
  appareils: (s) => [
    ...roomParts(s, 'a'),
    ...tanksOf(s.house, s.config).flatMap(({ id, name }) => [
      [`a-${id}`, T(name, name), `a-${id}`, id, 0],
      [`a-${id}-p`, T(`${name} : puissance`, `${name}: power`), `a-${id}`, id, 1],
    ]),
    ['a-meter', T('Compteur général', 'Main meter'), 'a-meter'],
    ['a-plugs', T('Appareils à mesurer', 'Measured devices'), 'a-plugs'],
    ['a-mute', T('Capteurs muets', 'Silent sensors'), 'a-mute', 'people', 0],
  ],
};
const partsOf = (s, tab) => PARTS_OF[tab]?.(s) ?? [];

const START = {
  spot: 'view', // gros texte : l'écran s'ouvre sur le dessin, ou sur la pièce choisie
  tab: 'vue',
  room: '',
  floor: '',
  turns: 0,
  all: 'cadran',
  graph: 'cadran',
  part: '',
};
const views = new WeakMap(); // jusqu'au prochain redémarrage
/** Une carte de Gladys, d'après ses réglages : ce qu'on y choisit ne regarde qu'elle. */
export const cardOf = (settings = {}) =>
  JSON.stringify(Object.entries(settings).sort(([a], [b]) => (a < b ? -1 : 1)));
/** Où en est la carte. `page` vide : le premier écran, ou celui de la partie ouverte. */
/** Sans `card` : l'endroit commun aux cartes de « Toute l'interface », qui peuvent se suivre. */
export const viewOf = (house, card = '') => {
  const key = house ?? START;
  if (!views.has(key)) views.set(key, new Map());
  const own = views.get(key);
  if (!own.has(card)) own.set(card, { ...START, page: null });
  return own.get(card);
};

/** Jour montré du programme. « Demain » revient seul à aujourd'hui au bout d'une heure. */
export const dayOf = (at, now) => (at.day && now - at.dayAt < 60 * 60e3 ? 1 : 0);
export const dayButton = (at, now, button) =>
  dayOf(at, now)
    ? button(T('Voir aujourd’hui', 'See today'), 'jour', { params: { day: 0 } })
    : button(T('Voir demain', 'See tomorrow'), 'jour', { params: { day: 1 } });

const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const select = (key, label, value, list) => ({
  key,
  type: 'select',
  required: true,
  label,
  default: list.some(([v]) => v === value) ? value : list[0][0],
  options: list.map(([v, name]) => ({
    value: v,
    label: typeof name === 'string' ? T(short(name, 40), short(name, 40)) : name,
  })),
});
const heated = (s) =>
  s.house.rooms.filter((r) => s.live.decision.heaters.some((h) => h.rooms.includes(r.id)));
const named = (rooms) => rooms.map((r) => [r.id, r.name]);

const EMPTY = T('', '');
const choosePart = (s, at, { button, form }) =>
  button(T('Ouvrir une partie', 'Open a section'), 'partie', {
    fields: [
      select(
        'part',
        T('Partie', 'Section'),
        at.part,
        partsOf(s, at.tab).filter(([, , , menu, n]) => !menu || form(menu, n, EMPTY)),
      ),
    ],
  });

/** Les boutons propres à un onglet, du plus utile au moins utile. */
function own(s, at, { button, open, forms }) {
  const { house } = s;
  const form = (menu, n, label) => formButton(s, menu, n, button, label);
  if (at.tab === 'vue') {
    if (!house.rooms.length) return [];
    const rooms = heated(s);
    return [
      button(T('Voir une pièce', 'See a room'), 'voir', {
        fields: [
          select('room', T('Pièce', 'Room'), at.room, [
            ['aucune', T('Aucune', 'None')],
            ...named(house.rooms),
          ]),
          ...(house.levels.length > 1
            ? [
                select('floor', T('Étage', 'Floor'), at.floor, [
                  ['tous', T('Tous les étages', 'All floors')],
                  ...house.levels.map((name, i) => [String(i), name]),
                ]),
              ]
            : []),
          select('spin', T('Tourner la maison', 'Turn the home'), '0', [
            ['0', T('Non', 'No')],
            ['3', T('À gauche', 'Left')],
            ['1', T('À droite', 'Right')],
          ]),
        ],
      }),
      ...(rooms.length ? [forms.heat(rooms, at.room)] : []),
    ];
  }
  if (at.tab === 'maison')
    return house.levels.length > 1
      ? [
          button(T('Changer d’étage', 'Change floor'), 'niveau', {
            fields: [
              select(
                'level',
                T('Étage', 'Floor'),
                String(at.level ?? 0),
                house.levels.map((name, i) => [String(i), name]),
              ),
            ],
          }),
        ]
      : [];
  if (at.tab === 'energie') {
    const { all, one } = graphs();
    return [
      button(T('Changer de graphique', 'Change chart'), 'courbes', {
        fields: [
          select('all', T('Toute la maison', 'Whole home'), at.all, all),
          select('graph', T('Chauffe-eau', 'Water heater'), at.graph, one),
        ],
      }),
      form('power', 0, T('Régler la puissance', 'Set the power')),
    ];
  }
  if (at.tab === 'personnes') {
    const list = house.people.filter((p) => p.how === 'button');
    return [
      ...(list.length
        ? [
            button(T('Présent ou absent', 'Home or away'), 'present', {
              fields: [
                select(
                  'who',
                  T('Personne', 'Person'),
                  '',
                  list.map((p) => [p.id, p.name]),
                ),
                select('in', T('Présence', 'Presence'), 'oui', [
                  ['oui', T('Présent', 'Home')],
                  ['non', T('Absent', 'Away')],
                ]),
              ],
            }),
          ]
        : []),
      form('back', 0, T('Avance du chauffage', 'Heating lead time')),
    ];
  }
  if (at.tab === 'temp') {
    const rooms = heated(s);
    const room = rooms.find((r) => at.part === `t-${r.id}`);
    return [
      choosePart(s, at, { button, form }),
      ...(at.part === 't-night' ? [form('back', 0, T('Modifier la nuit', 'Edit the night'))] : []),
      ...(room ? [forms.mode([room])] : []),
      ...(rooms.length
        ? [
            button(T('Changer une case', 'Change a value'), 'case', {
              fields: [
                select('room', T('Pièce', 'Room'), at.room, named(heated(s))),
                select('mode', T('Mode', 'Mode'), '0', [
                  ['0', T('Confort', 'Comfort')],
                  ['1', T('Nuit', 'Night')],
                  ['2', T('Éco', 'Eco')],
                  ['3', T('Absence', 'Away')],
                  ['4', T('Hors-gel', 'Frost protection')],
                ]),
                {
                  key: 't',
                  type: 'number',
                  required: true,
                  label: T('Température (°C)', 'Temperature (°C)'),
                  min: 5,
                  max: 25,
                },
              ],
            }),
          ]
        : []),
      ...(s.programme && !at.part ? [dayButton(at, s.now, button)] : []),
      ...(rooms.length && !room ? [forms.mode(rooms)] : []),
    ];
  }
  if (at.tab === 'appareils') {
    const now = partsOf(s, at.tab).find(([key]) => key === at.part);
    return [
      choosePart(s, at, { button, form }),
      ...(now?.[3] ? [form(now[3], now[4], T('Modifier cette partie', 'Edit this section'))] : []),
    ];
  }
  if (at.tab === 'absences')
    return [...forms.absence(), form('back', 0, T('Avant un retour', 'Before a return'))];
  if (at.tab === 'journal')
    return [
      at.alerts
        ? button(T('Tout le journal', 'Whole log'), 'journal', { params: { alerts: false } })
        : button(T('Défauts seulement', 'Faults only'), 'journal', { params: { alerts: true } }),
    ];
  if (at.tab === 'reglages') {
    const now = partsOf(s, at.tab).find(([key]) => key === at.part);
    return [
      choosePart(s, at, { button, form }),
      now?.[3]
        ? form(now[3], now[4], T('Modifier cette partie', 'Edit this section'))
        : form('general', 0, T('Général', 'General')),
    ];
  }
  return open ? [open] : [];
}

/**
 * Combien de cartes se suivent sur le tableau de bord. Gladys les relit toutes à chaque tour : une carte relue sans que
 * les suivantes l'aient été montre qu'elles ont été retirées.
 */
function cardsOf(at, n) {
  at.round ??= new Set();
  if (at.round.has(n)) {
    at.cards = Math.max(...at.round);
    at.round.clear();
  }
  at.round.add(n);
  return Math.max(at.cards ?? 1, ...at.round);
}

/**
 * Contenu de la carte, avec l'image donnée par `show(svg)`. `n` : numéro de la carte, quand la page se suit sur
 * plusieurs cartes. La première a les boutons, la dernière passe à la suite.
 */
export function pageCard(s, observer, { size, n = 0, theme, button, open, forms, show }) {
  const at = viewOf(observer);
  const part = partsOf(s, at.tab).find(([key]) => key === at.part)?.[2] ?? null;
  const cards = n ? cardsOf(at, n) : 1;
  const { svg, page, pages } = screen(s, {
    view: {
      tab: at.tab,
      level: at.level ?? 0,
      room: at.room,
      floor: /^\d+$/.test(at.floor) ? Number(at.floor) : null,
      turns: at.turns,
      all: at.all,
      graph: at.graph,
      day: dayOf(at, s.now) ? 'demain' : 'jour',
      alerts: at.alerts,
      part,
    },
    page: n ? (at.many ?? null) : at.page,
    part: part ? `part-${part}` : size !== 'normal' && at.tab === 'vue' ? at.spot : null,
    skip: n ? n - 1 : 0,
    size,
    theme,
  });
  const list = tabs().map(([key, name]) => [key, T(name, EN[key] ?? name)]);
  const turn = (to, label) =>
    button(label, 'suite', { params: { page: to, ...(n && { many: 1 }) } });
  const after = page + 1;
  const top = T('Revenir en haut', 'Back to top');
  const follow =
    n && n < cards
      ? []
      : after < pages
        ? [turn(after, T(`Suite (${after + 1} sur ${pages})`, `Next (${after + 1} of ${pages})`))]
        : page - n > 0 || (!n && pages > 1)
          ? [turn(0, top)]
          : [];
  const buttons = [
    ...(n > 1
      ? follow
      : [
          button(T('Changer d’onglet', 'Change tab'), 'onglet', {
            style: 'primary',
            fields: [select('tab', T('Onglet', 'Tab'), at.tab, list)],
          }),
          ...follow,
          ...own(s, at, { button, open: null, forms }).filter(Boolean),
          ...(open ? [open] : []),
        ]),
  ].slice(0, 4);
  if (!svg)
    return {
      components: [
        { type: 'text', variant: 'caption', text: T('Fin de la page.', 'End of the page.') },
        ...buttons,
      ],
    };
  return {
    components: [
      {
        type: 'image',
        key: show(svg, [at, page]),
        fit: 'contain',
        alt: T(
          `Onglet ${list.find(([key]) => key === at.tab)[1].fr}, écran ${page + 1} sur ${pages}`,
          `${list.find(([key]) => key === at.tab)[1].en} tab, screen ${page + 1} of ${pages}`,
        ),
      },
      ...buttons,
    ],
  };
}

export const PAGE_VIEWS = [
  'onglet',
  'suite',
  'voir',
  'jour',
  'niveau',
  'courbes',
  'journal',
  'partie',
  'suivantes',
];
/** Boutons qui changent seulement ce que l'image montre. Rend false si la clé n'est pas d'ici. */
export function pageAction(observer, key, params, values, at = viewOf(observer)) {
  const { house, config } = observer;
  const check = (ok) => {
    if (!ok) throw new Error('Choix inconnu');
  };
  if (key === 'onglet') {
    check(tabs().some(([name]) => name === values?.tab));
    Object.assign(at, { tab: values.tab, page: null, part: '' });
  } else if (key === 'suite') {
    const page = Number(params?.page);
    check(Number.isInteger(page) && page >= 0 && page < 500);
    if (params.many) at.many = page;
    else at.page = page;
  } else if (key === 'voir' && values) {
    const floor = values.floor ?? 'tous';
    check(values.room === 'aucune' || house.rooms.some((r) => r.id === values.room));
    check(floor === 'tous' || house.levels[Number(floor)] !== undefined);
    check(['0', '1', '3'].includes(values.spin));
    Object.assign(at, {
      room: values.room,
      floor,
      spot: values.room === 'aucune' || values.spin !== '0' ? 'view' : 'sheet',
      turns: (at.turns + Number(values.spin)) % 4,
      page: null,
    });
  } else if (key === 'jour') {
    Object.assign(at, { day: params?.day ? 1 : 0, dayAt: Date.now(), page: null });
  } else if (key === 'niveau') {
    check(house.levels[Number(values?.level)] !== undefined);
    Object.assign(at, { level: Number(values.level), page: null });
  } else if (key === 'courbes' && values) {
    const { all, one } = graphs();
    check(all.some(([k]) => k === values.all) && one.some(([k]) => k === values.graph));
    Object.assign(at, { all: values.all, graph: values.graph });
  } else if (key === 'journal') {
    Object.assign(at, { alerts: Boolean(params?.alerts), page: null });
  } else if (key === 'partie') {
    check(partsOf({ house, config }, at.tab).some(([k]) => k === values?.part));
    Object.assign(at, { part: values.part, page: null });
  } else return false;
  if (!['suite', 'courbes'].includes(key)) at.many = null;
  return true;
}
export { sharp };
