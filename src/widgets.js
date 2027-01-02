// Cartes du tableau de bord. Boutons de mode visibles seulement en gestion manuelle.
import { money } from './argent.js';
import { placeName } from './cartes.js';
import { pieceOf } from './appareil.js';
import { distance } from './usages.js';
import { restartWhy } from './absence.js';
import { SURPRISES, surpriseStart } from './imprevu.js';
import { holdable, rangeOf, untilText } from './consigne.js';
import { createHash } from 'node:crypto';
import { itemsOf, roomOf } from './maison.js';
import { monthBack } from './bilan.js';
import { formFields, manualStart, menuAction, menuCard } from './menus.js';
import {
  PAGE_VIEWS,
  cardOf,
  dayButton,
  dayOf,
  pageAction,
  pageCard,
  sharp,
  viewOf,
} from './carte-page.js';
import { dayPages, drawFaces, drawPeopleDay, facePages } from './dessin-personnes.js';
import { drawBig, drawProgramme } from './dessin-programme.js';
import { drawHouse, roomFacts } from './vue.js';
import { drawDay, drawTank, heatings } from './eau.js';
import { drawThermostat } from './thermostat.js';
import { toPng } from './image.js';
import {
  GRAPHS,
  HOUSE_GRAPHS,
  drawGraph,
  drawHouseGraph,
  drawTotal,
  drawLive,
  drawMonth,
  drawYears,
  monthName,
  REPORTS,
  monthRows,
  STATE_GRAPHS,
  drawState,
  drawStateGraph,
  houseRows,
  amount,
  dayName,
  kwh,
  lasting,
} from './graphes.js';
import {
  HOUR,
  MIN,
  clock,
  dayClock,
  localDay,
  localTime,
  parseRanges,
  formatRanges,
} from './temps.js';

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

