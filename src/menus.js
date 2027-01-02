// Carte « Réglages » du tableau de bord : les menus de la page Réglages de l'interface. Gladys accepte quatre boutons
// par carte et quatre champs par bouton, donc un menu à la fois.
import { CONTRACTS } from './tarif.js';
import { MONEYS, configChange, tanksOf } from './reglages.js';
import { formatRanges, parseRanges } from './temps.js';

const T = (fr, en) => ({ fr, en });
const AUTO = [
  ['auto', T('Automatique', 'Automatic')],
  ['man', T('Manuel', 'Manual')],
];
const PRICE = {
  price_base: T('Prix normal du kWh', 'Standard price per kWh'),
  price_hp: T('Heures pleines', 'Peak hours'),
  price_hc: T('Heures creuses', 'Off-peak hours'),
  price_we: T('Week-end', 'Weekend'),
  price_sc: T('Heures super creuses', 'Super off-peak hours'),
  price_blue_hp: T('Jour bleu, heures pleines', 'Blue day, peak'),
  price_blue_hc: T('Jour bleu, heures creuses', 'Blue day, off-peak'),
  price_white_hp: T('Jour blanc, heures pleines', 'White day, peak'),
  price_white_hc: T('Jour blanc, heures creuses', 'White day, off-peak'),
  price_red_hp: T('Jour rouge, heures pleines', 'Red day, peak'),
  price_red_hc: T('Jour rouge, heures creuses', 'Red day, off-peak'),
  price_peak: T('Pointe EJP', 'EJP peak'),
};

