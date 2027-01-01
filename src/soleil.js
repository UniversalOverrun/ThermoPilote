// Courant en trop des panneaux solaires : ce qui partirait sur le réseau sert à chauffer l'eau, puis une pièce.
// Seuls les formats communs de Gladys sont lus, jamais le nom d'une intégration.
import { MIN } from './temps.js';

/** À quoi sert le courant en trop : rien, l'eau, l'eau puis une pièce, ou une pièce seulement. */
export const SUN_USES = ['off', 'water', 'both', 'rooms'];

const FRESH = 20 * MIN; // mesure plus vieille : plus de soleil sûr
const WAIT = 5 * MIN; // un nuage ou une éclaircie ne change rien tout de suite
const HOLD = 10 * MIN; // marche minimale, et temps entre deux changements
const START = 0.8; // part de la puissance de l'appareil à avoir en trop pour l'allumer
const KEEP = 0.5; // et pour le garder allumé
const FULL = 3 * 60 * MIN; // ballon chaud : inutile de réessayer avant

/** Ce que cette mesure dit : 'net' (négatif = envoyé au réseau), 'out' (envoyé au réseau), ou null. */
export const sunKind = (f) =>
  f.category === 'grid-sensor' && f.type === 'power'
    ? 'net'
    : (f.category === 'grid-sensor' && f.type === 'output-power') ||
        (f.category === 'teleinformation' && f.type === 'sinsti')
      ? 'out'
      : null;

/**
 * La mesure à suivre : celle choisie, sinon la première trouvée, sinon le compteur de la maison, qui peut passer en
 * négatif. Un compteur qui ne compte que l'achat ne le fait jamais : rien ne s'allume.
 */
export const sunSource = (house, choices) =>
  house.sun || (choices.find((c) => c.net) ?? choices[0])?.value || house.meter;

const watts = (f) =>
  f && f.value !== null && f.value !== undefined && Number.isFinite(Number(f.value))
    ? Number(f.value) * (f.unit === 'kilowatt' ? 1000 : 1)
    : null;

/**
 * Courant en trop, en W : { net, exact }, `net` négatif quand la maison achète. `exact` : faux si l'achat n'est pas
 * connu, il faut alors du courant en trop même une fois l'appareil allumé. null sans mesure récente.
 */
export function readSun(index, selector, now) {
  const f = index.features[selector];
  const value = watts(f);
  if (value === null || now - f.at > FRESH) return null;
  if (f.sun !== 'out') return { net: -value, exact: true };
  const bought = index.features[f.bought];
  const input = bought && now - bought.at <= FRESH ? watts(bought) : null;
  return { net: value - (input ?? 0), exact: input !== null };
}

/**
 * Qui profite du courant en trop. `list` : candidats, par priorité, { id, power, used }, `used` : ce qu'il prend déjà
 * grâce au soleil. `state` : { runs: { [id]: depuis }, good, bad, at }, gardé d'un passage à l'autre.
 */
export function sunStep(state, { sun, list, now }) {
  const runs = {};
  const good = {};
  const bad = {};
  let at = state.at ?? 0;
  let left = (sun?.net ?? 0) + list.reduce((sum, c) => sum + (state.runs?.[c.id] ? c.used : 0), 0);
  for (const c of list) {
    const since = state.runs?.[c.id];
    if (since) {
      const low = !sun || left < c.power * (sun.exact ? KEEP : 1);
      if (low) bad[c.id] = state.bad?.[c.id] ?? now;
      if (low && now - bad[c.id] >= WAIT && now - since >= HOLD) {
        at = now;
        continue;
      }
      runs[c.id] = since;
      left -= c.power;
    } else if (sun && left >= c.power * (sun.exact ? START : 1)) {
      good[c.id] = state.good?.[c.id] ?? now;
      if (now - good[c.id] < WAIT || now - at < HOLD) {
        // Il va partir : le suivant n'a droit qu'au reste.
        left -= c.power;
        continue;
      }
      runs[c.id] = now;
      at = now;
      left -= c.power;
    }
  }
  return { runs, good, bad, at, full: state.full ?? {} };
}

/** Ballon chaud il y a peu : le soleil sert à autre chose. */
export const fullNow = (state, id, now) => now - (state.full?.[id] ?? -Infinity) < FULL;
