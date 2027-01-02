// Ce qui est en cours au moment d'un export : sans lui, une réinstallation ferait oublier une température choisie pour
// deux heures, un radiateur réarmé ou une alerte déjà envoyée. Repris seulement dans la même maison.
import { HOUR } from './temps.js';
import { mergeMonths } from './bilan.js';
import { bool, map, num, orNull, shape, text } from './valeurs.js';

const DAY = 24 * HOUR;

/**
 * Chaque champ de la mémoire, et ce qu'un import en fait dans la même maison. Un essai vérifie qu'aucun champ
 * n'est oublié ici.
 */
export const FATE = {
  repris: [
    ...['power', 'rates', 'cooling', 'climbs', 'offsets', 'air', 'water', 'waters', 'habits'],
    ...['people', 'delay', 'use', 'whole', 'history', 'marks', 'former', 'replay', 'homes'],
    ...['holds', 'trip', 'early', 'emptySince', 'inside', 'heat', 'chill', 'resets', 'alerts'],
    ...['changes', 'presence', 'days', 'daysOf', 'versions', 'names', 'powerSeen'],
    'months',
    ...['coasts', 'coolRates', 'season'],
  ],
  relu: {
    filled: 'courbes complétées avec Gladys après l’import',
    deal: 'contrat relu dans Gladys',
    virtual: 'état des contacteurs relu dans Gladys',
    balance: 'puissance du moment, mesurée au premier passage',
    priced: 'signature des prix, calculée avec les réglages repris',
    back: 'avancement de la lecture, propre à cette installation',
  },
  laisse: {
    home: 'numéro propre à cette installation : celui du fichier est gardé dans `homes`',
    runs: 'chauffe en cours de mesure : l’arrêt la fausserait, la suivante sera mesurée',
    coolings: 'refroidissement en cours de mesure : même raison',
    climbing: 'montée en cours de mesure : même raison',
    coasting: 'remontée après un arrêt, en cours de mesure : même raison',
    coolRuns: 'rafraîchissement en cours de mesure : même raison',
    lights: 'allumages d’un poêle depuis 24 h : comptés de nouveau',
    windows: 'détection de fenêtre sans capteur : compare les dernières minutes, sans trou',
    others: 'chaleur d’appoint en cours : observée de nouveau',
    nearby: 'attente près d’un appoint : comptée de nouveau',
    settling: 'capteur de retour qui se stabilise : observé de nouveau',
    breaks: 'dernière pause de l’apprentissage : affichage seulement',
    unheated: 'chauffe sans effet en cours de mesure : comptée de nouveau',
    pauses: 'pause du thermostat d’un radiateur : observée de nouveau en quelques minutes',
    orders: 'ordres déjà envoyés : l’état réel des contacteurs est relu',
    started: 'chauffe lancée en avance : relancée au premier passage si elle sert encore',
    lost: 'réglages effacés par erreur dans Gladys : ne concerne que cette installation',
    calmed: 'correction faite une fois, au démarrage',
  },
};

const CARRIED = ['holds', 'trip', 'early', 'emptySince', 'inside', 'heat', 'chill', 'resets'];
const MORE = [
  'alerts',
  'presence',
  'changes',
  'days',
  'daysOf',
  'versions',
  'names',
  'powerSeen',
  'months',
];
export const suiteOf = (memory) =>
  Object.fromEntries([...CARRIED, ...MORE].map((k) => [k, memory[k]]));

const share = map(shape({ v: num, at: num }, ['v', 'at']), 100);
const month = shape(
  {
    use: map(
      shape({ time: num, wh: num, paid: num, cost: num }, ['time', 'wh', 'paid', 'cost']),
      60,
    ),
    cold: num,
    felt: num,
    gap: num,
  },
  ['use', 'cold', 'felt', 'gap'],
);
const named = (part, max, name) => (x) =>
  Object.fromEntries(Object.entries(map(part, max)(x) ?? {}).filter(([key]) => name.test(key)));
