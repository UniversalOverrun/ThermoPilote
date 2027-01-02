// Type de chauffage, facultatif : un point de départ. Ce que Thermopilote mesure dans la pièce le remplace ensuite.
//   on, off : marche et arrêt minimaux, en minutes ; cut : °C que la pièce prend encore après l'arrêt ;
//   wait : minutes pendant lesquelles cette chaleur arrive ; rate : °C par heure, avant la mesure ;
//   band : [démarre sous la consigne, s'arrête au-dessus], en °C, pour ce qui n'aime pas les arrêts fréquents ;
//   watts : puissance électrique, quand la chaleur ne vient pas de l'électricité.
export const TYPES = {
  convecteur: { on: 5, off: 5, cut: 0, wait: 20, rate: 1 },
  rayonnant: { on: 5, off: 5, cut: 0.1, wait: 20, rate: 1 },
  soufflant: { on: 5, off: 5, cut: 0, wait: 15, rate: 1.5 },
  inertie: { on: 15, off: 15, cut: 0.3, wait: 60, rate: 0.7 },
  accu: { on: 30, off: 15, cut: 0, wait: 60, rate: 0.7 },
  plancher: { on: 60, off: 60, cut: 0.5, wait: 150, rate: 0.3 },
  eau: { on: 15, off: 15, cut: 0.3, wait: 60, rate: 0.7, watts: 0 },
  poele: { on: 60, off: 60, cut: 0, wait: 0, rate: 1.5, band: [0.5, 1], watts: 100 },
  clim: { on: 10, off: 10, cut: 0, wait: 0, rate: 1.5, band: [0.3, 1] },
};
/** Types à choisir à la main. Une clim connectée se reconnaît toute seule. */
export const KINDS = Object.keys(TYPES);
const UNKNOWN = TYPES.convecteur;
/** Réglages d'un poêle : marche et arrêt minimaux (minutes), allumages en 24 h au plus. */
export const STOVE = { on: [10, 240, 60], off: [10, 240, 60], most: [1, 12, 3] };

export const typeOf = (item) => TYPES[item?.ty] ?? UNKNOWN;
/** La chaleur ne vient pas de l'électricité : ni limite de puissance, ni heures creuses, ni jour cher. */
export const isFree = (item) => typeOf(item).watts !== undefined;
/** Un poêle a son propre arrêt, avec son refroidissement : lui couper le courant peut l'abîmer ou enfumer la pièce. */
export const refusesSwitch = (item, drive) => item?.ty === 'poele' && !drive && !item.dry;

/** Vitesse de départ d'une pièce (°C par heure) : celle de son chauffage le plus lent. */
export const startRate = (items) =>
  items.length ? Math.min(...items.map((i) => typeOf(i).rate)) : UNKNOWN.rate;

export const SEEN = 3; // arrêts mesurés avant d'y croire
const SPARE = 0.2; // °C : une petite remontée ne change rien
const MOST = 0.8;
/** Durées et avance d'arrêt d'un contacteur. `coast` : remontée apprise de la pièce, { v, n }. */
export function paceOf(items, config, coast) {
  const types = items.map((i) => ({
    ...typeOf(i),
    ...(i.ty === 'poele' && i.stove ? { on: i.stove.on, off: i.stove.off } : {}),
  }));
  const most = (key) => Math.max(...types.map((t) => t[key]));
  const learned = coast?.n >= SEEN;
  return {
    on: Math.max(config.min_on, most('on')),
    off: Math.max(config.min_off, most('off')),
    cut: learned ? Math.min(MOST, Math.max(0, coast.v - SPARE)) : most('cut'),
    wait: Math.max(learned ? 30 : 0, most('wait')),
    band: types.find((t) => t.band)?.band ?? null,
    free: items.every(isFree),
  };
}