// Gladys n'accepte que des liens https : cette page renvoie vers l'adresse écrite après le « # »,
// que le navigateur n'envoie pas. GitHub Pages distingue les majuscules : garder « ThermoPilote ».
// Le bouton « Ouvrir » de Gladys, lui, se trompe depuis Gladys Plus : `browsable: false` le retire.
const DOOR = 'https://universaloverrun.github.io/ThermoPilote/ouvrir.html#';
const openButton = (site) => ({
  type: 'button',
  label: T('Ouvrir l’interface', 'Open the interface'),
  style: 'secondary',
  link: { url: `${DOOR}${site}` },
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

/** La liste, avec la valeur déjà choisie si elle n'y est pas (16:15, ou un jour lointain). */
const keeping = (list, value, from = '') =>
  !value || value < from || list.some((o) => o.value === value)
    ? list
    : [...list, { value, label: T(value.replace(':', 'h'), value) }];
/** L'heure du départ est passée, pas celle du retour. */
const underway = (abs, now) =>
  abs.on && localTime(abs.d1, abs.h1) <= now && now < localTime(abs.d2, abs.h2);

const pending = (snapshot) => ({
  ttl_seconds: 30,
  components: [
    {
      type: 'text',
      variant: 'body',
      text: snapshot.error
        ? T(cut(snapshot.error, 300), 'Gladys cannot be read. Open Thermopilote.')
        : T(
            'À faire : ouvrir l’interface, t’y connecter avec ton compte Gladys et dessiner ta maison. Son adresse est dans l’onglet Configuration de Thermopilote.',
            'To do: open the interface, sign in with your Gladys account and draw your home. Its address is in the Configuration tab of Thermopilote.',
          ),
    },
    ...(snapshot.site ? [openButton(snapshot.site)] : []),
  ],
});
const stale = (snapshot) => snapshot.now - snapshot.live.at > 5 * 60e3;
/**
 * Une info, une ligne : chaque phrase d'une carte va à la ligne. Gladys garde les retours à la ligne des
 * textes « body ». Le point d'un nom (« Ch. Nord ») ne coupe rien.
 */
export const perLine = (text, names = []) => {
  const dotted = names.filter((name) => /[.!?] /.test(name ?? ''));
  const hide = (name) => name.replace(/([.!?]) /g, '$1\u0000');
  return dotted
    .reduce((all, name) => all.replaceAll(name, hide(name)), text)
    .replace(/([.!?]) +(?=[\p{Lu}≈])/gu, '$1\n')
    .replaceAll('\u0000', ' ')
    .replace(/ *\n+ */g, '\n');
};
const inLines = (content, house) => {
  const names = house
    ? [...house.rooms, house.wh, ...(house.tanks ?? []), ...house.items].map((x) => x?.name ?? x?.n)
    : [];
  for (const c of content.components) {
    if (c.type !== 'text' || c.variant !== 'body') continue;
    c.text =
      typeof c.text === 'string'
        ? perLine(c.text, names)
        : Object.fromEntries(Object.entries(c.text).map(([k, v]) => [k, perLine(v, names)]));
  }
  return content;
};
const steadies = new WeakMap();
const STEADY = 5 * MIN;
/**
 * Consommations montrées par les cartes, rafraîchies ensemble toutes les 5 minutes : l'image, la case et la
 * phrase donnent ainsi la même valeur, d'une carte à l'autre. Un allumage ou un réglage les rafraîchit aussi.
 */
function steady(observer, s) {
  const { heaters, waters } = s.live.decision;
  const mark = JSON.stringify([
    localDay(new Date(s.now)),
    s.rev,
    s.price,
    s.tariff?.money,
    s.cheap.hours,
    [...heaters, ...waters].map((h) => h.real),
    [...Object.values(s.use), s.whole].map(
      (u) =>
        u && [
          u.reading,
          ...[u.today, u.days.at(-2), u.week, u.month].flatMap((p) => [p.cost == null, p.reading]),
        ],
    ),
  ]);
  const last = steadies.get(observer);
  if (last?.mark === mark && s.now >= last.at && s.now - last.at < STEADY)
    return { ...s, use: last.use, whole: last.whole };
  steadies.set(observer, { mark, at: s.now, use: s.use, whole: s.whole });
  return s;
}
/** Chiffres écrits dans une image et répétés dans une phrase : ils changent ensemble. */
const figures = (use) =>
  use && [
    lasting(use.today.hours),
    ...[use.today, use.week, use.month].flatMap((p) => [amount(p), money(p.cost)]),
  ];
/** `plans(settings)` : cette carte montre le programme, elle attend qu'il soit à jour. */
const withLive = (get, plans) => async (observer, request) => {
  if (plans?.(request?.settings ?? {})) await observer.settled();
  const fresh = observer.snapshot();
  if (!fresh.live) return inLines(pending(fresh));
  const s = steady(observer, fresh);
  card = cardOf(request?.settings);
  trial = Boolean(request?.trial);
  const content = inLines(get(s, request, observer), s.house);
  if (stale(s))
    content.components.unshift({
      type: 'text',
      variant: 'caption',
      text: T(`Valeurs anciennes : ${dayClock(s.live.at)}`, `Old values: ${dayClock(s.live.at)}`),
    });
  const image = content.components.find((c) => c.type === 'image');
  // Pour comparer, le dessin suffit : fabriquer son image ferait attendre celle d'une carte touchée.
  if (image && !trial) await imageOf(image.key).catch(() => {});
  // Gladys redessine une courbe à chaque lecture : on l'espace, un changement réel la relance.
  const curve = content.components.some((c) => c.type === 'chart');
  return { ttl_seconds: curve ? 300 : 60, ...content };
};

// Gladys garde une image d'après sa clé, et vide le cadre dès que la clé change : la carte
// clignote. La clé ne change donc que si le dessin a une vraie raison de changer.
//   now : tout de suite (réglage, plan, fenêtre, radiateur allumé ou éteint) ; soon : au plus toutes les 5 minutes
//   (alerte, dixièmes de degré) ; temps : tout de suite dès qu'une température a changé d'un quart de degré, pour que deux
//   cartes ne se contredisent pas ; le reste, au plus tous les quarts d'heure.
const SOON = 5 * MIN;
const LATER = 15 * MIN;
const DRIFT = 0.25; // °C
const drifted = (old = [], temps = []) =>
  temps.some((t, i) => (t == null) !== (old[i] == null) || Math.abs(t - old[i]) >= DRIFT - 1e-6);
const drawings = new Map(); // clé → { svg, png }
const shown = new Map(); // nom → dernier dessin donné à Gladys
let card = ''; // la carte qu'on est en train de dessiner : chacune a ses images, l'une ne recharge pas l'autre
let trial = false; // dessinée pour comparer seulement : l'écran ne la verra pas, sa dernière image reste la même
let missing = () => false;
/** `check(clé)` dit si une image a pu se perdre : elle est alors donnée sous une autre clé. */
export const watchImages = (check) => {
  missing = check;
};
export function picture(name, svg, { now: urgent, soon = null, temps = [] }, at, make = toPng) {
  const [must, may] = [JSON.stringify(urgent), JSON.stringify(soon)];
  const own = `${card}|${name}`;
  const last = shown.get(own);
  const gone = last && missing(last.key, trial);
  const age = last ? at - last.at : Infinity;
  const keep =
    last &&
    !gone &&
    drawings.has(last.key) &&
    (last.svg === svg ||
      (last.must === must &&
        !drifted(last.temps, temps) &&
        age >= 0 &&
        age < (last.may === may ? LATER : SOON)));
  // Chaque nouvelle image a une clé jamais donnée : Gladys nous la demande donc, et on sait qu'elle est arrivée.
  const turn = (last?.turn ?? -1) + (keep ? 0 : 1);
  const key = keep
    ? last.key
    : `${name}-${createHash('sha256').update(`${turn}${card}${svg}`).digest('hex').slice(0, 16)}`;
  // Même dessin sous une autre clé : l'image est déjà faite.
  const same = keep ? null : [...drawings.values()].find((d) => d.svg === svg);
  const drawing = drawings.get(key) ?? same ?? { svg, make };
  if (!keep && !trial) shown.set(own, { key, svg, must, may, temps, at, turn });
  drawings.delete(key);
  drawings.set(key, drawing);
  if (drawings.size > 150) drawings.delete(drawings.keys().next().value);
  return key;
}
/** L'image est faite avant d'annoncer sa clé : le cadre reste vide le moins longtemps possible. */
export const imageOf = (key) => {
  const drawing = drawings.get(key);
  if (!drawing) return null;
  drawing.png ??= drawing
    .make(drawing.svg)
    .then((png) => png.toString('base64'))
    .catch((e) => {
      drawing.png = null;
      throw e;
    });
  return drawing.png;
};

/** Ce qui mérite de rafraîchir les cartes sans attendre. */
export const moodOf = (s) =>
  s.live &&
  JSON.stringify([
    s.house.rooms.map((r) => ({ ...roomFacts(s, r), t: null })),
    s.live.decision.mode,
    s.peak?.name,
    s.live.decision.waters.map((w) => [w.on, w.real, w.next]),
    s.live.decision.trip?.back,
    Object.keys(s.house.stops).sort(),
  ]);

const SUMMER = T(
  'Été : tous les chauffages devraient être coupés. Observation : Thermopilote n’envoie encore aucune commande, coupe-les aussi dans Gladys.',
  'Summer: all heaters should be off. Observation: Thermopilote sends no command yet, turn them off in Gladys too.',
);
const SUMMER_ON = T(
  'Été : tous les chauffages restent coupés, même en hors-gel.',
  'Summer: all heaters stay off, frost protection included.',
);
const summerButton = (s) =>
  button(
    s.config.summer
      ? T('Fin de l’été', 'End of summer')
      : T('Été : tout couper', 'Summer: all off'),
    'ete',
    { params: { on: !s.config.summer }, confirm: true },
  );

/** Nom de chaque prix : long puis court, pour une case. */
const RATES = {
  price_hc: ['Heures creuses', 'Off-peak hours', 'H. creuses', 'Off-peak'],
  price_hp: ['Heures pleines', 'Peak hours', 'H. pleines', 'Peak'],
  price_sc: ['Heures super creuses', 'Super off-peak hours', 'Super creuses', 'Super off-peak'],
  price_base: ['Prix normal', 'Standard price', 'Prix normal', 'Standard'],
  price_we: ['Prix week-end', 'Weekend price', 'Week-end', 'Weekend'],
  price_blue_hc: ['Jour bleu, creuses', 'Blue day, off-peak', 'Bleu, creuses', 'Blue, off-peak'],
  price_blue_hp: ['Jour bleu, pleines', 'Blue day, peak', 'Bleu, pleines', 'Blue, peak'],
  price_white_hc: [
    'Jour blanc, creuses',
    'White day, off-peak',
    'Blanc, creuses',
    'White, off-peak',
  ],
  price_white_hp: ['Jour blanc, pleines', 'White day, peak', 'Blanc, pleines', 'White, peak'],
  price_red_hc: ['Jour rouge, creuses', 'Red day, off-peak', 'Rouge, creuses', 'Red, off-peak'],
  price_red_hp: ['Jour rouge, pleines', 'Red day, peak', 'Rouge, pleines', 'Red, peak'],
  price_peak: ['Pointe EJP', 'EJP peak', 'Pointe EJP', 'EJP peak'],
};

/** Heures creuses ou pleines, et jusqu'à quand. Mêmes teintes que les graphiques : vert et orange. */
const peakOf = ({ peak }) => {
  if (!peak) return null;
  const until = peak.until && clock(peak.until);
  const color = peak.dear ? 'danger' : peak.off ? 'success' : 'warning';
  const [fr, en, short, brief] = RATES[peak.key];
  return {
    long: until ? `${fr} jusqu’à ${until}` : fr,
    row: {
      label: T(fr, en),
      value: until ? T(`jusqu’à ${until}`, `until ${until}`) : T('toute la journée', 'all day'),
      color,
    },
    tile: {
      type: 'value',
      label: until ? T(`Jusqu’à ${until}`, `Until ${until}`) : T('Électricité', 'Electricity'),
      value: T(short, brief),
      color,
    },
  };
};

/** Les façons de nommer les pièces sur le dessin de la carte Maison. */
const NAMES = { cotes: 1, numeros: 1, chiffres: 1, bulles: 1 };

const FAULTS = {
  capteur: 'capteur en panne',
  temperature: 'sans température',
  fenetre: 'capteur de fenêtre en panne',
};
/**
 * L'état d'une pièce en quelques mots : { group, text, color, fault }. Une panne ne remplace pas l'état
 * du chauffage : elle passe le point en rouge et s'écrit à part (`fault`).
 */
export function roomState(s, room) {
  const facts = roomFacts(s, room);
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(room.id));
  const forced = heaters.length > 0 && heaters.every((h) => h.forced);
  const items = new Set(
    s.house.items
      .filter((i) => i.l === room.l && roomOf(s.house, i)?.id === room.id)
      .map((i) => i.id),
  );
  const wrong = s.live.faults.find((f) => items.has(f.key.split(':')[1]))?.key.split(':')[0];
  const state = heatState(s, { room, facts, heaters, forced });
  if (!wrong) return state;
  const known = wrong === 'capteur' && facts.estimated ? ', température estimée' : '';
  return {
    ...state,
    color: 'danger',
    fault: `${FAULTS[wrong] ?? 'chauffage à vérifier'}${known}`,
  };
}
/** 17.2 → « 17,2° ». */
const shortDegrees = (t) => `${String(Math.round(t * 10) / 10).replace('.', ',')}°`;
/** Ce que fait le chauffage, avec la température où il changera. Court : Gladys coupe les longues lignes. */
function heatState(s, { room, facts, heaters, forced }) {
  if (forced) return { group: 'forced', text: 'arrêt forcé', color: 'warning' };
  if (facts.window) return { group: 'window', text: 'fenêtre ouverte', color: 'info' };
  // Un contacteur partagé suit parfois une autre pièce : on ne donne alors pas de température.
  const h = heaters.find((x) => x.room === room.id && x.target != null);
  const known = h && facts.t != null && !h.unknown;
  if (facts.cool) return coolState({ facts, heaters, h: known ? h : null });
  if (facts.heating) {
    const stop = known ? h.bounds[1] : null;
    const ends = known && (!h.on || facts.t >= stop - 0.05);
    const text = h?.unknown
      ? 'chauffe 15 min par heure'
      : ends
        ? 'chauffe, arrêt bientôt'
        : `chauffe${known ? ` jusqu’à ${shortDegrees(stop)}` : ''}`;
    return { group: 'heating', text, color: 'warning' };
  }
  // Allumé, mais rien ne dit qu'il consomme : le même mot que sur la carte de la pièce.
  if (facts.flame === 'wait') return { group: 'heating', text: 'allumé', color: 'warning' };
  if (!heaters.length) return { group: 'none', text: 'sans chauffage', color: 'neutral' };
  if (facts.t == null) return { group: 'wrong', text: 'température inconnue', color: 'danger' };
  if (s.config.summer || facts.target == null)
    return { group: 'off', text: 'chauffage coupé', color: 'neutral' };
  if (heaters.every((x) => /^Assez chaud/.test(x.state))) {
    const start = known ? h.bounds[0] : null;
    const soon = known && facts.t <= start + 0.05;
    const text = soon
      ? 'éteint, repart bientôt'
      : `éteint${known ? `, repart à ${shortDegrees(start)}` : ''}`;
    return { group: 'warm', text, color: 'success' };
  }
  const rest = heaters.map((x) => /^Repos encore (\d+) min/.exec(x.state)?.[1]).find(Boolean);
  const text = rest
    ? `repart dans ${rest} min`
    : heaters.some((x) => /^Attend son tour/.test(x.state))
      ? 'attend son tour'
      : 'doit chauffer';
  return { group: 'wait', text, color: 'info' };
}

/** La même chose en été, avec une clim. */
function coolState({ facts, heaters, h }) {
  if (facts.flame === 'cold')
    return {
      group: 'cooling',
      text: `refroidit${h ? ` jusqu’à ${shortDegrees(h.bounds[1])}` : ''}`,
      color: 'info',
    };
  if (facts.t == null) return { group: 'wrong', text: 'température inconnue', color: 'danger' };
  if (facts.target == null) return { group: 'rest', text: 'clim éteinte', color: 'neutral' };
  if (!heaters.some((x) => /^Assez frais/.test(x.state)))
    return { group: 'wait', text: 'doit refroidir', color: 'info' };
  const text = `éteinte${h ? `, repart à ${shortDegrees(h.bounds[0])}` : ''}`;
  return { group: 'fresh', text, color: 'success' };
}

const GROUPS = {
  heating: 'Chauffe',
  cooling: 'Refroidit',
  wait: 'Doit chauffer',
  warm: 'Assez chaud',
  fresh: 'Assez frais',
  rest: 'Clim éteinte',
  window: 'Fenêtre ouverte',
  wrong: 'À vérifier',
  forced: 'Arrêt forcé',
  off: 'Chauffage coupé',
  none: 'Sans chauffage',
};
/** Une ligne par état, avec le nom des pièces. */
function byState(rooms) {
  return Object.entries(GROUPS).flatMap(([group, label]) => {
    // Une pièce en panne est aussi dans la ligne de son chauffage.
    const own = rooms.filter((r) => r.group === group || (group === 'wrong' && r.fault));
    if (!own.length && group !== 'heating') return [];
    const names = own.map((r) => r.name).join(', ');
    const value = !own.length
      ? 'aucune pièce'
      : group === 'wrong' && own.length === 1
        ? cut(`${names} : ${(own[0].fault ?? own[0].text).split(',')[0]}`, 40)
        : names.length <= 24
          ? names
          : `${own.length} pièces`;
    const color = own.find((r) => !r.fault)?.color ?? own[0]?.color ?? 'neutral';
    return [{ label, value, color: group === 'wrong' ? 'danger' : color }];
  });
}

/** Pourquoi la relance part maintenant, pour qu'un chauffage en marche dans une maison vide s'explique. */
const early = (trip) => (restartWhy(trip) ? `${restartWhy(trip)}.` : '');

/** Le mode de la maison en une phrase. */
function houseText(s) {
  const { mode, why, phase, trip } = s.live.decision;
  const manual = why === 'Mode choisi à la main';
  if (phase.phase === 'away')
    return `Maison vide : chauffage réduit jusqu’au retour, ${dayClock(trip.back)}.`;
  if (phase.phase === 'restart')
    return `La maison se réchauffe${trip.eco ? ' en Éco' : ''} pour le retour, ${dayClock(trip.back)}. ${early(trip)}`.trim();
  if (manual) return `Mode ${mode}, choisi à la main.`;
  if (mode === 'Absence') return `${why} : chauffage réduit.`;
  return `Mode ${mode} : ${why}.`;
}

const house = withLive((s, { settings }) => {
  const many = s.house.rooms.length > 10; // la liste s'arrête à 10 : les numéros n'y seraient pas tous
  const asked = Object.hasOwn(NAMES, settings?.names ?? '') ? settings.names : 'cotes';
  const names = asked === 'numeros' && many ? 'cotes' : asked;
  const rooms = s.house.rooms.map((room) => ({
    ...roomState(s, room),
    id: room.id,
    name: room.name,
  }));
  // Une pièce sans chauffage garde sa bulle, mais n'a rien à dire dans la liste. Avec des numéros, la
  // liste reste entière : elle donne le nom de chaque numéro.
  const heated = rooms.filter((r) => r.group !== 'none');
  const listed = names === 'numeros' || !heated.length ? rooms : heated;
  const rows =
    names === 'chiffres'
      ? byState(listed)
      : listed.slice(0, 10).map(({ id, name, text, color }, n) => {
          // La température est déjà écrite dans l'image, sauf quand elle montre des numéros.
          const temp = degrees(s.live.temps[id]).replace(' °C', '°');
          // Sur les côtés, l'image écrit aussi la température visée.
          const short =
            (names === 'cotes' ? text.replace(/,? (jusqu’à|repart à) [\d,]+°$/, '') : text) +
            (s.live.others?.[id] ? ', autre chaleur' : '');
          const value = cut(names === 'numeros' ? `${temp} · ${text}` : short, 40);
          const label = names === 'numeros' ? `${n + 1} · ${name}` : name;
          // Sur un téléphone, une ligne trop longue perd sa fin : mieux vaut raccourcir le nom.
          return { label: cut(label, Math.max(10, 44 - value.length)), value, color };
        });
  const broken = rooms.filter((r) => r.fault);
  const same = new Set(broken.map((r) => r.fault)).size === 1;
  const who = broken.map((r) => r.name).join(', ');
  // La liste par état dit déjà la panne d'une seule pièce.
  const note =
    broken.length > (names === 'chiffres' ? 1 : 0)
      ? cut(same ? `${who} : ${broken[0].fault}` : `À vérifier : ${who}`, 80)
      : '';
  // Gladys place un petit texte tout en haut de la carte : la note suit donc la phrase, sur la liste.
  const facts = s.house.rooms.map((r) => roomFacts(s, r));
  const reasons = {
    now: [
      s.rev,
      s.config.summer,
      s.config.look,
      s.config.floors,
      facts.map((f) => [f.flame, f.window, f.other, f.stop, f.lost, f.low, f.early]),
      s.live.openings?.filter((o) => o.ok && o.open).map((o) => o.id),
      ['bulles', 'cotes'].includes(names) && facts.map((f) => f.target), // « Cible 17° » y est écrit
    ],
    soon: facts.map((f) => [f.t, f.target, f.alert]),
    temps: facts.map((f) => f.t),
  };
  return {
    components: [
      ...(peakOf(s) ? [peakOf(s).tile] : []),
      {
        type: 'text',
        variant: 'body',
        text: s.config.summer
          ? s.config.control
            ? SUMMER_ON
            : SUMMER
          : cut(
              `${s.config.control ? '' : 'Observation. '}${houseText(s)}\n${stopsText(s)}${note ? `\n${note}.` : ''}`
                .replace(/\s*\n+/g, '\n')
                .trim(),
              300,
            ),
      },
      ...(rows.length
        ? [
            {
              type: 'image',
              key: picture(`maison-${names}`, drawHouse(s, { names }), reasons, s.now),
              fit: 'contain',
              alt: T(
                'La maison vue de biais, avec la température de chaque pièce',
                'The home seen at an angle, with each room temperature',
              ),
            },
            { type: 'status', items: rows },
            ...(note && s.config.summer ? [{ type: 'text', variant: 'caption', text: note }] : []),
          ]
        : []),
      ...(s.config.auto || s.config.summer
        ? []
        : MODES.map(([key, mode]) =>
            button(mode, key, { style: s.house.manual === mode ? 'primary' : 'secondary' }),
          )),
      ...(s.site && (s.config.auto || s.config.summer) ? [openButton(s.site)] : []),
    ],
  };
});

/** Change quand les coûts apparaissent ou changent de monnaie, pas à chaque centime. */
const priceKey = (s) => [s.tariff.money, s.price !== null];
/** Coût d'une heure à cette puissance, ou rien sans prix. */
const hourly = (s, power, options) =>
  s.price === null || !(power >= 50)
    ? ''
    : money((power / 1000) * s.price, s.tariff.money, options);
/** Le graphique de toute la maison choisi dans les réglages de la carte, sinon la liste des pièces. */
/** Période choisie avec les boutons du bilan. Oubliée au bout d'une heure : la carte revient à son réglage. */
const YEARS = 4; // années comparées
const periodOf = (observer, kind, now) => {
  const { period, periodAt } = viewOf(observer, card);
  const { months, years } = observer.periods();
  const asked = period && now - periodAt < HOUR ? period : kind;
  if (asked === 'mois') return localDay(new Date(now)).slice(0, 7);
  if (asked === 'dernier') return monthBack(now, 1);
  return [...months, ...years, 'annees'].includes(asked) ? asked : 'jours';
};
const periodName = (period) =>
  ({
    jours: T('30 derniers jours', 'Last 30 days'),
    annees: T('Comparer les années', 'Compare years'),
  })[period] ??
  (period.length === 4
    ? T(`Année ${period}`, `Year ${period}`)
    : T(
        monthName(period),
        new Date(`${period}-15T12:00`).toLocaleDateString('en-GB', {
          month: 'long',
          year: 'numeric',
        }),
      ));
const reportImage = (s, observer, kind) => {
  const period = periodOf(observer, kind, s.now);
  const style = { look: s.config.look, sign: s.tariff.money };
  const list = period === 'annees' ? observer.periods().years.slice(0, YEARS) : [period];
  const report = monthRows(
    s,
    'jours',
    /^\d{4}-/.test(period) ? observer.monthOf(period) : undefined,
  );
  if (period === 'annees' || period.length === 4) {
    const years = observer.yearsOf(list);
    if (!years.length) return null;
    return shownReport(
      s,
      period,
      drawYears(years, style),
      years.map((y) => y.year),
    );
  }
  if (!report) return null;
  return shownReport(
    s,
    period,
    drawMonth(report, style),
    report.rows.map((r) => r.name),
  );
};
// Les chiffres bougent sans arrêt dans le mois : le style et le jour, eux, comptent tout de suite.
const shownReport = (s, period, svg, names) => ({
  type: 'image',
  key: picture(
    `bilan-${period}`,
    svg,
    { now: [s.config.look, priceKey(s), localDay(new Date(s.now))] },
    s.now,
  ),
  fit: 'contain',
  alt: cut(`${periodName(period).fr} : ${names.join(', ')}`, 100),
});
/** Une période plus tôt, une plus tard, toutes dans une liste, et le retour aux 30 derniers jours. */
const periodButtons = (s, observer, kind) => {
  const period = periodOf(observer, kind, s.now);
  const { months, years } = observer.periods();
  const current = localDay(new Date(s.now)).slice(0, 7);
  const list = period.length === 4 ? years : months;
  const i = list.indexOf(period === 'jours' ? current : period);
  const go = (key, to, label) =>
    to && button(label(periodName(to)), key, { params: { period: to } });
  return [
    period === 'annees'
      ? null
      : go('bilan_avant', list[i + 1], ({ fr, en }) => T(`‹ ${fr}`, `‹ ${en}`)),
    period === 'annees' || period === 'jours'
      ? null
      : go('bilan_suite', list[i - 1], ({ fr, en }) => T(`${fr} ›`, `${en} ›`)),
    button(T('Choisir la période', 'Choose period'), 'bilan', {
      fields: [
        {
          key: 'period',
          type: 'select',
          required: true,
          label: T('Période', 'Period'),
          default: period,
          options: [...new Set(['jours', 'annees', ...years, period, ...months])].map((value) => ({
            value,
            label: periodName(value),
          })),
        },
      ],
    }),
    period === 'jours'
      ? null
      : button(periodName('jours'), 'bilan_jours', { params: { period: 'jours' } }),
  ].filter(Boolean);
};

const houseGraph = (s, kind, observer) => {
  if (['direct', 'total'].includes(kind) || !Object.hasOwn(HOUSE_GRAPHS, kind ?? '')) return null;
  if (Object.hasOwn(REPORTS, kind)) return reportImage(s, observer, kind);
  const { rows, temps } = houseRows(s);
  if (!(kind === 'courbe' ? temps : rows).length) return null;
  const ranges = parseRanges(s.cheap.hours);
  const svg = drawHouseGraph(kind, {
    rows,
    temps,
    ranges,
    now: s.now,
    look: s.config.look,
    sign: s.tariff.money,
  });
  const names = (kind === 'courbe' ? temps : rows).map((r) => r.name);
  return {
    type: 'image',
    key: picture(
      `maison-${kind}`,
      svg,
      {
        now: [
          names,
          s.config.look,
          s.cheap.hours,
          localDay(new Date(s.now)),
          priceKey(s),
          rows.map((r) => r.use && figures(r.use)),
        ],
      },
      s.now,
    ),
    fit: 'contain',
    alt: cut(`${HOUSE_GRAPHS[kind]} : ${names.join(', ')}`, 200),
  };
};
/** Appareils en arrêt forcé, en clair : « Arrêt forcé : Salon, Chauffe-eau. ». */
const stopsText = (s) => {
  const { waters, heaters } = s.live.decision;
  const names = [
    ...waters.filter((w) => w.forced).map((w) => w.name),
    ...s.house.rooms
      .filter((r) => heaters.some((h) => h.forced && h.rooms.includes(r.id)))
      .map((r) => r.name),
  ];
  return names.length ? `Arrêt forcé : ${names.join(', ')}. ` : '';
};
const resume = (id) =>
  button(T('Réactiver', 'Turn back on'), 'marche', {
    style: 'primary',
    confirm: true,
    params: { id },
  });
/** Quand personne n'est là, « Température ou mode » est caché : l'arrêt forcé garde son bouton. */
const force = (id) =>
  button(T('Arrêt forcé', 'Force off'), 'arret', { confirm: true, params: { id } });
/** Ligne du chauffe-eau : ce qu'il fait en vrai, sinon pourquoi il est éteint. */
const waterName = ({ name }) => (name === 'Chauffe-eau' ? T(name, 'Water heater') : cut(name, 24));
const waterRow = (water) => {
  const heats = water.real && (water.realPower == null || water.realPower >= 50);
  const value = water.forced
    ? water.real
      ? 'Arrêt forcé, encore allumé'
      : 'Arrêt forcé'
    : heats
      ? `Chauffe${water.realPower == null ? '' : `, ${watts(water.realPower)}`}`
      : water.real
        ? 'Allumé, mais ne consomme pas'
        : water.on
          ? 'Chauffe demandée'
          : water.real == null
            ? 'État inconnu'
            : 'Éteint';
  return { label: waterName(water), value, color: heats ? 'warning' : 'neutral' };
};
/** Consommation en direct : les chauffe-eau, puis chaque pièce chauffée, avec sa couleur habituelle. */
export const liveRows = (s) => {
  const { waters, heaters } = s.live.decision;
  const rooms = [...s.house.rooms]
    .sort((a, b) => Boolean(s.use[b.id]) - Boolean(s.use[a.id]))
    .map((room, i) => ({ room, name: room.name, slot: i + 1 }));
  return [
    ...waters
      .filter((w) => w.dev)
      .map((w) => ({
        name: w.name,
        slot: w.id === 'wh' ? 0 : rooms.length + Number(w.id.slice(2)) - 1,
        list: [{ ...w, changedAt: w.reading?.changedAt ?? w.changedAt }],
      })),
    ...rooms.map((r) => {
      const mine = new Set(
        itemsOf(s.house, r.room, 'heater')
          .filter((i) => i.dev)
          .map((i) => i.id),
      );
      return {
        name: r.name,
        slot: r.slot,
        list: heaters
          .filter((h) => h.ids.some((id) => mine.has(id)))
          .map((h) => ({ ...h, share: h.ids.filter((id) => mine.has(id)).length / h.ids.length })),
      };
    }),
    // Appareils seulement mesurés : Thermopilote ne sait pas s'ils sont allumés, seulement ce qu'ils prennent.
    ...(s.house.plugs ?? []).flatMap((p, i) => {
      const seen = s.live.plugs?.[p.id];
      return seen
        ? [
            {
              name: p.name || 'Appareil mesuré',
              slot: rooms.length + 1 + (s.house.tanks?.length ?? 0) + i,
              list: [{ realPower: seen.power, readAt: seen.powerAt }],
            },
          ]
        : [];
    }),
  ]
    .filter((r) => r.list.length)
    .map(({ name, slot, list }) => {
      const { value, estimated } = powerNow(list, s.now);
      const idle = value !== null && !estimated && value < 50 && list.some((h) => h.real);
      return { name, slot, value, estimated, idle };
    });
};
/** Ce que prennent les appareils seulement mesurés : ils ont leur propre ligne. */
const pluggedIn = (s) =>
  Object.values(s.live.plugs ?? {}).reduce((sum, p) => sum + (p.power ?? 0), 0);
/** Carte Énergie, présentation « En direct » : ce que chaque pièce consomme maintenant. */
const direct = (s) => {
  const rows = liveRows(s);
  const { power } = s.live.decision;
  if (!rows.length)
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T('Aucun chauffage relié à Gladys.', 'No heater linked to Gladys.'),
        },
      ],
    };
  const names = (test) => rows.filter(test).map((r) => r.name);
  const [idle, lost] = [names((r) => r.idle), names((r) => r.value === null)];
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
  const rough = rows.some((r) => r.estimated);
  const svg = drawLive({ rows, look: s.config.look });
  const said = [
    stopsText(s).trim(),
    idle.length ? `${idle.join(', ')} : allumé, mais ne consomme rien en ce moment.` : '',
    lost.length ? `${lost.join(', ')} : puissance inconnue.` : '',
    rough ? '≈ : valeur estimée.' : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    components: [
      // Le total est écrit dans l'image, refaite à chaque nouvelle mesure.
      ...hourTile(s, total),
      ...(power.meter == null
        ? []
        : [
            {
              type: 'value',
              label: T('Autres usages', 'Other uses'),
              value: `≈ ${watts(Math.max(0, power.other - pluggedIn(s))).slice(0, -2)}`,
              unit: 'W',
            },
            {
              type: 'value',
              label: T('Lu au compteur', 'On the meter'),
              value: Math.round(power.meter),
              unit: 'W',
            },
          ]),
      {
        type: 'image',
        key: picture(
          'maison-direct',
          svg,
          { now: [s.config.look, rows.map((r) => [r.name, r.value, r.estimated])] },
          s.now,
        ),
        fit: 'contain',
        alt: cut(
          `En ce moment : ${rows.map((r) => `${r.name} ${r.value === null ? '?' : watts(r.value)}`).join(', ')}`,
          200,
        ),
      },
      ...(said ? [{ type: 'text', variant: 'body', text: cut(said, 300) }] : []),
    ],
  };
};
/** Carte Énergie, présentation « Total de la maison » : tout ce que voit le compteur général. */
const total = (s) => {
  const use = s.whole;
  if (!use)
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T(
            'Choisis d’abord le compteur général dans l’interface, onglet Appareils.',
            'First pick the main meter in the interface, Devices tab.',
          ),
        },
      ],
    };
  const { meter } = s.live.decision.power;
  const peak = peakOf(s);
  const svg = drawTotal({ use, look: s.config.look, sign: s.tariff.money });
  const said = [
    peak ? `${peak.long}.` : '',
    meter === null ? 'Compteur général muet en ce moment.' : '',
    use.reading
      ? `Historique de Gladys en cours de lecture${s.back?.busy ? ` (${s.back.percent} %)` : ''}.`
      : use.since > s.now - 6 * 24 * HOUR
        ? `Compté depuis le ${dayClock(use.since)}.`
        : '',
  ];
  return {
    components: [
      ...(meter === null ? [] : [nowTile({ value: Math.round(meter) }), ...hourTile(s, meter)]),
      {
        type: 'image',
        key: picture(
          'maison-total',
          svg,
          { now: [s.config.look, localDay(new Date(s.now)), figures(use), priceKey(s)] },
          s.now,
        ),
        fit: 'contain',
        alt: cut(
          `Toute la maison. Aujourd’hui : ${amount(use.today)} kWh. Hier : ${amount(use.days.at(-2))} kWh. 7 derniers jours : ${amount(use.week)} kWh.`,
          200,
        ),
      },
      ...(said.some(Boolean)
        ? [{ type: 'text', variant: 'body', text: cut(said.filter(Boolean).join('\n'), 300) }]
        : []),
    ],
  };
};
const energy = withLive((s, { settings }, observer) => {
  if (settings?.graph === 'direct') return direct(s);
  if (settings?.graph === 'total') return total(s);
  const { power, waters, heaters } = s.live.decision;
  const tanks = waters.filter((w) => w.dev);
  const name = (h) =>
    s.house.rooms
      .filter((r) => h.rooms.includes(r.id))
      .map((r) => r.name)
      .join(' + ');
  const image = houseGraph(s, settings?.graph, observer);
  const peak = peakOf(s);
  // La réserve prise en attendant le compteur n'est pas un vrai manque de puissance : on montre une estimation.
  const waiting = power.late && !power.over;
  // Sous un graphique : l'heure creuse et ce qui cloche. Les phrases et les boutons du chauffe-eau sont sur sa carte.
  const brief = [
    stopsText(s).trim(),
    peak ? `${peak.long}.` : '',
    power.over ? 'La maison dépasse sa puissance maximale.' : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    components: [
      // Une seule consommation : celle du compteur. Sans lui, ce qui est prévu.
      power.meter == null
        ? {
            type: 'value',
            label: T('Conso prévue', 'Expected use'),
            value: Math.round(power.total),
            unit: 'W',
            color: power.over ? 'danger' : 'primary',
          }
        : {
            type: 'value',
            label: T('En ce moment', 'Right now'),
            value: Math.round(power.meter),
            unit: 'W',
            color: power.over ? 'danger' : 'primary',
          },
      {
        type: 'value',
        // 15 caractères au plus : au-delà, un téléphone coupe le libellé.
        label: waiting ? T('Dispo estimé', 'Est. available') : T('Disponible', 'Available'),
        value: waiting ? `≈ ${watts(power.guess).slice(0, -2)}` : Math.round(power.left),
        unit: 'W',
      },
      ...(image
        ? brief
          ? [{ type: 'text', variant: 'body', text: cut(brief, 300) }]
          : []
        : bodyText(
            `${stopsText(s).trim()}${waiting && power.left < 100 ? ' Compteur en retard : j’attends sa mesure avant d’allumer autre chose.' : ''}`,
          )),
      ...(image
        ? [image]
        : heaters.length || peak
          ? [
              {
                type: 'status',
                items: [
                  ...tanks.map(waterRow),
                  ...(peak ? [peak.row] : []),
                  ...heaters.slice(0, 9 - Math.max(1, tanks.length)).map((h) => ({
                    label: cut(name(h), 40),
                    value: cut(
                      h.on
                        ? h.cool
                          ? 'Refroidit'
                          : h.water
                            ? 'Vanne ouverte'
                            : `Chauffe, ${watts(h.realPower >= 50 ? h.realPower : h.power)}`
                        : h.state,
                      40,
                    ),
                    color: h.on ? 'warning' : 'neutral',
                  })),
                ],
              },
            ]
          : []),
      ...(Object.hasOwn(REPORTS, settings?.graph ?? '')
        ? periodButtons(s, observer, settings.graph)
        : []),
    ],
  };
});

