// Ce que l'intégration apprend en regardant : puissances, vitesse de chauffe, écarts entre pièces.
import { HOUR, MIN } from './temps.js';

const ema = (old, value, k) => (old === undefined ? value : old + (value - old) * k);
const between = (v, a, b) => Math.min(b, Math.max(a, v));

/** Retient la puissance d'un appareil allumé. Une mesure proche de 0 W ne compte jamais. */
export function learnPower(memory, id, reading, seen = {}) {
  if (!reading.on || reading.power === null || reading.power < 50) return;
  if (reading.powerAt < reading.changedAt) return; // mesure prise avant l'allumage
  // Une même mesure relue dix fois n'apprend qu'une fois.
  const last = seen[id];
  if (last?.at && last.at === reading.powerAt) return;
  const old = memory[id];
  const low = old !== undefined && reading.power < old * 0.6;
  seen[id] = { at: reading.powerAt, low: low ? (last?.low ?? reading.powerAt) : null };
  // Bien plus bas que d'habitude : montée en puissance, ou un seul des deux radiateurs en marche.
  // On n'y croit qu'après 3 jours sans jamais revoir la puissance habituelle.
  if (low && reading.powerAt - seen[id].low < 72 * HOUR) return;
  // Monte vite, descend lentement : on préfère surestimer un peu.
  memory[id] = Math.round(
    ema(old, reading.power, old !== undefined && reading.power < old ? 0.05 : 0.5),
  );
}

/**
 * Un radiateur se règle aussi tout seul : allumé, il fait de courtes pauses à 0 W. `memory` garde
 * la dernière puissance vue et le début de la pause. Rend true s'il chauffe, pauses comprises.
 */
export function trackPauses(memory, id, reading, now) {
  const state = (memory[id] ??= { heat: 0, zero: null });
  if (!reading.on) {
    Object.assign(state, { heat: 0, zero: null });
    return false;
  }
  if (reading.power === null) return true;
  if (reading.power >= 50) Object.assign(state, { heat: now, zero: null });
  // Une mesure d'avant l'allumage ne dit rien sur la pause.
  else if (reading.powerAt >= reading.changedAt)
    state.zero ??= Math.max(reading.changedAt, state.heat || now);
  return now - state.heat < 15 * MIN;
}

/** Vitesse de chauffe (°C/h), mesurée sur des périodes de chauffe d'au moins 20 minutes. */
export function learnRate(memory, runs, id, { heating, temperature }, now) {
  const run = runs[id];
  if (!heating || temperature === null) {
    delete runs[id];
    return;
  }
  if (!run) {
    runs[id] = { at: now, t: temperature };
    return;
  }
  const hours = (now - run.at) / HOUR;
  if (hours < 1 / 3) return;
  const rate = (temperature - run.t) / hours;
  // Un capteur qui n'a pas encore bougé n'apprend rien : on attend, jusqu'à 2 heures.
  if (rate <= 0.05 && hours < 2) return;
  if (rate > 0.05) memory[id] = ema(memory[id], between(rate, 0.2, 6), 0.3);
  runs[id] = { at: now, t: temperature };
}

/** Écart habituel entre une pièce et sa voisine, au plus une fois toutes les 10 minutes. */
export function learnOffsets(memory, pairs, measured, now) {
  if (memory.at && now - memory.at < 10 * MIN) return;
  memory.at = now;
  memory.v ??= {};
  for (const [a, b] of pairs) {
    if (measured[a] == null || measured[b] == null) continue;
    const key = `${a}>${b}`;
    const old = memory.v[key];
    const n = Math.min(500, (old?.n ?? 0) + 1);
    memory.v[key] = { v: ema(old?.v, measured[a] - measured[b], Math.max(1 / n, 0.01)), n };
  }
}

/** Durée d'une chauffe complète du ballon : elle finit quand il est alimenté sans consommer. */
export function learnWater(memory, reading, now) {
  if (reading.on && reading.power !== null && reading.power >= 50) {
    memory.start ??= now;
    memory.hot = false;
    memory.last = now;
  } else if (memory.start && reading.on && reading.power !== null && now - memory.last >= 5 * MIN) {
    memory.hours = Math.max(0.5, ema(memory.hours, (memory.last - memory.start) / HOUR, 0.4));
    memory.hot = true;
    memory.hotAt = now;
    memory.start = null;
  } else if (!reading.on) {
    memory.start = null;
  }
}