// [type, nom, puis les choix, ou { unit, min, max }]
const number = (label, unit, min, max) => ({ type: 'number', label, unit, min, max });
const yes = (label) => ({ type: 'boolean', label });
const choice = (label, list) => ({ type: 'select', label, list });
const hours = (label) => ({ type: 'string', label });
const FIELDS = {
  control: yes(T('Commander les appareils', 'Control the devices')),
  auto: yes(T('Gestion automatique', 'Automatic management')),
  summer: yes(T('Été : couper tous les chauffages', 'Summer: all heaters off')),
  season: choice(T('Saison des clims', 'Season for air conditioners'), [
    ['auto', T('Automatique', 'Automatic')],
    ['winter', T('Hiver', 'Winter')],
    ['summer', T('Été', 'Summer')],
  ]),
  alerts: yes(T('Envoyer les alertes aux scènes', 'Send alerts to scenes')),
  max_power: number(T('Puissance maximale', 'Maximum power'), 'W', 500, 36000),
  margin: number(T('Marge de sécurité', 'Safety margin'), 'W', 0, 5000),
  reserve_mode: choice(
    T('Gardé pour le reste, sans compteur', 'Kept for the rest, without a meter'),
    AUTO,
  ),
  reserve: number(T('Gardé pour le reste, en manuel', 'Kept for the rest, manual'), 'W', 0, 20000),
  meter_delay_mode: choice(T('Retard du compteur', 'Meter delay'), AUTO),
  meter_delay: number(T('Retard, en manuel', 'Delay, manual'), 'min', 1, 30),
  sun_use: choice(T('Le courant en trop sert à', 'Spare solar power goes to'), [
    ['off', T('Rien', 'Nothing')],
    ['water', T('L’eau chaude', 'Hot water')],
    ['both', T('L’eau, puis une pièce occupée', 'Water, then an occupied room')],
    ['rooms', T('Une pièce occupée', 'An occupied room')],
  ]),
  wh_mode: choice(T('Fonctionnement', 'Mode'), [
    ['smart', T('Automatique', 'Automatic')],
    ['auto', T('Heures creuses si présence', 'Off-peak if someone is home')],
    ['hc', T('Heures creuses, même absent', 'Off-peak, even when away')],
    ['force', T('Marche forcée', 'Always on')],
    ['off', T('Arrêt', 'Off')],
  ]),
  wh_use: choice(T('L’eau chaude sert plutôt', 'Hot water is mostly used'), [
    ['auto', T('Automatique', 'Automatic')],
    ['morning', T('Le matin', 'In the morning')],
    ['evening', T('Le soir', 'In the evening')],
    ['both', T('Matin et soir', 'Morning and evening')],
  ]),
  wh_time: choice(T('Temps de chauffe de l’eau par jour', 'Water heating time per day'), [
    ...AUTO,
    ['free', T('Sans limite', 'No limit')],
  ]),
  wh_max_hours: number(T('Temps choisi, en manuel', 'Chosen time, manual'), 'h', 0.5, 24),
  wh_power_mode: choice(T('Puissance du chauffe-eau', 'Water heater power'), AUTO),
  wh_power: number(T('Puissance choisie, en manuel', 'Chosen power, manual'), 'W', 100, 9000),
  wh_empty_hours: number(T('Arrêt si maison vide depuis', 'Off once empty for'), 'h', 6, 168),
  contract: choice(
    T('Type de contrat', 'Contract type'),
    [
      ['base', 'Single price'],
      ['hc', 'Off-peak'],
      ['week', 'Weekend'],
      ['weekhc', 'Weekend and off-peak'],
      ['super', 'Super off-peak'],
      ['tempo', 'Tempo'],
      ['ejp', 'EJP'],
      ['gladys', 'Gladys contract'],
    ].map(([key, en]) => [key, T(CONTRACTS[key].name, en)]),
  ),
  week_day: choice(T('Autre jour au prix du week-end', 'Extra day at weekend price'), [
    ['none', T('Aucun', 'None')],
    ['1', T('Lundi', 'Monday')],
    ['2', T('Mardi', 'Tuesday')],
    ['3', T('Mercredi', 'Wednesday')],
    ['4', T('Jeudi', 'Thursday')],
    ['5', T('Vendredi', 'Friday')],
  ]),
  days_mode: choice(T('Couleur ou jour de pointe', 'Colour or peak day'), [
    ['auto', T('Automatique (internet)', 'Automatic (internet)')],
    ['man', T('Appareil de Gladys', 'Gladys device')],
  ]),
  price_mode: choice(T('Prix', 'Prices'), [
    ['man', T('Saisis à la main', 'Typed in')],
    ['dev', T('Appareil de Gladys', 'Gladys device')],
  ]),
  currency: choice(
    T('Monnaie', 'Currency'),
    Object.entries(MONEYS).map(([key, sign]) => [key, T(`${key} (${sign})`, `${key} (${sign})`)]),
  ),
  off_peak: hours(T('Heures creuses', 'Off-peak hours')),
  super_peak: hours(T('Heures super creuses', 'Super off-peak hours')),
  off_peak_boost: yes(T('1 °C de plus en fin d’heures creuses', '1 °C more before off-peak ends')),
  dear_drop: number(T('Heures très chères : baisser de', 'Very dear hours: lower by'), '°C', 0, 5),
  ...Object.fromEntries(
    Object.entries(PRICE).map(([key, label]) => [
      key,
      { ...number(label, '', 0, 10), price: true },
    ]),
  ),
  back_mode: choice(T('Avant un retour, maison en', 'Before a return, home at'), [
    ['eco', T('Éco', 'Eco')],
    ['comfort', T('Confort', 'Comfort')],
  ]),
  adv: choice(T('Avance du chauffage', 'Heating lead time'), [
    ['auto', T('Automatique', 'Automatic')],
    ['fix', T('Fixe', 'Fixed')],
  ]),
  adv_min: number(T('Avance choisie', 'Chosen lead time'), 'min', 5, 240),
  night: hours(T('Horaires de nuit', 'Night hours')),
  min_on: number(T('Marche minimale', 'Minimum on'), 'min', 1, 120),
  min_off: number(T('Arrêt minimal', 'Minimum off'), 'min', 1, 120),
  max_on: number(T('Marche maximale avant son tour', 'Maximum on before turn'), 'min', 5, 480),
  hysteresis: number(T('Hystérésis, de chaque côté', 'Hysteresis, each side'), '°C', 0, 1),
  window_delay: number(T('Fenêtre ouverte : couper après', 'Window open: off after'), 's', 2, 120),
  window_drop_mode: choice(T('Fenêtre sans capteur', 'Window without sensor'), AUTO),
  window_drop: number(T('Baisse en 15 min, en manuel', 'Drop in 15 min, manual'), '°C', 0, 5),
  window_pause: number(T('Pause maximale sans capteur', 'Longest pause, no sensor'), 'min', 5, 240),
  door_mode: choice(T('Porte intérieure restée ouverte', 'Inside door left open'), [
    ['eco', T('Chauffer moins', 'Heat less')],
    ['warn', T('Prévenir seulement', 'Warn only')],
  ]),
  away_delay: number(T('Départ cru après', 'Departure trusted after'), 'min', 0, 120),
  sensor_hours: number(T('Capteur muet après', 'Sensor silent after'), 'h', 1, 72),
  look: choice(T('Style', 'Style'), [
    ['maquette', T('Maquette', 'Model')],
    ['epure', T('Épuré', 'Clean')],
    ['neon', T('Néon', 'Neon')],
    ['plan', T('Plan d’architecte', 'Blueprint')],
  ]),
  floors: choice(T('Étages', 'Floors'), [
    ['superposes', T('Superposés', 'Stacked')],
    ['decales', T('Décalés', 'Side by side')],
  ]),
};
/**
 * Valeurs choisies à la main : sans effet en automatique, donc absentes de la carte et du formulaire. Gladys ne sait
 * pas cacher un champ pendant la saisie : la case apparaît à l'ouverture suivante, une fois « Manuel » enregistré.
 */
