// Chauffages qui se règlent, au lieu de seulement s'allumer : fil pilote et thermostat connecté.
// Thermopilote décide toujours par « peut chauffer » ou non ; ici, cette décision devient un ordre ou une température.

const PILOT = { off: 0, frost: 1, eco: 2, comfort: 5 }; // valeurs du format commun de Gladys
const PILOT_NAMES = ['Arrêt', 'Hors-gel', 'Éco', 'Confort −1 °C', 'Confort −2 °C', 'Confort'];
const MODE = { off: 0, heat: 1, cool: 2 };
const AC = { auto: 0, cool: 1, heat: 2 }; // modes d'une clim, format commun de Gladys
const LOW = 5; // °C : un thermostat réglé si bas ne chauffe pas
const NEAR = 0.3; // °C : même température, à l'arrondi près
export const EARLY = 1; // °C au-dessus de la consigne : avant, il peut encore se rallumer seul

/**
 * Ce que l'appareil sait recevoir : ordre de fil pilote, température, clim (marche, chaud ou froid, température), ou null
 * (marche et arrêt).
 */
export const driveOf = (f) =>
  f.read_only
    ? null
    : f.category === 'heater' && f.type === 'pilot-wire-mode'
      ? 'pilot'
      : f.category === 'thermostat' && f.type === 'target-temperature'
        ? 'target'
        : f.category === 'air-conditioning' && f.type === 'target-temperature'
          ? 'ac'
          : null;

const finite = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const celsius = (v, unit) => (v !== null && unit === 'fahrenheit' ? ((v - 32) * 5) / 9 : v);
const lowest = ({ min, max }) => Math.min(Math.max(LOW, min ?? LOW), max ?? 30);

/** État d'un de ces appareils. `on` : il a le droit de chauffer. `features` : index de Gladys. */
export function readDrive(feature, features) {
  const value = finite(feature.value);
  if (feature.drive === 'pilot')
    return { drive: 'pilot', raw: value, on: value === null ? null : value >= 3 };
  const mode = feature.mode ? finite(features[feature.mode]?.value) : null;
  const state = feature.state ? finite(features[feature.state]?.value) : null;
  const limits = {
    min: celsius(finite(feature.min), feature.unit),
    max: celsius(finite(feature.max), feature.unit),
  };
  const raw = celsius(value, feature.unit);
  if (feature.drive === 'ac') {
    const power = finite(features[feature.binary]?.value);
    return {
      drive: 'ac',
      raw,
      limits,
      fahrenheit: feature.unit === 'fahrenheit',
      on: power === null ? null : power === 1,
      acMode: mode,
      devs: { binary: feature.binary, mode: feature.mode },
    };
  }
  return {
    drive: 'target',
    raw,
    limits,
    fahrenheit: feature.unit === 'fahrenheit',
    // Réglé sur froid : lui envoyer une température basse le ferait refroidir. On n'y touche pas.
    on:
      raw === null || mode === MODE.cool ? null : mode !== MODE.off && raw > lowest(limits) + 0.25,
    modeDev: mode === MODE.off ? feature.mode : null,
    devs: { mode: feature.mode },
    ...(state === null ? {} : { idle: state !== 1 }),
  };
}

/** Il se règle tout seul : il n'attend que sa température ou son mode, et la place de chauffer. */
export const isSoft = (reading, item) =>
  ['target', 'ac'].includes(reading?.drive) || (reading?.drive === 'pilot' && item?.by === 'rad');

/**
 * Radiateur à fil pilote qui se règle seul : en Éco ou en Hors-gel, il a le droit de chauffer si c'est la température
 * voulue, et pas si c'est son repos. Seul le dernier ordre le dit.
 */
export const allowed = (reading, item, order) =>
  reading.drive !== 'pilot' || item.by !== 'rad' || reading.raw === null || reading.raw >= 3
    ? reading.on
    : order?.want !== undefined && order.set === reading.raw
      ? order.want
      : reading.raw >= PILOT.eco;

