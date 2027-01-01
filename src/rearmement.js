// Certains radiateurs se mettent en défaut : allumés, ils ne chauffent plus tant qu'on n'a pas coupé
// puis remis le courant. Thermopilote le fait avec le contacteur, seulement si c'est coché.
import { HOUR, MIN } from './temps.js';

const ZERO = 30 * MIN; // allumé sans consommer depuis ce temps
const LOST = 10 * MIN; // arrêt jamais confirmé par Gladys
const BACK = 30 * MIN; // temps laissé pour se rallumer, si la puissance manque
const CALM = 24 * HOUR; // après tous les essais, on ne recommence que le lendemain
const MONTH = 30 * 24 * HOUR;

/** Réglage du contacteur : celui du premier de ses chauffages où c'est coché. null sinon. */
export const ruleOf = (house, dev) => {
  const item = house.items.find((i) => i.k === 'heater' && i.dev === dev && i.rs);
  return item ? { minutes: item.rsm, tries: item.rsn } : null;
};

/** Tous les essais faits, sans effet. */
export const failed = (state, rule) => Boolean(rule && state && state.tries >= rule.tries);

/**
 * Suit les coupures en cours, avant de décider. `states` est gardé d'un passage à l'autre :
 * { [contacteur]: { cut, back, watch, tries, last, t, wins } }. Rend les contacteurs repartis.
 */
export function followResets(states, readings, now) {
  const cured = [];
  for (const [dev, state] of Object.entries(states)) {
    const reading = readings[dev];
    state.wins = (state.wins ?? []).filter((at) => now - at < MONTH);
    if (state.tries && !state.cut && now - state.last > CALM)
      Object.assign(state, { tries: 0, t: null });
    if (!reading) {
      delete states[dev];
      continue;
    }
    if (state.cut) {
      if (reading.on === false) state.cut.off ??= now;
      if (state.cut.off && now - state.cut.off >= state.cut.minutes * MIN)
        Object.assign(state, { cut: null, back: now });
      else if (!state.cut.off && now - state.cut.at > LOST) state.cut = null;
    }
    if (state.back && (reading.on || now - state.back > BACK)) state.back = null;
    const heats = reading.on && reading.power >= 50 && reading.powerAt >= reading.changedAt;
    if (heats && !state.cut && state.watch) {
      cured.push(dev);
      state.wins.push(now);
      Object.assign(state, { watch: false, tries: 0, t: null });
    }
  }
  return cured;
}

/** Coupe ce contacteur pendant `minutes`. */
export function cutPower(states, dev, { minutes, now, t = null, counted = true }) {
  const state = (states[dev] ??= { tries: 0, wins: [] });
  Object.assign(state, {
    cut: { at: now, minutes, off: null },
    back: null,
    watch: true,
    last: now,
    tries: (state.tries ?? 0) + (counted ? 1 : 0),
    ...(counted ? { t } : {}),
  });
  return state;
}

/**
 * Faut-il couper et remettre le courant ? Un radiateur arrêté par son propre thermostat est aussi à 0 W :
 * un premier essai sans effet fait attendre que la pièce perde encore un demi-degré.
 */
export function needsReset({ state, rule, reading, zero, temp, target, eco, now }) {
  if (!rule || !reading?.on || reading.power === null || reading.power >= 50) return false;
  if (!zero || now - zero < ZERO || state?.cut || state?.back || failed(state, rule)) return false;
  if (temp?.t == null || target === null || temp.t > target - (temp.estimated ? 1 : 0.5))
    return false;
  return !(state?.t != null && temp.t > state.t - 0.5 && temp.t >= eco);
}