const ONLY = {
  meter_delay: ['meter_delay_mode', 'man'],
  reserve: ['reserve_mode', 'man'],
  wh_max_hours: ['wh_time', 'man'],
  wh_power: ['wh_power_mode', 'man'],
  window_drop: ['window_drop_mode', 'man'],
  adv_min: ['adv', 'fix'],
};
const HOUSE = { adv: 'adv', adv_min: 'advMin' }; // gardés avec le plan, pas dans la Configuration de Gladys

const EDIT = T('Modifier', 'Edit');
// Chaque menu : son nom, puis ses formulaires [bouton, clés]. Même ordre que la page Réglages.
const waterForms = [
  [T('Fonctionnement', 'Mode'), ['wh_mode', 'wh_use', 'wh_time', 'wh_max_hours']],
  [T('Puissance et arrêt', 'Power and stop'), ['wh_power_mode', 'wh_power', 'wh_empty_hours']],
];
const MENUS = {
  general: [
    T('Général', 'General'),
    [
      [EDIT, ['control', 'auto', 'summer', 'alerts']],
      [T('Saison des clims', 'Air conditioner season'), ['season']],
    ],
  ],
  heat: [
    T('Allumage des chauffages', 'Heater switching'),
    [[EDIT, ['min_on', 'min_off', 'max_on', 'hysteresis']]],
  ],
  back: [
    T('Avant un retour et nuit', 'Before a return and night'),
    [[EDIT, ['back_mode', 'adv', 'adv_min', 'night']]],
  ],
  window: [
    T('Fenêtres et portes', 'Windows and doors'),
    [
      [
        T('Modifier : fenêtres', 'Edit windows'),
        ['window_delay', 'window_drop_mode', 'window_drop', 'window_pause'],
      ],
      [T('Modifier : portes', 'Edit doors'), ['door_mode']],
    ],
  ],
  people: [
    T('Présence et capteurs', 'Presence and sensors'),
    [[EDIT, ['away_delay', 'sensor_hours']]],
  ],
  power: [
    T('Puissance', 'Power'),
    [
      [EDIT, ['max_power', 'margin', 'meter_delay_mode', 'meter_delay']],
      [T('Modifier : sans compteur', 'Edit: no meter'), ['reserve_mode', 'reserve']],
    ],
  ],
  contract: [
    T('Contrat d’électricité', 'Electricity contract'),
    ({ contract }) => {
      const { days } = CONTRACTS[contract];
      return [
        [
          T('Modifier : contrat', 'Edit contract'),
          [
            'contract',
            ...(contract.startsWith('week') ? ['week_day'] : []),
            ...(days ? ['days_mode'] : []),
            ...(contract === 'gladys' ? [] : ['price_mode', 'currency']),
          ],
        ],
        [
          T('Modifier : heures', 'Edit hours'),
          [
            ...(days ? [] : ['off_peak']),
            ...(contract === 'super' ? ['super_peak'] : []),
            'off_peak_boost',
            ...(days || contract === 'gladys' ? ['dear_drop'] : []),
          ],
        ],
      ];
    },
  ],
  prices: [
    T('Prix du kWh', 'Price per kWh'),
    ({ contract, price_mode }) => {
      const keys = Object.keys(CONTRACTS[contract].prices);
      if (!keys.length || price_mode === 'dev') return [];
      return keys.length <= 4
        ? [[EDIT, keys]]
        : [
            [T('Modifier : bleu, blanc', 'Edit blue, white'), keys.slice(0, 4)],
            [T('Modifier : rouge', 'Edit red'), keys.slice(4)],
          ];
    },
  ],
  sun: [T('Panneaux solaires', 'Solar panels'), [[EDIT, ['sun_use']]]],
  wh: [T('Chauffe-eau', 'Water heater'), waterForms],
  look: [T('Style des images', 'Picture style'), [[EDIT, ['look', 'floors']]]],
};
export const MENU_KEYS = Object.keys(MENUS);
const TANK = /^wh[234]$/;