/** « Depuis 18h02 », ou avec le jour si ce n'est pas aujourd'hui. Vide tant que le changement n'a pas été vu. */
const since = (at, now) =>
  !at ? '' : localDay(at) === localDay(now) ? ` depuis ${clock(at)}` : ` depuis ${dayClock(at)}`;
const sinceEn = (at, now) => since(at, now).replace('depuis', 'since');

/**
 * Qui est à la maison, et depuis quand : un portrait par personne, ou la journée de chacun. Une personne suivie
 * « par bouton » change d'ici.
 */
function people(s, observer, daily) {
  const all = s.live.people.map((p) => ({ ...p, photo: observer.photoOf(p) }));
  if (!all.length)
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T(
            'Ajoute les personnes dans l’interface, onglet Personnes.',
            'Add people in the interface, People tab.',
          ),
        },
        ...(s.site ? [openButton(s.site)] : []),
      ],
    };
  const { look } = s.config;
  const pages = (daily ? dayPages : facePages)(all);
  const page = (viewOf(observer, card).folk ?? 0) % pages;
  const svg = (daily ? drawPeopleDay : drawFaces)(
    { people: all, now: s.now, next: s.programme?.people },
    { page, look },
  );
  const said = (word, from) =>
    cut(all.map((p) => `${p.name} : ${word(p)}${from(p.at, s.now)}`).join(', '), 100);
  return {
    components: [
      {
        type: 'image',
        key: picture(
          `${daily ? 'journees' : 'presents'}-${page}`,
          svg,
          {
            now: [look, localDay(s.now), all.map((p) => [p.id, p.name, p.in, p.at, p.photo])],
            // La journée avance : sa ligne de l'heure aussi.
            soon: daily ? Math.floor(s.now / SOON) : null,
          },
          s.now,
          (drawing) => toPng(drawing, 3),
        ),
        fit: 'contain',
        alt: T(
          said((p) => (p.in ? 'présent' : 'absent'), since),
          said((p) => (p.in ? 'home' : 'away'), sinceEn),
        ),
      },
      ...(pages > 1
        ? [
            button(T('Autres personnes', 'Other people'), 'suivantes', {
              params: { page: (page + 1) % pages },
            }),
          ]
        : []),
      ...all
        .filter((p) => p.how === 'button')
        .slice(0, pages > 1 ? 3 : 4)
        .map((p) =>
          button(
            p.in
              ? T(`${cut(p.name, 14)} : absent`, `${cut(p.name, 14)}: away`)
              : T(`${cut(p.name, 14)} : présent`, `${cut(p.name, 14)}: home`),
            `p_${s.house.people.findIndex((o) => o.id === p.id)}`,
            { params: { id: p.id, in: !p.in } },
          ),
        ),
    ],
  };
}

