// Chauffages qui se règlent, au lieu de seulement s'allumer : fil pilote et thermostat connecté.
// Thermopilote décide toujours par « peut chauffer » ou non ; ici, cette décision devient un ordre ou une température.

const PILOT = { off: 0, frost: 1, eco: 2, comfort: 5 }; // valeurs du format commun de Gladys
const PILOT_NAMES = ['Arrêt', 'Hors-gel', 'Éco', 'Confort −1 °C', 'Confort −2 °C', 'Confort'];
const MODE = { off: 0, heat: 1, cool: 2 };
const LOW = 5; // °C : un thermostat réglé si bas ne chauffe pas
const NEAR = 0.3; // °C : même température, à l'arrondi près
export const EARLY = 1; // °C au-dessus de la consigne : avant, il peut encore se rallumer seul

/** Ce que l'appareil sait recevoir : ordre de fil pilote, température, ou null (marche et arrêt). */
export const driveOf = (f) =>
  f.read_only
    ? null
    : f.category === 'heater' && f.type === 'pilot-wire-mode'
      ? 'pilot'
      : f.category === 'thermostat' && f.type === 'target-temperature'
        ? 'target'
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
  return {
    drive: 'target',
    raw,
    limits,
    fahrenheit: feature.unit === 'fahrenheit',
    // Réglé sur froid : lui envoyer une température basse le ferait refroidir. On n'y touche pas.
    on:
      raw === null || mode === MODE.cool ? null : mode !== MODE.off && raw > lowest(limits) + 0.25,
    modeDev: mode === MODE.off ? feature.mode : null,
    ...(state === null ? {} : { idle: state !== 1 }),
  };
}

/** Il se règle tout seul : il n'attend que sa température ou son mode, et la place de chauffer. */
export const isSoft = (reading, item) =>
  reading?.drive === 'target' || (reading?.drive === 'pilot' && item?.by === 'rad');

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
      : drive === 'target'
        ? `${String(Math.round(value * 10) / 10).replace('.', ',')} °C`
        : null;