const menusOf = (s) => {
  const all = Object.entries(MENUS).map(([key, [name]]) => [key, name]);
  for (const tank of tanksOf(s.house, s.config).slice(1))
    all.push([tank.id, T(tank.name, tank.name)]);
  return all;
};
const formsOf = (menu, config) => {
  const forms = TANK.test(menu) ? waterForms : MENUS[menu][1];
  return typeof forms === 'function' ? forms(config) : forms;
};
const valuesOf = (s, menu) => ({
  ...(TANK.test(menu) ? tanksOf(s.house, s.config).find((t) => t.id === menu)?.config : s.config),
  adv: s.house.adv,
  adv_min: s.house.advMin,
});

const fr = (v) => String(v).replace('.', ',');
function shown(key, value, config) {
  const f = FIELDS[key];
  if (f.type === 'boolean') return value ? T('Oui', 'Yes') : T('Non', 'No');
  if (f.type === 'select') return f.list.find(([v]) => v === value)?.[1] ?? T('?', '?');
  if (f.type === 'string') return value ? T(value, value) : T('Aucune plage', 'None');
  if (f.price) {
    const sign = MONEYS[config.currency];
    return value ? T(`${fr(value)} ${sign}`, `${value} ${sign}`) : T('Pas renseigné', 'Not set');
  }
  return T(`${fr(value)} ${f.unit}`, `${value} ${f.unit}`);
}
const withUnit = (label, unit) =>
  unit ? T(`${label.fr} (${unit})`, `${label.en} (${unit})`) : label;

function fieldOf(key, value) {
  const { type, label, unit, min, max, list } = FIELDS[key];
  return {
    key,
    type,
    label: withUnit(label, unit),
    default: value,
    ...(type === 'select'
      ? { required: true, options: list.map(([v, l]) => ({ value: v, label: l })) }
      : {}),
    ...(type === 'number' ? { required: true, min, max } : {}),
    // Un champ vidé reste vide : c'est une façon de retirer les horaires de nuit.
    ...(type === 'string' ? { placeholder: T('22:00-06:00', '22:00-06:00') } : {}),
  };
}

const useful = (key, values) => !ONLY[key] || values[ONLY[key][0]] === ONLY[key][1];
/** Les champs d'un formulaire, sans les valeurs à saisir quand leur réglage est en automatique. */
export const formFields = (keys, values) =>
  keys.filter((key) => useful(key, values)).map((key) => fieldOf(key, values[key]));

/** Passer en manuel part de la valeur automatique du moment : rien ne change avant d'en saisir une autre. */
export function manualStart(observer, id, values) {
  const live = observer.snapshot().live?.decision.waters.find((w) => w.id === id);
  const now = tanksOf(observer.house, observer.config).find((t) => t.id === id)?.config;
  const change = { ...values };
  const start = (mode, key, value) => {
    if (values[mode] === 'man' && now?.[mode] !== 'man' && values[key] == null && value > 0)
      change[key] = value;
  };
  start('wh_time', 'wh_max_hours', Math.min(24, Math.ceil((live?.hours ?? 0) * 2) / 2));
  start('wh_power_mode', 'wh_power', Math.round(live?.power ?? 0));
  return change;
}