const absence = withLive(
  (s, request, observer) => {
    const view = request?.settings?.view;
    return /^personnes/.test(view ?? '')
      ? people(s, observer, view === 'personnes_jour')
      : planned(s);
  },
  ({ view }) => view === 'personnes_jour',
);
function planned(s) {
  const { abs } = s.house;
  const { trip, phase } = s.live.decision;
  // Absence commencée : on ne change que le retour. Son départ est passé, donc absent de la liste des
  // jours : le redemander le remettait à aujourd'hui, et arrêtait l'absence jusqu'à l'heure du départ.
  const leaving = underway(abs, s.now);
  const list = days(s.now);
  const date = (n, label, value, wanted, other) => {
    const day = keeping(list, abs[`d${n}`], localDay(new Date(s.now)));
    const hour = keeping(HOURS, abs[`h${n}`]);
    const select = { type: 'select', required: true };
    return [
      {
        ...select,
        key: `d${n}`,
        label: label[0],
        options: day,
        default: within(day, wanted, other),
      },
      { ...select, key: `h${n}`, label: label[1], options: hour, default: value },
    ];
  };
  const form = button(
    leaving
      ? T('Changer le retour', 'Change return')
      : abs.on
        ? T('Changer les dates', 'Change dates')
        : T('Prévoir une absence', 'Plan an absence'),
    'absence',
    {
      style: abs.on ? 'secondary' : 'primary',
      fields: [
        ...(leaving
          ? []
          : date(
              1,
              [T('Jour du départ', 'Departure day'), T('Heure du départ', 'Departure time')],
              abs.h1,
              abs.d1,
              list[0].value,
            )),
        ...date(
          2,
          [T('Jour du retour', 'Return day'), T('Heure du retour', 'Return time')],
          abs.h2,
          abs.d2,
          list[2].value,
        ),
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
            ? phase.phase === 'restart'
              ? `${phase.text}. ${early(trip)} ${trip.why}`
              : `${phase.phase === 'before' ? 'Absence prévue' : phase.text}. ${trip.why} ${trip.basis}`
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
                  label: trip.eco
                    ? T('Relance en Éco', 'Restart in Eco')
                    : T('Relance du chauffage', 'Heating restarts'),
                  value: s.config.summer
                    ? T('Aucune, c’est l’été', 'None, summer')
                    : dayClock(trip.start),
                },
                // Quelqu'un est là : la carte du chauffe-eau dit la vraie prochaine chauffe.
                ...(phase.phase === 'home'
                  ? []
                  : [
                      {
                        // Pas encore parti : l'eau chauffe d'ici là comme d'habitude, et sa carte dit quand.
                        label:
                          phase.phase === 'before'
                            ? T('Eau chaude pour le retour', 'Hot water for the return')
                            : T('Prochaine chauffe de l’eau', 'Next water heating'),
                        value: s.live.decision.water.forced
                          ? T('Aucune, arrêt forcé', 'None, forced off')
                          : trip.waterAt
                            ? trip.waterAt <= s.now
                              ? T('Heures creuses en cours', 'Off-peak hours now')
                              : dayClock(trip.waterAt)
                            : T('Au retour', 'On return'),
                      },
                    ]),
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
}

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
 * intégration dans les réglages d'une carte : les places fixes de cartes.js y suppléent. Les anciens
 * numéros restent valables, avec leur choix fait sur la carte.
 */
export const WATER_CARD = { id: 'wh', name: 'Chauffe-eau' };
const isWater = (found) => /^wh\d?$/.test(found?.id ?? '');
const tankCard = (house, card) => {
  const tank = card === 'wh' ? { id: 'wh', ...house.wh } : house.tanks?.find((t) => t.id === card);
  return tank && { id: tank.id, name: tank.name ?? WATER_CARD.name };
};
/** La pièce ou le chauffe-eau qui porte ce nom, même abrégé ou avec une petite faute. */
const named = (house, name) => {
  const wanted = plain(name);
  const all = [
    ...house.rooms,
    ...['wh', ...(house.tanks ?? []).map((t) => t.id)].map((id) => tankCard(house, id)),
  ].map((r) => ({ r, text: plain(typeof r.name === 'string' ? r.name : r.name.fr) }));
  const only = (list) => (list.length === 1 ? list[0].r : undefined);
  const near = (limit) => all.filter(({ text }) => distance(text, wanted) <= limit);
  return (
    all.find(({ text }) => text === wanted)?.r ??
    only(all.filter(({ text }) => text.startsWith(wanted))) ??
    only(near(1)) ??
    (wanted.length >= 6 ? only(near(2)) : undefined)
  );
};
export function cardRoom(house, { card = '1', room: name, device } = {}) {
  const piece = pieceOf(device);
  if (piece)
    return /^wh\d?$/.test(piece) ? tankCard(house, piece) : house.rooms.find((r) => r.id === piece);
  if (/^wh\d?$/.test(house.cards[card] ?? '')) return tankCard(house, house.cards[card]);
  const chosen = house.rooms.find((r) => r.id === house.cards[card]);
  if (chosen) return chosen;
  const wanted = plain(name);
  if (!CARDS.includes(card) && !wanted)
    return /^wh\d?$/.test(card) ? tankCard(house, card) : house.rooms.find((r) => r.place === card);
  if (wanted) return named(house, name);
  const heated = house.rooms.filter((r) => itemsOf(house, r, 'heater').length);
  const rest = house.rooms.filter((r) => !heated.includes(r));
  return [...heated, ...rest][Number(card) - 1];
}

const roomButton = (s, card) =>
  button(T('Choisir quoi afficher', 'Pick what to show'), 'piece', {
    style: 'primary',
    params: { card },
    fields: [
      {
        key: 'room',
        type: 'select',
        required: true,
        label: T('Pièce', 'Room'),
        options: [
          ...s.house.rooms.map((r) => ({ value: r.id, label: { fr: r.name, en: r.name } })),
          ...s.live.decision.waters
            .filter((w) => w.dev)
            .map((w) => ({ value: w.id, label: waterName(w) })),
        ],
      },
    ],
  });

const sinceText = (use, s) =>
  use.reading
    ? `Historique de Gladys en cours de lecture${s.back?.busy ? ` (${s.back.percent} %)` : ''}.`
    : s.now - use.since < 30 * 24 * HOUR
      ? `Compté depuis le ${dayClock(use.since)}.`
      : '';
const OLD = 15 * MIN;
/**
 * Ce que ça consomme en ce moment, d'après les disjoncteurs. `list` : contacteurs, avec `share` pour
 * un contacteur partagé entre deux pièces. Le disjoncteur mesure en retard : juste après un changement,
 * la puissance habituelle est montrée, marquée comme estimée. Ce n'est que de l'affichage. Une mesure
 * absente ou ancienne n'est jamais montrée à 0 W.
 */
export const powerNow = (list, now) => {
  const unknown = (note) => ({ value: null, estimated: false, note });
  if (!list.length || list.some((h) => h.real == null && h.realPower == null))
    return unknown('Puissance inconnue en ce moment. ');
  let sum = 0;
  let oldest = now;
  let estimated = false;
  let typed = false;
  for (const { real, realPower, power = 0, readAt, changedAt, share = 1 } of list) {
    const [read, changed] = [readAt ?? 0, changedAt ?? 0];
    const recent = now - changed <= OLD;
    if (real === false) {
      // Éteint : la dernière mesure peut dater d'avant l'arrêt.
      if (realPower == null || read <= changed + 5 * MIN) {
        if (realPower != null && read <= changed && recent) estimated = true;
        continue;
      }
    } else if (realPower == null) {
      if (!power) return unknown('Allumé, mais ce contacteur ne mesure pas la puissance. ');
      // Aucune mesure : la puissance saisie.
      estimated = typed = true;
      sum += power * share;
      continue;
    }
    // Un 0 W lu dans la minute de l'allumage est encore l'ancienne valeur.
    else if (read <= changed || (realPower < 50 && read <= changed + MIN)) {
      if (!recent) return unknown('Allumé, mais aucune mesure de puissance depuis l’allumage. ');
      estimated = true;
      sum += power * share;
      continue;
    }
    sum += realPower * share;
    if (real) oldest = Math.min(oldest, read);
  }
  const minutes = Math.floor((now - oldest) / MIN);
  return {
    value: Math.round(sum),
    estimated,
    note: typed
      ? 'Puissance estimée : aucune mesure. '
      : estimated
        ? 'Puissance estimée, en attendant la mesure du disjoncteur. '
        : now - oldest > OLD
          ? `Dernière mesure de puissance il y a ${minutes < 120 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`}. `
          : '',
  };
};
/** Les trois cases d'une carte « Consommation » : en ce moment, aujourd'hui, hier. */
const nowTile = (power) => ({
  type: 'value',
  label: T('En ce moment', 'Right now'),
  ...(power.value === null
    ? { value: T('Inconnue', 'Unknown') }
    : {
        value: power.estimated ? `≈ ${watts(power.value).slice(0, -2)}` : power.value,
        unit: 'W',
        ...(power.value >= 50 ? { color: 'warning' } : {}),
      }),
});
/** Case « Coût par heure », seulement si quelque chose consomme et que le prix est connu. */
const hourTile = (s, power) =>
  hourly(s, power)
    ? [{ type: 'value', label: T('Coût par heure', 'Cost per hour'), value: hourly(s, power) }]
    : [];
/** Ce que chaque dessin écrit déjà : la carte ne le répète pas. */
const WRITTEN = {
  cadran: ['today', 'hours'],
  anneau: ['week', 'month'],
  anneaux: ['today', 'hours'],
  thermo: ['hours'],
};
const writtenIn = ([image]) => WRITTEN[image?.key?.split('-')[0]] ?? [];
/** Temps de chauffe du jour, pas avant d'avoir relu le début de la journée. */
const heated = (use) => (use.today.reading ? '…' : lasting(use.today.hours));
/** Consommation et coût, une ligne par période, sans ce que le dessin montre. */
/**
 * Jour ou période choisis sur la carte d'une pièce : une date, « 7 » ou « 30 ». Rien : aujourd'hui. Oublié au bout
 * d'une heure, la carte revient alors à son dessin habituel.
 */
const shownUse = (observer, id, use, now) => {
  const { to, at } = viewOf(observer, card).uses?.[id] ?? {};
  if (!to || now - at >= HOUR) return null;
  return ['7', '30'].includes(to) || use.days.slice(0, -1).some((d) => d.day === to) ? to : null;
};
const useImage = (s, { id, name }, use, to) => {
  const count = { 7: 7, 30: 30 }[to];
  const svg = drawGraph(count ? 'jours' : 'cadran', {
    use,
    name,
    ranges: parseRanges(s.cheap.hours),
    now: s.now,
    look: s.config.look,
    sign: s.tariff.money,
    ...(count ? { count } : { day: to }),
  });
  const now = [name, s.config.look, s.cheap.hours, localDay(new Date(s.now)), priceKey(s)];
  return {
    type: 'image',
    key: picture(`conso-${id}-${to}`, svg, { now: [...now, figures(use)] }, s.now),
    fit: 'contain',
    alt: cut(`${name} : ${count ? `${count} derniers jours` : dayName(to)}`, 100),
  };
};
/** Toujours aux mêmes places : avant, après (ou aujourd'hui), 7 jours, 30 jours. */
const useButtons = (room, use, shown) => {
  const days = use.days.map((d) => d.day);
  const today = days.length - 1;
  const i = days.includes(shown) ? days.indexOf(shown) : today;
  const go = (label, key, to) => button(label, key, { params: { room, to } });
  const first = localDay(new Date(use.since));
  return [
    i > 0 && days[i - 1] >= first
      ? go(T('‹ Jour précédent', '‹ Previous day'), 'conso_avant', days[i - 1])
      : null,
    i < today - 1
      ? go(T('Jour suivant ›', 'Next day ›'), 'conso_suite', days[i + 1])
      : go(T('Aujourd’hui', 'Today'), 'conso_suite', ''),
    go(T('7 jours', '7 days'), 'conso_7', '7'),
    go(T('30 jours', '30 days'), 'conso_30', '30'),
  ].filter(Boolean);
};
const useRows = (s, use, written) => {
  if (!use) return [];
  // Seulement les jours mesurés : un jour sans donnée ne fait pas baisser la moyenne. Le jour en cours n'est
  // pas fini, il ne compte que s'il est seul.
  const measured = use.days.filter((d) => d.kwh > 0);
  const past = measured.filter((d) => d !== use.days.at(-1));
  const list = past.length ? past : measured;
  const over = (k) => list.reduce((sum, d) => sum + d[k], 0) / (list.length || 1);
  const mean = {
    reading: use.reading,
    kwh: over('kwh'),
    cost: list.some((d) => d.cost == null) ? null : over('cost'),
  };
  const say = (part) =>
    part.reading
      ? T('Lecture en cours…', 'Reading…')
      : [`${kwh(part.kwh)} kWh`, money(part.cost, s.tariff.money)].filter(Boolean).join(' · ');
  return [
    ['hours', T('Chauffé aujourd’hui', 'Heated today'), heated(use)],
    ['today', T('Aujourd’hui', 'Today'), say(use.today)],
    ['yesterday', T('Hier', 'Yesterday'), say(use.days.at(-2))],
    ['week', T('7 jours', '7 days'), say(use.week)],
    ['month', T('30 jours', '30 days'), say(use.month)],
    [
      'mean',
      use === s.whole
        ? T('Moyenne par jour', 'Daily average')
        : T('Moyenne par jour de chauffe', 'Average per heating day'),
      say(mean),
    ],
  ]
    .filter(([key]) => !written.includes(key))
    .map(([, label, value]) => ({ label, value }));
};
/**
 * Le graphique de consommation choisi sur la carte. « Courbe » : la consommation de chaque jour. La
 * température est sur la carte « État du chauffage » ; elle ne reste ici que sans aucun chauffage.
 */
const graphOf = (s, { id, name }, wanted, points = []) => {
  const use = s.use[id];
  if (wanted === 'thermostat' && (use || !isWater({ id }))) {
    const room = s.house.rooms.find((r) => r.id === id);
    const heated = s.live.decision.heaters.some((h) => h.rooms.includes(id));
    if (isWater({ id }) || heated) {
      const svg = room ? thermostatSvg(s, room) : tankSvg(s, { id, name }, { bare: true });
      const now = [
        name,
        s.config.look,
        room
          ? [thermostatOf(s, room).target, thermostatOf(s, room).state]
          : [nextHeat(s, tankOf(s, id)), figures(use)],
      ];
      return [
        {
          type: 'image',
          key: picture(
            `thermo-${id}`,
            svg,
            {
              now,
              soon: [heated, room ? thermostatOf(s, room).t : null],
              temps: room ? [thermostatOf(s, room).t] : [],
            },
            s.now,
          ),
          fit: 'contain',
          alt: cut(`En ce moment : ${name}`, 100),
        },
      ];
    }
  }
  const kind = wanted && !['auto', 'thermostat'].includes(wanted) ? wanted : 'cadran';
  if (use && Object.hasOwn(GRAPHS, kind)) {
    const ranges = parseRanges(s.cheap.hours);
    const svg = drawGraph(kind, {
      use,
      name,
      ranges,
      now: s.now,
      look: s.config.look,
      sign: s.tariff.money,
    });
    return [
      {
        type: 'image',
        key: picture(
          `${kind}-${id}`,
          svg,
          {
            now: [
              name,
              s.config.look,
              s.cheap.hours,
              localDay(new Date(s.now)),
              priceKey(s),
              figures(use),
            ],
          },
          s.now,
        ),
        fit: 'contain',
        alt: `${GRAPHS[kind]} : ${name}`,
      },
    ];
  }
  const curve = use
    ? use.days.map((d) => ({
        t: new Date(`${d.day}T12:00`).toISOString(),
        v: Math.round(d.kwh * 10) / 10,
      }))
    : points;
  if (curve.length < 2) return [];
  return [
    {
      type: 'chart',
      chart_type: 'line',
      unit: use ? 'kWh' : '°C',
      series: [{ name: cut(name, 24), points: curve }],
    },
  ];
};
/** Quand ça a chauffé depuis 24 h, avec température, consigne et fenêtre pour une pièce. */
export const stateSvg = (s, { id, name }) => {
  const shared = {
    name,
    spans: s.use[id]?.spans ?? [],
    ranges: parseRanges(s.cheap.hours),
    now: s.now,
    look: s.config.look,
  };
  if (isWater({ id })) return drawDay(shared);
  const cool = Boolean(s.live.decision.rooms[id]?.cool);
  return drawState({ ...shared, cool, points: s.history[id] ?? [], marks: s.marks[id] ?? [] });
};
const heatsNow = (water) =>
  Boolean(water.real) && !water.forced && (water.realPower == null || water.realPower >= 50);
/** Début de la chauffe en cours, sans compter les courtes pauses de son thermostat. */
const heatingSince = (s, { water }) => {
  if (!heatsNow(water)) return null;
  const last = heatings(s.use[water.id]?.spans ?? [], s.now).at(-1);
  return last && s.now - last[1] < 10 * MIN ? last[0] : (water.reading?.changedAt ?? null);
};
/** « Arrêt prévu », pendant une chauffe seulement : la même heure que dans l'image. */
const stopText = (water) =>
  heatsNow(water) && water.stopAt
    ? `\nArrêt prévu : ${clock(water.stopAt)}, ou avant si l’eau est chaude.`
    : '';
/** Arrêt prévu ou prochaine chauffe d'un chauffe-eau, comme dans sa phrase : [titre, moment], ou null. */
function nextHeat(s, { water }) {
  if (heatsNow(water) && water.stopAt) return ['Arrêt prévu', clock(water.stopAt)];
  if (water.next === null) return ['Prochaine chauffe', 'au retour'];
  // Une lecture ancienne : plutôt rien qu'une heure passée.
  return water.next > s.now ? ['Prochaine chauffe', whenText(water.next, s.now)] : null;
}
/** « à 13h30 » aujourd'hui, « samedi à 00h30 » dans la semaine, sinon la date entière. */
const whenText = (time, now) => {
  if (localDay(new Date(time)) === localDay(new Date(now))) return `à ${clock(time)}`;
  if (time - now > 6 * 24 * 60 * MIN) return dayClock(time);
  return `${new Date(time).toLocaleDateString('fr-FR', { weekday: 'long' })} à ${clock(time)}`;
};
/** Sous une image qui n'écrit pas la prochaine chauffe : elle est ici, sauf si la raison la donne déjà. */
const nextText = (s, water) => {
  const next = nextHeat(s, { water });
  return !next || next[0] === 'Arrêt prévu' || /prochaine chauffe/.test(water.why)
    ? ''
    : `\n${next.join(' ')}.`;
};
/**
 * La raison, seulement si elle apprend quelque chose : ni « Attend les heures creuses », que l'état et l'heure
 * disent déjà, ni la date écrite sur le cadran. S'il ne fait pas ce qui est prévu, la phrase le dit toujours.
 */
const reasonText = (water, inImage) => {
  const wanted = `${water.on ? 'À chauffer' : 'À laisser éteint'} : `;
  const same = water.real === water.on;
  if (same && water.usual) return '';
  const why = inImage && water.next ? water.why.replace(/ : prochaine chauffe .*$/, '') : water.why;
  return `${same ? '' : wanted}${why}.`;
};
/** Le cadran du chauffe-eau : allumé ou non, chauffe du jour face au temps prévu, et la prochaine. */
// `bare` : sur une carte, l'état est déjà écrit à côté.
export const tankSvg = (s, { id, name }, { bare = false } = {}) => {
  const tank = tankOf(s, id);
  const { water } = tank;
  const real = realState([water]);
  return drawTank({
    name,
    state: {
      on: Boolean(water.real),
      label: bare ? '' : water.forced ? 'Arrêt forcé' : real.value.fr,
    },
    hours: s.use[id]?.today.hours ?? 0,
    plan: water.hours ?? 0,
    spans: s.use[id]?.spans ?? [],
    since: heatingSince(s, tank),
    next: nextHeat(s, tank),
    now: s.now,
    look: s.config.look,
  });
};
const stateImage = (s, found, soon, wanted) => {
  const use = s.use[found.id];
  // Sans choix : la courbe avec la température, ou les plages de chauffe du chauffe-eau.
  const kind = use && Object.hasOwn(STATE_GRAPHS, wanted ?? '') ? wanted : null;
  const svg = kind
    ? drawStateGraph(kind, {
        name: found.name,
        use,
        ranges: parseRanges(s.cheap.hours),
        now: s.now,
        look: s.config.look,
      })
    : isWater(found) && wanted !== 'courbe'
      ? tankSvg(s, found, { bare: true })
      : stateSvg(s, found);
  const day = kind ? localDay(new Date(s.now)) : null;
  // La phrase sous l'image donne aussi la prochaine chauffe : les deux changent ensemble.
  const next = isWater(found) ? nextHeat(s, tankOf(s, found.id)) : null;
  return {
    type: 'image',
    key: picture(
      `etat-${kind ? `${kind}-` : wanted === 'courbe' ? 'courbe-' : ''}${found.id}`,
      svg,
      { now: [found.name, s.config.look, s.cheap.hours, day, next, figures(use)], soon },
      s.now,
    ),
    fit: 'contain',
    alt: cut(`${STATE_GRAPHS[kind] ?? 'Chauffe des dernières 24 h'} : ${found.name}`, 100),
  };
};
/** Allumé ou éteint en vrai, d'après les contacteurs : { on, color, power }. */
const realState = (list) => {
  const seen = list.filter((h) => h.real != null);
  if (!seen.length) return { value: T('Inconnu', 'Unknown'), color: 'warning', power: null };
  const on = seen.filter((h) => h.real && !h.paused);
  const measured = seen.filter((h) => h.realPower != null);
  return {
    value: on.length
      ? T('Allumé', 'On')
      : seen.some((h) => h.paused)
        ? T('En pause', 'Paused')
        : T('Éteint', 'Off'),
    color: on.length ? 'success' : 'neutral',
    power: measured.length ? measured.reduce((sum, h) => sum + h.realPower, 0) : null,
  };
};
const windowState = (s, room) => {
  const open = s.live.windows[room.id];
  if (open)
    return open.by === 'capteur'
      ? [T('Ouverte', 'Open'), 'warning']
      : [T('Sans doute ouverte', 'Probably open'), 'warning'];
  const sensors = (s.live.openings ?? []).filter((o) => o.roomId === room.id);
  if (!sensors.length) return null;
  if (sensors.some((o) => o.ok && o.open)) return [T('Ouverte', 'Open'), 'warning'];
  if (sensors.some((o) => !o.ok)) return [T('Capteur muet', 'Sensor silent'), 'danger'];
  return [T('Fermée', 'Closed'), 'success'];
};
/** Ligne « Fenêtre » : rien sans capteur, sauf si une fenêtre ouverte est devinée. */
const windowRow = (state) =>
  state ? [{ label: T('Fenêtre', 'Window'), value: state[0], color: state[1] }] : [];
/** « À vérifier », sur sa propre ligne. */
const wrongText = (wrong) => (wrong ? `À vérifier : ${wrong.text}.\n` : '');
/** Arrêt forcé d'une pièce : le texte à montrer, et s'il concerne tous ses chauffages. */
const stopped = (heaters) => {
  const count = heaters.filter((h) => h.forced).length;
  if (!count) return { text: '', all: false };
  const all = count === heaters.length;
  return {
    all,
    text: `Arrêt forcé${all ? '' : ` de ${count} chauffage${count > 1 ? 's' : ''} sur ${heaters.length}`} : coupe le disjoncteur avant toute intervention. `,
  };
};
/** Humidité d'une pièce, « ≈ » quand elle est estimée d'après une voisine. */
const dampness = (s, room) => {
  const humidity = s.live.humidity?.[room.id];
  return humidity ? `${humidity.estimated ? '≈ ' : ''}${Math.round(humidity.v)} %` : null;
};
/** Ce que montre le cadran de thermostat d'une pièce. */
export const thermostatOf = (s, room) => {
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(room.id));
  const own = s.live.decision.rooms[room.id];
  const temp = s.live.temps[room.id];
  const seen = heaters.filter((h) => h.real != null);
  const on = seen.some((h) => h.real && !h.paused);
  const facts = roomFacts(s, room);
  return {
    name: room.name,
    t: temp?.t ?? null,
    estimated: Boolean(temp?.estimated),
    humidity: s.live.humidity?.[room.id] ?? null,
    health: s.live.health?.[room.id] ?? null,
    facts,
    target: heaters.find((h) => !h.forced)?.target ?? null,
    mode:
      heaters.length && heaters.every((h) => h.forced)
        ? 'Arrêt'
        : (own?.hold?.mode ?? own?.mode ?? null),
    state: {
      on,
      label:
        heaters.length && heaters.every((h) => h.forced)
          ? on
            ? 'Encore allumé'
            : 'Arrêt forcé'
          : s.live.windows[room.id]
            ? 'Fenêtre ouverte'
            : !seen.length
              ? 'État inconnu'
              : facts.flame === 'cold'
                ? 'Refroidit'
                : facts.valve && on
                  ? 'Vanne ouverte'
                  : facts.heating
                    ? 'Chauffe'
                    : on
                      ? 'Allumé'
                      : seen.some((h) => h.paused)
                        ? 'En pause'
                        : 'Éteint',
    },
  };
};
export const thermostatSvg = (s, room) =>
  drawThermostat({ ...thermostatOf(s, room), look: s.config.look });
const heldText = (hold, now) =>
  hold.mode
    ? `Mode ${hold.mode} choisi ${untilText(hold.until, now)}`
    : `Température choisie ${untilText(hold.until, now)}`;
const ROOM_MODES = [
  ['auto', T('Automatique (activités)', 'Automatic (activities)')],
  ['Confort', T('Confort', 'Comfort')],
  ['Nuit', T('Nuit', 'Night')],
  ['Éco', T('Éco', 'Eco')],
  ['Absence', T('Absence', 'Away')],
  ['Hors-gel', T('Hors-gel', 'Frost protection')],
  ['Arrêt', T('Arrêt', 'Off')],
];
const STOP = ['stop', T('Arrêt forcé (maintenance)', 'Forced off (maintenance)')];
const SAME = [
  'same',
  T('Garder le mode, changer la température', 'Keep the mode, change temperature'),
];
const STEPS = { moins: -0.5, plus: 0.5 };
/** Carte « Thermostat » : le cadran, puis de vrais boutons, car une image ne réagit pas au toucher. */
const thermostatCard = (s, found) => {
  const shown = thermostatOf(s, found);
  const own = s.live.decision.rooms[found.id];
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(found.id));
  const open = windowState(s, found);
  const items = new Set(
    s.house.items.filter((i) => roomOf(s.house, i)?.id === found.id).map((i) => i.id),
  );
  const wrong = s.live.faults.find((f) => items.has(f.key.split(':')[1]));
  const params = { room: found.id };
  const stop = stopped(heaters);
  const { t, humidity, health, name, facts, ...rest } = shown;
  const { t: _t, target: _aim, ...icons } = facts;
  const now = { ...rest, icons };
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      {
        type: 'image',
        // Allumé, consigne et mode : tout de suite. La température mesurée : au plus toutes les 5 min.
        key: picture(
          `thermostat-${found.id}`,
          drawThermostat({ ...shown, look: s.config.look }),
          {
            now: [name, now, s.config.look],
            soon: [t, humidity ? humidity.estimated : null, health?.low, health?.lost],
            temps: [t],
          },
          s.now,
        ),
        fit: 'contain',
        alt: cut(`Thermostat : ${found.name}, ${shown.mode ?? ''}, ${shown.state.label}`, 100),
      },
      ...(open ? [{ type: 'status', items: windowRow(open) }] : []),
      {
        type: 'text',
        variant: 'body',
        text: cut(
          `${stop.text}${wrongText(wrong)}${stop.all ? '' : `${own?.hold ? heldText(own.hold, s.now) : (own?.why ?? '')}. `}${[...new Set(heaters.map((h) => h.state))].join('. ')}.`,
          300,
        ),
      },
      ...(stop.all
        ? [resume(found.id)]
        : own && holdable(own)
          ? [
              button(T('− 0,5 °C', '− 0.5 °C'), 'moins', { params }),
              button(T('+ 0,5 °C', '+ 0.5 °C'), 'plus', { params, style: 'primary' }),
              button(T('Température ou mode', 'Temperature or mode'), 'mode', {
                params: { ...params, t: shown.target ?? 19 },
                fields: [
                  heatField(shown.target, own),
                  {
                    key: 'mode',
                    type: 'select',
                    required: true,
                    label: T('Mode', 'Mode'),
                    default: 'same',
                    options: options([SAME, ...ROOM_MODES, STOP]),
                  },
                  {
                    key: 'how',
                    type: 'select',
                    required: true,
                    label: T('Durée', 'Duration'),
                    default: 'change',
                    options: options(DURATIONS),
                  },
                ],
              }),
              ...(own?.hold
                ? [button(T('Réglage normal', 'Back to normal'), 'normal', { params })]
                : stop.text
                  ? [resume(found.id)]
                  : []),
            ]
          : [force(found.id)]),
    ].slice(0, stale(s) ? 7 : 8),
  };
};
/** Carte « État du chauffage » : allumé ou non, températures, fenêtre, et quand ça a chauffé. */
const stateCard = (s, found, graph) => {
  const temp = s.live.temps[found.id];
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(found.id));
  const own = s.live.decision.rooms[found.id];
  const real = realState(heaters);
  const open = windowState(s, found);
  const target = heaters[0]?.target;
  const items = new Set(
    s.house.items.filter((i) => roomOf(s.house, i)?.id === found.id).map((i) => i.id),
  );
  const wrong = s.live.faults.find((f) => items.has(f.key.split(':')[1]));
  const stop = stopped(heaters);
  const held = stop.all ? '' : own?.hold ? `${heldText(own.hold, s.now)}. ` : '';
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      ...(heaters.length
        ? [
            {
              type: 'value',
              label: T('Chauffage', 'Heating'),
              value: real.value,
              color: real.color,
            },
          ]
        : []),
      {
        type: 'value',
        label: temp?.estimated ? T('Estimée', 'Estimated') : T('Mesurée', 'Measured'),
        value: degrees(temp).slice(0, 12),
      },
      ...(target == null
        ? []
        : [{ type: 'value', label: T('Consigne', 'Target'), value: target, unit: '°C' }]),
      stateImage(s, found, [real.value.fr, target ?? null, open?.[0].fr ?? null], graph),
      {
        type: 'status',
        items: [
          ...windowRow(open),
          ...(dampness(s, found)
            ? [{ label: T('Humidité', 'Humidity'), value: dampness(s, found) }]
            : []),
          ...(real.power == null
            ? []
            : [{ label: T('Puissance en ce moment', 'Power now'), value: watts(real.power) }]),
          ...(own ? [{ label: T('Mode', 'Mode'), value: own.hold?.mode ?? own.mode }] : []),
          ...(s.use[found.id]
            ? [
                {
                  label: T('Chauffé aujourd’hui', 'Heated today'),
                  value: heated(s.use[found.id]),
                },
              ]
            : []),
        ],
      },
      ...(heaters.length
        ? [
            {
              type: 'text',
              variant: 'body',
              text: cut(
                `${wrongText(wrong)}${stop.text}${held}${own && !stop.all ? `${own.why}. ` : ''}${[...new Set(heaters.map((h) => h.state))].join('. ')}.`,
                300,
              ),
            },
          ]
        : []),
      ...(stop.all
        ? [resume(found.id)]
        : own && own.usual !== null && heaters.length && holdable(own)
          ? heatButtons(own, found, own.hold?.t ?? own.usual)
          : []),
    ].slice(0, stale(s) ? 7 : 8),
  };
};
const USES = [
  ['auto', T('Automatique', 'Automatic')],
  ['morning', T('Le matin', 'In the morning')],
  ['evening', T('Le soir', 'In the evening')],
  ['both', T('Matin et soir', 'Morning and evening')],
];
/** Un chauffe-eau, ses décisions et ses réglages. */
const tankOf = (s, id) => ({
  water: s.live.decision.waters.find((w) => w.id === id) ?? {
    ...s.live.decision.water,
    dev: '',
    on: false,
    why: 'Aucun contacteur choisi',
  },
  config: {
    ...s.config,
    ...(id === 'wh' ? {} : waterKeys(s.house.tanks.find((t) => t.id === id))),
  },
});
const WATER_FORM = [...WATER, STOP];
const waterKeys = (tank) =>
  Object.fromEntries(Object.entries(tank ?? {}).filter(([key]) => key.startsWith('wh_')));
const UNUSUAL = {
  empty: 'No hot water left',
  used: 'A lot of water used',
  guests: 'Guests tonight',
};
/** Chaque choix dit quand il démarre. 40 caractères au plus, sinon Gladys coupe. */
const unusual = (s, water, config) =>
  Object.entries(SURPRISES).map(([kind, name]) => {
    const ranges = config.ranges ?? parseRanges(s.cheap.water);
    const [fr, en] = surpriseStart(kind, { ranges, hours: water.hours ?? 3, now: s.now });
    return [kind, T(`${name} : ${fr}`, `${UNUSUAL[kind]}: ${en}`)];
  });
/** Un imprévu qui attend son heure. Pendant la chauffe, la phrase du chauffe-eau le dit déjà. */
const waitingText = (water) =>
  water.surprise && !water.asked ? `\nImprévu : ${water.surprise}.` : '';
const waterButtons = (s, id = 'wh') => {
  const { water, config } = tankOf(s, id);
  const { surprise } = water;
  if (water.forced) return [resume(id)];
  const params = { tank: id };
  return [
    config.wh_mode === 'force'
      ? button(T('Chauffe-eau en auto', 'Water heater auto'), 'eau_auto', { params })
      : surprise
        ? button(T('Annuler l’imprévu', 'Cancel request'), 'eau_fini', { params })
        : button(T('Signaler un imprévu', 'Something unusual'), 'eau_imprevu', {
            params,
            fields: [
              {
                key: 'kind',
                type: 'select',
                required: true,
                label: T('Que se passe-t-il ?', 'What is happening?'),
                options: options(unusual(s, water, config)),
              },
            ],
          }),
    button(T('Durée et puissance', 'Duration and power'), 'eau_plus', {
      params,
      fields: formFields(['wh_time', 'wh_max_hours', 'wh_power_mode', 'wh_power'], config),
    }),
    button(T('Réglages', 'Settings'), 'eau', {
      params,
      fields: [
        {
          key: 'wh_mode',
          type: 'select',
          required: true,
          label: T('Fonctionnement', 'Mode'),
          default: config.wh_mode,
          options: options(water.dev ? WATER_FORM : WATER),
        },
        // Les heures creuses sont les mêmes pour tous : elles se règlent sur le premier.
        ...(id === 'wh' && ['hc', 'base', 'week', 'weekhc'].includes(s.config.contract)
          ? [
              {
                key: 'off_peak',
                type: 'string',
                required: true,
                label: T('Heures creuses', 'Off-peak hours'),
                placeholder: T('22:00-06:00, 12:00-14:00', '22:00-06:00, 12:00-14:00'),
                default: s.config.off_peak,
              },
            ]
          : []),
        {
          key: 'use',
          type: 'select',
          label: T('L’eau chaude sert plutôt', 'Hot water is mostly used'),
          default: config.wh_use,
          options: options(USES),
        },
        ...formFields(['wh_empty_hours'], config),
      ],
    }),
  ];
};
const waterAction = async (observer, key, params, values) => {
  const id = params?.tank ?? 'wh';
  if (key === 'eau' && values?.wh_mode === 'stop')
    return T(cut(await observer.setStop(id, true), 200), 'Forced off');
  if (key === 'eau_imprevu' || key === 'eau_fini') {
    const kind = key === 'eau_fini' ? null : String(values?.kind);
    return T(cut(await observer.setSurprise(id, kind), 200), kind ? 'Noted' : 'Cancelled');
  }
  const change = {};
  if (key === 'eau_plus' && values) {
    Object.assign(change, manualStart(observer, id, values));
  } else {
    const mode = { eau_auto: 'smart', eau_force: 'force', eau: values?.wh_mode }[key];
    change.wh_mode = known(WATER, mode);
  }
  if (key === 'eau') {
    const { off_peak, use, wh_empty_hours } = values;
    if (wh_empty_hours != null) change.wh_empty_hours = Number(wh_empty_hours);
    if (use) change.wh_use = known(USES, use);
    if (off_peak !== undefined) {
      if (!parseRanges(off_peak).length)
        throw new Error('Écris les heures creuses comme ceci : 22:00-06:00');
      change.off_peak = formatRanges(parseRanges(off_peak));
    }
  }
  if (id === 'wh') await observer.saveConfig(change);
  else {
    const { tanks } = observer.house;
    if (!tanks.some((t) => t.id === id)) throw new Error('Chauffe-eau inconnu');
    await patch(observer, {
      tanks: tanks.map((t) => (t.id === id ? { ...t, ...waterKeys(change) } : t)),
    });
  }
  return DONE;
};
/** Un texte vide n'a pas sa place sur la carte. */
const bodyText = (text) =>
  text.trim() ? [{ type: 'text', variant: 'body', text: cut(text.trim(), 300) }] : [];
const waterCard = (s, found, graph) => {
  const { water } = tankOf(s, found.id);
  const use = s.use[found.id];
  const power = powerNow([{ ...water, changedAt: water.reading?.changedAt }], s.now);
  // « En ce moment » dit déjà s'il chauffe : le texte ne garde que ce qui surprend.
  const state =
    water.real == null
      ? 'État réel inconnu. '
      : water.real && water.realPower !== null && water.realPower < 50
        ? 'Alimenté, mais ne chauffe pas. '
        : '';
  const perHour = hourly(s, power.value);
  const now = nowTile(power);
  const image = graphOf(s, found, graph);
  const written = writtenIn(image);
  const inImage = image[0]?.key?.startsWith('thermo-');
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      {
        type: 'status',
        items: [
          {
            label: now.label,
            value: now.unit
              ? [
                  `${now.value.toLocaleString('fr-FR').replace(/\s/g, ' ')} W`,
                  perHour && `${perHour}/h`,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : now.value,
            ...(now.color ? { color: now.color } : {}),
          },
          ...useRows(s, use, written),
        ],
      },
      ...image,
      ...bodyText(
        `${state}${power.note}${water.forced ? `${water.why}. Coupe le disjoncteur avant toute intervention.` : reasonText(water, inImage)}${inImage ? '' : stopText(water)}${water.wait ? ` ${water.wait}.` : ''}${waitingText(water)}${inImage ? '' : nextText(s, water)} ${use ? sinceText(use, s) : ''}`,
      ),
      ...waterButtons(s, found.id),
    ],
  };
};

const waterState = (s, found, graph) => {
  const { water } = tankOf(s, found.id);
  const real = realState([water]);
  const wrong = s.live.faults.find((f) => f.key.split(':')[1] === found.id);
  // Le cadran écrit déjà la chauffe du jour, l'arrêt prévu et la prochaine chauffe.
  const inImage = !Object.hasOwn(STATE_GRAPHS, graph ?? '') && graph !== 'courbe';
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      {
        type: 'value',
        label: waterName(water),
        value: real.value,
        color: real.color,
      },
      ...(real.power == null
        ? []
        : [
            {
              type: 'value',
              label: T('Puissance', 'Power'),
              value: Math.round(real.power),
              unit: 'W',
            },
          ]),
      ...(s.use[found.id] && !inImage
        ? [
            {
              type: 'value',
              label: T('Chauffe du jour', 'Heated today'),
              value: heated(s.use[found.id]),
            },
          ]
        : []),
      stateImage(s, found, real.value.fr, graph),
      ...bodyText(
        `${wrongText(wrong)}${water.forced ? `${water.why}. Coupe le disjoncteur avant toute intervention.` : reasonText(water, inImage)}${inImage ? '' : stopText(water)}${water.wait ? ` ${water.wait}.` : ''}${waitingText(water)}${inImage ? '' : nextText(s, water)}`,
      ),
      ...(water.forced
        ? waterButtons(s, found.id)
        : [waterButtons(s, found.id)[0], waterButtons(s, found.id).at(-1)]),
    ],
  };
};

// « Définitif » se règle seulement dans la page web.
const DURATIONS = [
  ['change', T('Jusqu’au prochain changement de mode', 'Until the next mode change')],
  ...[1, 2, 3, 4, 6, 8, 12, 24].map((h) => [
    String(h),
    T(`Pendant ${h} h`, `For ${h} ${h > 1 ? 'hours' : 'hour'}`),
  ]),
];
/** La température à taper : la consigne du moment, puis celle que l'on veut, au demi-degré près. */
const heatField = (target, own) => ({
  key: 't',
  type: 'number',
  required: true,
  min: rangeOf(own)[0],
  max: rangeOf(own)[1],
  label: T('Température (°C)', 'Temperature (°C)'),
  default: target ?? 19,
});
const heatButtons = (own, found, target) => [
  button(T('Changer la température', 'Change temperature'), 'temperature', {
    style: 'primary',
    params: { room: found.id },
    fields: [
      heatField(target, own),
      {
        key: 'how',
        type: 'select',
        required: true,
        label: T('Durée', 'Duration'),
        default: 'change',
        options: options(DURATIONS),
      },
    ],
  }),
  ...(own.hold
    ? [button(T('Réglage normal', 'Back to normal'), 'normal', { params: { room: found.id } })]
    : []),
];

const room = withLive((s, { settings }, observer) => {
  const card =
    /^wh\d?$/.test(settings?.card) || placeName(settings?.card)
      ? settings.card
      : CARDS.includes(settings?.card)
        ? settings.card
        : '1';
  const found = cardRoom(s.house, { ...settings, card });
  const typed = pieceOf(settings?.device) ? '' : (settings?.room ?? '').trim();
  const list = s.house.rooms.map((r) => r.name).join(', ');
  if (!found && s.house.rooms.length && (settings?.device || typed))
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T(
            cut(
              `${typed ? `Aucune pièce « ${typed} »` : 'Cette pièce n’existe plus'}. Modifie la carte et choisis : ${list}.`,
              300,
            ),
            cut(
              `${typed ? `No room "${typed}"` : 'This room is gone'}. Edit the card: ${list}.`,
              300,
            ),
          ),
        },
      ],
    };
  const place = placeName(card);
  if (!found && /^wh\d$/.test(card))
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T(
            'Ce chauffe-eau n’existe pas. Ajoute-le dans l’interface, onglet Appareils, ou choisis autre chose sur la carte.',
            'This water heater does not exist. Add it in the interface, Devices tab, or pick something else on the card.',
          ),
        },
      ],
    };
  if (!found && place && s.house.rooms.length)
    return {
      components: [
        {
          type: 'text',
          variant: 'body',
          text: T(
            cut(
              `Aucune pièce « ${place.fr} ». Modifie la carte et choisis : ${s.house.rooms.map((r) => `${placeName(r.place)?.fr ?? '?'} = ${r.name}`).join(', ')}.`,
              300,
            ),
            cut(`No room "${place.en}". Edit the card and pick another one.`, 300),
          ),
        },
      ],
    };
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
  if (settings?.view === 'etat') {
    if (isWater(found)) return waterState(s, found, settings.graph);
    const heated = s.live.decision.heaters.some((h) => h.rooms.includes(found.id));
    return heated && ['auto', 'thermostat'].includes(settings.graph ?? 'auto')
      ? thermostatCard(s, found)
      : stateCard(s, found, settings.graph);
  }
  if (isWater(found)) return waterCard(s, found, settings?.graph);
  const heaters = s.live.decision.heaters.filter((h) => h.rooms.includes(found.id));
  // Sans chauffage, il n'y a pas de consommation : la température est la seule chose à montrer.
  if (!heaters.length) {
    const temp = s.live.temps[found.id];
    const points = (s.history[found.id] ?? []).map(([t, v]) => ({
      t: new Date(t).toISOString(),
      v,
    }));
    return {
      components: [
        { type: 'text', variant: 'heading', text: cut(found.name, 40) },
        {
          type: 'value',
          label: temp?.estimated ? T('Estimée', 'Estimated') : T('Mesurée', 'Measured'),
          value: degrees(temp).slice(0, 12),
        },
        ...(dampness(s, found)
          ? [
              {
                type: 'value',
                label: T('Humidité', 'Humidity'),
                value: dampness(s, found),
              },
            ]
          : []),
        ...graphOf(s, found, settings?.graph, points),
      ],
    };
  }
  const use = s.use[found.id];
  const stop = stopped(heaters);
  const mine = new Set(itemsOf(s.house, found, 'heater').map((i) => i.id));
  const power = powerNow(
    heaters.map((h) => ({
      ...h,
      share: h.ids.filter((id) => mine.has(id)).length / h.ids.length,
    })),
    s.now,
  );
  const usual = graphOf(s, found, settings?.graph);
  const shown = use && shownUse(observer, found.id, use, s.now);
  const image = shown ? [useImage(s, found, use, shown)] : usual;
  const now = nowTile(power);
  const perHour = hourly(s, power.value);
  const rows = [
    {
      label: now.label,
      value: now.unit
        ? [`${now.value} W`, perHour && `${perHour}/h`].filter(Boolean).join(' · ')
        : now.value,
      ...(now.color ? { color: now.color } : {}),
    },
    ...useRows(s, use, writtenIn(usual)),
  ];
  const buttons = [
    ...(stop.all ? [resume(found.id)] : []),
    ...(use ? useButtons(found.id, use, shown) : []),
  ].slice(0, 4);
  const said = `${stop.text}${power.note}${use ? sinceText(use, s) : 'Pas encore de mesure de consommation.'}`;
  return {
    components: [
      { type: 'text', variant: 'heading', text: cut(found.name, 40) },
      ...image,
      { type: 'status', items: rows },
      // Sans lecture récente, la carte dit déjà que ses valeurs sont anciennes : huit éléments au plus.
      ...(said && !stale(s) ? [{ type: 'text', variant: 'body', text: cut(said, 300) }] : []),
      ...buttons,
    ],
  };
});

const quick = (s) => ({
  components: [
    {
      type: 'text',
      variant: 'body',
      text: cut(
        s.live.faults.length
          ? `À vérifier :\n${s.live.faults.map((f) => f.text).join('\n')}`
          : 'Aucun défaut vu.',
        300,
      ),
    },
    {
      type: 'status',
      items: [
        {
          label: T('Gestion', 'Control'),
          value: s.config.summer
            ? T('Arrêt pour l’été', 'Off for summer')
            : s.config.auto
              ? T('Automatique', 'Automatic')
              : T('Manuelle', 'Manual'),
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
    summerButton(s),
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
        ...(s.house.adv === 'auto'
          ? []
          : [
              {
                key: 'adv_min',
                type: 'number',
                min: 5,
                max: 240,
                default: s.house.advMin,
                label: T('Avance fixe (min)', 'Fixed lead time (min)'),
              },
            ]),
        {
          key: 'boost',
          type: 'boolean',
          default: s.config.off_peak_boost,
          label: T('1 °C de plus en fin d’heures creuses', '1 °C more before off-peak ends'),
        },
      ],
    }),
  ],
});

/** Le menu choisi dans les réglages de la carte. Sans choix : les réglages rapides. */
/** « Toute l'interface » : les formulaires des autres cartes, avec le choix de la pièce en plus. */
const pageForms = (s) => ({
  heat: (rooms, wanted) =>
    button(T('Changer la température', 'Change temperature'), 'chauffe', {
      fields: [
        roomField(rooms, wanted),
        heatField(null),
        {
          key: 'how',
          type: 'select',
          required: true,
          label: T('Durée', 'Duration'),
          default: 'change',
          options: options(DURATIONS),
        },
      ],
    }),
  mode: (rooms) =>
    button(T('Mode d’une pièce', 'Mode of a room'), 'mode', {
      fields: [
        roomField(rooms),
        {
          key: 'mode',
          type: 'select',
          required: true,
          label: T('Mode', 'Mode'),
          default: 'auto',
          options: options(ROOM_MODES),
        },
        {
          key: 'how',
          type: 'select',
          required: true,
          label: T('Durée', 'Duration'),
          default: 'change',
          options: options(DURATIONS),
        },
      ],
    }),
  absence: () => planned(s).components.filter((c) => c.type === 'button'),
});
const roomField = (rooms, wanted) => ({
  key: 'room',
  type: 'select',
  required: true,
  label: T('Pièce', 'Room'),
  default: rooms.some((r) => r.id === wanted) ? wanted : rooms[0].id,
  options: rooms.map((r) => ({ value: r.id, label: T(cut(r.name, 40), cut(r.name, 40)) })),
});
const settings = withLive(
  (s, request, observer) => {
    const { menu, theme } = request?.settings ?? {};
    const n = Number(/^suite_([1-6])$/.exec(menu ?? '')?.[1] ?? 0);
    if (!n && menu !== 'page' && menu !== 'page_grand')
      return menuCard(s, menu, { button, open: openButton }) ?? quick(s);
    const size = n ? 'suite' : menu === 'page' ? 'normal' : 'grand';
    return pageCard(s, observer, {
      size,
      n,
      theme,
      button,
      open: s.site ? openButton(s.site) : null,
      forms: pageForms(s),
      show: (svg, now) =>
        picture(
          `page-${size}${n || ''}-${theme ?? 'sombre'}`,
          svg,
          { now: [now, s.rev, s.config], soon: moodOf(s) },
          s.now,
          sharp,
        ),
    });
  },
  ({ menu }) => /^(page|suite)/.test(menu ?? ''),
);
/** Boutons de « Toute l'interface » qui changent la maison. */
async function pageChange(observer, key, params, values) {
  const { house } = observer;
  const own = values && house.rooms.some((r) => r.id === values.room);
  if (['chauffe', 'mode'].includes(key) && own)
    return WIDGETS.piece.action(
      observer,
      key === 'mode' ? 'mode' : 'temperature',
      { room: values.room },
      values,
    );
  if (key === 'case' && own) {
    const [t, k] = [Number(values.t), Number(values.mode)];
    if (!(t >= 5 && t <= 25) || ![0, 1, 2, 3, 4].includes(k)) throw new Error('De 5 à 25 °C');
    await patch(observer, {
      rooms: house.rooms.map((r) =>
        r.id === values.room ? { ...r, t: r.t.map((v, i) => (i === k ? t : v)) } : r,
      ),
    });
    return DONE;
  }
  if (key === 'present' && values)
    return WIDGETS.absence.action(observer, 'p_0', { id: values.who, in: values.in === 'oui' });
  if (['absence', 'annuler', 'hors_gel'].includes(key))
    return WIDGETS.absence.action(observer, key, params, values);
  return null;
}

const DONE = T('C’est enregistré', 'Saved');
const patch = (observer, change) => observer.setHouse({ ...observer.house, ...change });

const known = (list, value) => {
  if (!list.some(([key]) => key === value)) throw new Error('Choix inconnu');
  return value;
};

/** Boutons qui changent seulement ce que leur carte montre. */
const USE_KEYS = /^conso_(avant|suite|7|30)$/;
export const VIEWS = new Set([
  ...PAGE_VIEWS,
  'menu',
  'bilan',
  'bilan_avant',
  'bilan_suite',
  'bilan_jours',
  'conso_avant',
  'conso_suite',
  'conso_7',
  'conso_30',
]);

/** Carte « Programme du jour » : l'image, puis les prochains changements, un par ligne. */
const schedule = withLive(
  (s, request, observer) => {
    const plan = s.programme;
    if (!plan?.days[0].lines.length)
      return {
        components: [
          {
            type: 'text',
            variant: 'body',
            text: T('Aucun chauffage dans ta maison.', 'No heater in your home.'),
          },
        ],
      };
    const at = viewOf(observer, card);
    const day = dayOf(at, s.now);
    const { look } = s.config;
    const rows = plan.next[day];
    const big = request?.settings?.card === 'programme_grand';
    return {
      components: [
        {
          type: 'image',
          key: picture(
            `programme${big ? '-grand' : ''}${day}`,
            (big ? drawBig : drawProgramme)(plan, { day, look }),
            {
              now: [look, localDay(s.now), s.rev],
              soon: [rows, Math.floor(s.now / SOON)],
            },
            s.now,
          ),
          fit: 'contain',
          alt: T(
            day ? 'Programme de demain' : 'Programme d’aujourd’hui',
            day ? 'Schedule for tomorrow' : 'Schedule for today',
          ),
        },
        ...(rows.length
          ? [
              {
                type: 'status',
                items: rows.map(({ text, at: hour }) => ({
                  label: cut(text, 40),
                  value: hour,
                  color: 'info',
                })),
              },
            ]
          : []),
        ...(plan.sure
          ? []
          : [
              {
                type: 'text',
                variant: 'caption',
                text: T(
                  'Habitudes pas encore apprises : calculé comme si la présence ne changeait pas.',
                  'Habits not learned yet: worked out as if nobody came or left.',
                ),
              },
            ]),
        dayButton(at, s.now, button),
      ],
    };
  },
  () => true,
);

export const WIDGETS = {
  maison: {
    get: (observer, request) =>
      (/^programme/.test(request?.settings?.card ?? '') ? schedule : house)(observer, request),
    async action(observer, key, params, values, settings) {
      if (key === 'jour') {
        pageAction(observer, key, params, values, viewOf(observer, cardOf(settings)));
        return DONE;
      }
      if (observer.config.auto) throw new Error('Passe d’abord en gestion manuelle');
      await patch(observer, { manual: MODES.find(([k]) => k === known(MODES, key))[1] });
      return DONE;
    },
  },
  energie: {
    get: energy,
    async action(observer, key, params, values, settings) {
      if (key === 'marche') return T(cut(await observer.setStop(params.id, false), 200), 'Back on');
      if (/^bilan/.test(key)) {
        const period = String(values?.period ?? params?.period);
        const { months, years } = observer.periods();
        if (!['jours', 'annees', ...months, ...years].includes(period))
          throw new Error('Période inconnue');
        // Chaque carte garde sa période : changer l'une ne touche pas les autres.
        Object.assign(viewOf(observer, cardOf(settings)), {
          period,
          periodAt: observer.snapshot().now,
        });
        return DONE;
      }
      return waterAction(observer, key, params, values);
    },
  },
  absence: {
    get: absence,
    async action(observer, key, params, values, settings) {
      const { abs } = observer.house;
      if (key === 'suivantes') {
        const page = Number(params?.page);
        if (!Number.isInteger(page) || page < 0) throw new Error('Choix inconnu');
        viewOf(observer, cardOf(settings)).folk = page;
        return DONE;
      }
      if (/^p_\d+$/.test(key)) {
        const { people: all } = observer.house;
        if (!all.some((p) => p.id === params.id && p.how === 'button'))
          throw new Error('Personne inconnue');
        await patch(observer, {
          people: all.map((p) => (p.id === params.id ? { ...p, in: Boolean(params.in) } : p)),
        });
      } else if (key === 'annuler') await patch(observer, { abs: { ...abs, on: false } });
      else if (key === 'hors_gel' && values)
        await patch(observer, { abs: { ...abs, how: known(FROST, values.how) } });
      else if (key === 'absence' && values) {
        // Sans départ dans la réponse, l'absence est déjà commencée : elle garde le sien.
        const next = { ...abs, ...values, on: true };
        // Nouveau départ déjà passé : il vaut maintenant, à la minute de la validation.
        const same = abs.on && next.d1 === abs.d1 && next.h1 === abs.h1;
        const past = localTime(next.d1, next.h1);
        if (!same && past !== null && past < Date.now())
          Object.assign(next, {
            d1: localDay(Date.now()),
            h1: clock(Date.now()).replace('h', ':'),
          });
        const from = localTime(next.d1, next.h1);
        const back = localTime(next.d2, next.h2);
        if (from === null || back === null || back - from < HOUR)
          throw new Error('Le retour doit être après le départ');
        if (back <= Date.now()) throw new Error('Cette heure de retour est déjà passée');
        await patch(observer, { abs: next });
      } else throw new Error('Action inconnue');
      return DONE;
    },
  },
  piece: {
    get: room,
    async action(observer, key, params, values, settings) {
      const { rooms, cards } = observer.house;
      if (USE_KEYS.test(key)) {
        const { use, now } = observer.snapshot();
        const to = String(params?.to ?? '');
        const room = String(params?.room ?? '');
        if (!Object.hasOwn(use, room) || !/^(|7|30|\d{4}-\d\d-\d\d)$/.test(to))
          throw new Error('Jour inconnu');
        const at = viewOf(observer, cardOf(settings));
        at.uses = { ...at.uses, [room]: { to, at: now } };
        return DONE;
      }
      if (key === 'marche') return T(cut(await observer.setStop(params.id, false), 200), 'Back on');
      if (key === 'normal') {
        await observer.setTemperature(params.room, { how: 'normal', soon: true });
        return DONE;
      }
      if (Object.hasOwn(STEPS, key)) {
        const t = observer.wantedNow(params.room);
        if (t == null) throw new Error('Le chauffage est sur Arrêt : change d’abord de mode');
        const said = await observer.setTemperature(params.room, {
          t: t + STEPS[key],
          how: 'change',
          soon: true,
        });
        return T(cut(said, 200), 'Saved');
      }
      if (key === 'arret')
        return T(cut(await observer.setStop(params.id, true), 200), 'Forced off');
      if (key === 'mode' && values?.mode === 'same') key = 'temperature';
      // Une température tapée et un mode choisi : l'un effacerait l'autre.
      if (key === 'mode' && values?.t != null && Number(values.t) !== params.t)
        throw new Error('Choisis une température ou un mode, pas les deux');
      if (key === 'mode' && values?.mode === 'stop')
        return T(cut(await observer.setStop(params.room, true), 200), 'Forced off');
      if (key === 'mode' && values) {
        const how = known(DURATIONS, values.how);
        const said = await observer.setMode(params.room, {
          mode: known(ROOM_MODES, values.mode),
          how: Number(how) ? 'hours' : how,
          hours: Number(how) || null,
          soon: true,
        });
        return T(cut(said, 200), 'Saved');
      }
      if (key === 'temperature' && values) {
        const how = known(DURATIONS, values.how);
        const said = await observer.setTemperature(params.room, {
          t: Number(values.t),
          how: Number(how) ? 'hours' : how,
          hours: Number(how) || null,
          soon: true,
        });
        return T(cut(said, 200), 'Saved');
      }
      if (key.startsWith('eau')) return waterAction(observer, key, params, values);
      const chosen = /^wh\d?$/.test(values?.room ?? '')
        ? tankCard(observer.house, values.room)
        : rooms.find((r) => r.id === values?.room);
      if (key !== 'piece' || !chosen || !CARDS.includes(params.card))
        throw new Error('Pièce inconnue');
      await patch(observer, { cards: { ...cards, [params.card]: chosen.id } });
      return T(`Cette carte affiche ${chosen.name}`, `This card shows ${chosen.name}`);
    },
  },
  reglages: {
    get: settings,
    async action(observer, key, params, values) {
      if (await menuAction(observer, key, values))
        return key === 'menu' ? T('Menu changé', 'Menu changed') : DONE;
      if (pageAction(observer, key, params, values)) return T('Image changée', 'Picture changed');
      const done = await pageChange(observer, key, params, values);
      if (done) return done;
      if (key === 'ete') await observer.saveConfig({ summer: Boolean(params.on) });
      else if (key === 'gestion') await observer.saveConfig({ auto: Boolean(params.auto) });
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