const read = shape({
  holds: map(
    shape({ t: num, until: orNull(num), state: orNull(text(80)), mode: text(20) }, ['t', 'until']),
    100,
  ),
  trip: shape(
    { key: text(80), frost: bool, saved: num, spared: num, start: orNull(num), reason: text(200) },
    ['key'],
  ),
  early: shape({ at: num, start: num, usual: num, gain: num, on: bool }, ['at', 'start']),
  emptySince: num,
  inside: num,
  heat: share,
  chill: share,
  resets: map(
    shape(
      {
        tries: num,
        wins: (x) => (Array.isArray(x) ? x.filter(Number.isFinite).slice(-100) : undefined),
        last: num,
        t: orNull(num),
        watch: bool,
      },
      ['tries', 'wins'],
    ),
    100,
  ),
  alerts: map(shape({ since: num, seen: num, sent: num }, ['since', 'seen', 'sent']), 200),
  changes: map(shape({ v: num, at: num }, ['v', 'at']), 300),
  presence: map(shape({ in: bool, goneAt: orNull(num), at: num }, ['in']), 50),
  days: map(text(20), 400),
  daysOf: text(200),
  versions: (x) =>
    Array.isArray(x)
      ? x
          .filter((v) => Number.isFinite(v?.[0]) && typeof v[1] === 'string')
          .map(([t, v]) => [t, v.slice(0, 20)])
      : undefined,
  names: map(text(60), 400),
  powerSeen: map(shape({ at: num, low: orNull(num) }, ['at']), 100),
  months: shape({
    at: num,
    list: named(month, 130, /^\d{4}-\d\d$/),
    days: named(month, 70, /^\d{4}-\d\d-\d\d$/),
  }),
});

/** Les moments futurs sont retirés : une heure fausse bloquerait une alerte ou une chauffe. */
export function readSuite(raw, now) {
  const found = read(raw);
  if (!found) return null;
  for (const key of ['emptySince', 'inside']) if (found[key] > now) delete found[key];
  for (const [key, time] of [
    ['heat', 'at'],
    ['chill', 'at'],
    ['changes', 'at'],
    ['powerSeen', 'at'],
    ['alerts', 'seen'],
  ])
    for (const [id, one] of Object.entries(found[key] ?? {}))
      if (one[time] > now) delete found[key][id];
  for (const [id, hold] of Object.entries(found.holds ?? {}))
    if (
      !(hold.t >= 5 && hold.t <= (/froid$/.test(hold.state ?? '') ? 32 : 25)) ||
      (hold.until && (hold.until <= now || hold.until > now + 3 * DAY))
    )
      delete found.holds[id];
  for (const reset of Object.values(found.resets ?? {})) {
    reset.wins = reset.wins.filter((t) => t <= now);
    // Une coupure en cours n'est jamais reprise : le radiateur ne doit pas rester coupé.
    Object.assign(reset, { cut: null, back: null, last: Math.min(reset.last ?? 0, now) });
  }
  if (found.versions) found.versions = found.versions.filter(([t]) => t <= now);
  return found;
}

/**
 * Remet ce qui était en cours. `at` : date du fichier. Une installation plus ancienne que le fichier sait déjà
 * tout cela, et mieux : seul ce qui ne vieillit pas est alors ajouté.
 */
export function mergeSuite(memory, found, { at, now }) {
  const old = found.versions ?? [];
  const born = memory.versions?.[0]?.[0] ?? 0;
  const fresh = at < born;
  const own = (memory.versions ?? []).filter(([t]) => !old.some(([o]) => o === t));
  memory.versions = [...old, ...own].sort((a, b) => a[0] - b[0]).slice(-50);
  memory.names = { ...found.names, ...memory.names };
  if (!memory.daysOf || memory.daysOf === found.daysOf) {
    memory.days = { ...found.days, ...memory.days };
    memory.daysOf ??= found.daysOf;
  }
  if (found.months) mergeMonths((memory.months ??= {}), found.months);
  if (!fresh) return false;
  for (const key of ['alerts', 'holds', 'resets']) memory[key] = { ...found[key], ...memory[key] };
  for (const [dev, change] of Object.entries(found.changes ?? {}))
    if (memory.changes[dev]?.v === change.v)
      memory.changes[dev].at = Math.min(memory.changes[dev].at, change.at);
  for (const [id, seen] of Object.entries(found.powerSeen ?? {})) memory.powerSeen[id] = seen;
  // Une même panne garde son heure d'origine.
  for (const [key, alert] of Object.entries(found.alerts ?? {})) {
    const own = memory.alerts[key];
    own.since = Math.min(own.since, alert.since);
    own.sent = Math.max(own.sent, alert.sent);
    // Vue maintenant : sinon, avec un fichier de plus d'une heure, elle repartirait sur le téléphone.
    own.seen = now;
  }
  // Au-delà d'un jour, ce qui se passait alors ne dit plus rien de maintenant.
  if (now - at > DAY) return true;
  for (const key of ['trip', 'early', 'emptySince', 'inside'])
    if (found[key] !== undefined) memory[key] = found[key];
  for (const [id, seen] of Object.entries(found.presence ?? {})) {
    const own = (memory.presence[id] ??= { ...seen, goneAt: null });
    if (own.in === seen.in && seen.goneAt <= now) own.goneAt = seen.goneAt ?? own.goneAt;
  }
  Object.assign(memory.heat, found.heat);
  Object.assign(memory.chill, found.chill);
  return true;
}