let chosen = 'general'; // menu affiché par les cartes « Tous les menus », jusqu'au prochain redémarrage

/** Contenu de la carte pour un menu, ou null pour les réglages rapides. */
export function menuCard(s, wanted, { button, open }) {
  const free = wanted === 'tous';
  const menus = menusOf(s);
  let menu = free ? chosen : wanted;
  if (!menus.some(([key]) => key === menu)) {
    if (!free) return null;
    menu = 'general';
  }
  const values = valuesOf(s, menu);
  const forms = formsOf(menu, values);
  const keys = [...new Set(forms.flatMap(([, list]) => list))];
  return {
    components: [
      { type: 'text', variant: 'heading', text: menus.find(([key]) => key === menu)[1] },
      keys.length
        ? {
            type: 'status',
            items: keys
              .filter((key) => useful(key, values))
              .map((key) => ({
                label: FIELDS[key].label,
                value: shown(key, values[key], values),
              })),
          }
        : {
            type: 'text',
            variant: 'body',
            text: T('Prix donnés par Gladys.', 'Prices given by Gladys.'),
          },
      ...forms.map(([label, list], i) =>
        button(label, `m_${menu}_${i}`, { fields: formFields(list, values) }),
      ),
      ...(free
        ? [
            button(T('Changer de menu', 'Change menu'), 'menu', {
              style: 'primary',
              fields: [
                {
                  key: 'menu',
                  type: 'select',
                  required: true,
                  label: T('Menu', 'Menu'),
                  default: menu,
                  options: menus.map(([value, label]) => ({ value, label })),
                },
              ],
            }),
          ]
        : []),
      ...(s.site ? [open(s.site)] : []),
    ],
  };
}

/** Choix d'un menu, ou enregistrement d'un de ses formulaires. Rend false si la clé n'est pas d'ici. */
export async function menuAction(observer, key, values) {
  const s = { house: observer.house, config: observer.config };
  const known = (menu) => menusOf(s).some(([name]) => name === menu);
  if (key === 'menu') {
    if (!known(values?.menu)) throw new Error('Menu inconnu');
    chosen = values.menu;
    return true;
  }
  const [, menu, n] = /^m_([a-z0-9]+)_(\d)$/.exec(key) ?? [];
  if (!menu) return false;
  const list = known(menu) ? formsOf(menu, valuesOf(s, menu))[Number(n)]?.[1] : null;
  if (!list || !values) throw new Error('Action inconnue');
  const config = {};
  const own = {};
  const given = /^wh/.test(menu) ? manualStart(observer, menu, values) : values;
  for (const name of list) {
    let value = given[name];
    if (value === undefined || value === null) continue;
    const { type } = FIELDS[name];
    if (type === 'number') value = Number(value);
    if (type === 'string') {
      const ranges = parseRanges(value);
      if (!ranges.length && (value.trim() || name !== 'night'))
        throw new Error('Écris les heures comme ceci : 22:00-06:00');
      value = formatRanges(ranges);
    }
    if (HOUSE[name]) own[HOUSE[name]] = value;
    else config[name] = value;
  }
  const change = configChange(config);
  if (TANK.test(menu))
    own.tanks = observer.house.tanks.map((t) => (t.id === menu ? { ...t, ...change } : t));
  if (Object.keys(own).length) await observer.setHouse({ ...observer.house, ...own });
  if (!TANK.test(menu) && Object.keys(change).length) await observer.saveConfig(change);
  return true;
}

/** Un formulaire seul, pour l'image de l'interface : un bouton, ou null s'il ne sert pas en ce moment. */
export function formButton(s, menu, n, button, label) {
  if (!menusOf(s).some(([key]) => key === menu)) return null;
  const values = valuesOf(s, menu);
  const form = formsOf(menu, values)[n];
  if (!form) return null;
  return button(label, `m_${menu}_${n}`, {
    fields: formFields(form[1], values),
  });
}