/**
 * Valeur à envoyer. `stop` : arrêt complet voulu (maintenance, été), et pas seulement un manque de place.
 */
export function orderOf({ reading, item, room, on, stop, target }) {
  if (stopsByMode(reading, item)) {
    if (!on || target === null) return null;
    const { min, max } = reading.limits;
    return Math.max(min ?? 5, Math.min(Math.round(target * 2) / 2, max ?? 32));
  }
  if (reading?.drive === 'pilot') {
    if (!on) return stop ? PILOT.off : PILOT[item.lo ?? 'off'];
    if (item.by !== 'rad' || target === null) return PILOT.comfort;
    const [comfort, , eco, , frost] = room.t;
    if (target > (comfort + eco) / 2) return PILOT.comfort;
    return target > (eco + frost) / 2 ? PILOT.eco : PILOT.frost;
  }
  if (reading?.drive !== 'target') return null;
  const low = lowest(reading.limits);
  if (!on || target === null) return low;
  const wanted = Math.round(target * 2) / 2;
  return Math.max(low + 0.5, Math.min(wanted, reading.limits.max ?? wanted));
}

/** Il s'éteint pour de bon, au lieu de recevoir une température basse : une clim, ou un poêle qui a un mode. */
export const stopsByMode = (reading, item) =>
  reading?.drive === 'ac' ||
  (item?.ty === 'poele' && reading?.drive === 'target' && Boolean(reading.devs?.mode));

/** Une clim en train de refroidir. `season` : la maison est en été, ce qui dit ce que fait le mode automatique. */
export const isCooling = (reading, season) =>
  reading?.drive === 'ac' &&
  Boolean(reading.on) &&
  (reading.acMode === AC.cool || (reading.acMode === AC.auto && season));

/** Mode à donner à une clim, ou null. */
export const acModeOf = (reading, cool) =>
  reading?.drive === 'ac' && reading.devs.mode ? (cool ? AC.cool : AC.heat) : null;

/** Ce qu'il faut envoyer à Gladys, dans l'ordre : [[appareil, valeur]]. */
export function messagesOf({ dev, on, ...order }) {
  const value = [dev, valueFor({ on, ...order })];
  const { devs } = order;
  if (order.drive === 'ac')
    return on
      ? [
          // Le mode d'abord : certaines clims gardent une température pour chaque mode.
          ...(order.mode == null ? [] : [[devs.mode, order.mode]]),
          value,
          [devs.binary, 1],
        ]
      : [[devs.binary, 0]];
  if (order.byMode) return on ? [[devs.mode, MODE.heat], value] : [[devs.mode, MODE.off]];
  return order.modeDev ? [[order.modeDev, 1], value] : [value];
}

/** Un ordre, pour le journal : « réglé sur 19 °C », « allumé en froid, 26 °C », « éteint ». */
export const orderWords = ({ on, drive, set, mode }) => {
  const value = orderText(drive, set);
  if (value === null) return on ? 'allumé' : 'éteint';
  if (drive !== 'ac') return `réglé sur ${value}`;
  return `allumé${mode == null ? '' : mode === AC.cool ? ' en froid' : ' en chaud'}, ${value}`;
};

/** L'appareil est-il déjà comme demandé ? */
export const isSet = (raw, set) => set == null || (raw != null && Math.abs(raw - set) < NEAR);

/** Ce que Gladys attend pour cet ordre. */
export const valueFor = ({ on, set, fahrenheit }) =>
  set == null ? (on ? 1 : 0) : fahrenheit ? Math.round((set * 9) / 5 + 32) : set;

/** « Confort », « 19,5 °C », ou null pour un simple contacteur. */
export const orderText = (drive, value) =>
  value == null
    ? null
    : drive === 'pilot'
      ? (PILOT_NAMES[value] ?? '?')
      : ['target', 'ac'].includes(drive)
        ? `${String(Math.round(value * 10) / 10).replace('.', ',')} °C`
        : null;
