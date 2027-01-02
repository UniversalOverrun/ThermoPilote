// Ce que l'intégration apprend en regardant : puissances, vitesse de chauffe, écarts entre pièces.
import { solve } from './montees.js';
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
  if (reading.power === null) return !reading.idle;
  if (reading.power >= 50) Object.assign(state, { heat: now, zero: null });
  // Une mesure d'avant l'allumage ne dit rien sur la pause.
  else if (reading.powerAt >= reading.changedAt)
    state.zero ??= Math.max(reading.changedAt, state.heat || now);
  return now - state.heat < 15 * MIN;
}

const USUAL = 1; // °C par heure, avant toute mesure
const DOUBT = 2; // heures de chauffe qui pèsent autant que cette valeur de départ
/** Vitesse de chauffe (°C/h), mesurée sur des périodes de chauffe d'au moins 20 minutes. */
export function learnRate(memory, runs, id, { heating, temperature }, now) {
  const run = runs[id];
  if (!heating || temperature === null) {
    delete runs[id];
    return;
  }
  if (!run) {
    runs[id] = { at: now, t: temperature, seen: now };
    return;
  }
  run.seen = now;
  const hours = (now - run.at) / HOUR;
  if (hours < 1 / 3) return;
  const rate = (temperature - run.t) / hours;
  // Un capteur qui n'a pas encore bougé n'apprend rien : on attend, jusqu'à 2 heures.
  if (rate <= 0.05 && hours < 2) return;
  if (rate > 0.05) {
    // Une longue période compte plus qu'une courte, et aucune n'efface tout le reste.
    memory[id] = ema(memory[id] ?? USUAL, between(rate, 0.2, 6), Math.min(0.5, hours / 3));
  }
  runs[id] = { at: now, t: temperature, seen: now };
}

/**
 * L'appoint d'une pièce voisine se voit au bout d'un moment seulement. Quand il est vu (`spoiled`), ce que la dernière
 * heure a appris est oublié. `log` : { [pièce]: { spoiled, list: [[instant, vitesse d'avant]] } }.
 */
export function forgetStart(log, memory, id, { spoiled, now }) {
  const own = (log[id] ??= { spoiled, list: [], seen: memory.rates[id] });
  const rate = memory.rates[id];
  if (spoiled && !own.spoiled) {
    const old = own.list.find(([at]) => now - at <= HOUR);
    if (old && old[1] !== undefined) memory.rates[id] = old[1];
    const climb = memory.climbs[id]?.at(-1);
    if (climb && now - (climb[0] + climb[2] * HOUR) <= HOUR) memory.climbs[id].pop();
    own.list = [];
  } else if (own.seen !== rate) own.list = [...own.list, [now, own.seen]].slice(-6);
  own.spoiled = spoiled;
  own.seen = memory.rates[id];
}

/**
 * Un jour d'historique de Gladys : montée de température et heures de chauffe à pleine puissance, à
 * ajouter dans `sum` ({ rise, hours }). `temps` et `powers` : [[instant, valeur]], du plus ancien au
 * plus récent ; `full` : puissance du radiateur en marche. Un radiateur coupé ou à moitié allumé ne
 * fait donc pas croire que la pièce chauffe lentement.
 */
export function replayRate(sum, temps, powers, full) {
  const runs = [];
  powers.forEach(([at, watts], i) => {
    if (watts < 50) return;
    // La mesure vaut jusqu'à la suivante, sans deviner plus de 15 min.
    const to = Math.min(powers[i + 1]?.[0] ?? at, at + 15 * MIN);
    const hours = ((to - at) / HOUR) * Math.min(1, watts / full);
    const run = runs.at(-1);
    // Des chauffes coupées par de courtes pauses forment une seule montée, sans compter les pauses.
    if (run && at - run.to <= 30 * MIN) Object.assign(run, { to, hours: run.hours + hours });
    else runs.push({ from: at, to, hours });
  });
  for (const run of runs) {
    if (run.hours < 0.25) continue;
    const first = temps.findLast(([at]) => at <= run.from) ?? temps.find(([at]) => at <= run.to);
    // Le radiateur reste chaud un moment : la température monte encore après l'arrêt.
    const after = temps.filter(([at]) => at > run.from && at <= run.to + 20 * MIN);
    if (!first || run.from - first[0] > HOUR || !after.length) continue;
    const rise = Math.max(...after.map(([, t]) => t)) - first[1];
    // Aucune montée : fenêtre ouverte, ou simple maintien au chaud.
    if (rise < 0.2) continue;
    sum.rise += rise;
    sum.hours += run.hours;
  }
}
/** Une demi-heure de chauffe ne suffit pas à croire une vitesse extrême : elle se rapproche peu à peu de la mesure. */
export const rateOf = ({ rise, hours }) =>
  hours >= 0.5 ? between((rise + USUAL * DOUBT) / (hours + DOUBT), 0.2, 6) : null;
/** Vitesse apprise avant la 0.1.46 : au-delà de 2,5 °C/h presque sans chauffe suivie, elle vient de trop peu de mesures. */
export const calmRate = (rate, climbs) =>
  rate > 2.5 && climbs < 3 ? (rate * 0.5 + USUAL * DOUBT) / (0.5 + DOUBT) : rate;

const PAUSED = 30 * MIN; // coupure la plus longue (redémarrage) qui ne fait pas tout recommencer
/** Oublie les mesures en cours trop anciennes : personne ne sait ce qui s'est passé entre-temps. */
export function keepRuns(runs, now) {
  for (const [id, run] of Object.entries(runs))
    if (!(now - (run.seen ?? 0) <= PAUSED)) delete runs[id];
}

const SKIP = 30 * MIN; // après un arrêt, l'air se refroidit bien plus vite que les murs : rien n'est compté
const LEAST = 30 * MIN; // mesure la plus courte qui compte
const PIECE = 2 * HOUR; // un long arrêt est compté en plusieurs fois
/** Heures sans chauffer qu'il faut en tout pour apprendre, en plusieurs fois s'il le faut. */
export const COOL_HOURS = 2;
const COOL_MOST = 12; // heures sans baisse claire : tout est oublié

/** Une mesure finie rejoint les précédentes. Sa pente vient de toutes ses températures, pas de deux seulement. */
function addPiece(run) {
  const p = run.piece;
  delete run.piece;
  const hours = p ? p.last / HOUR : 0;
  if (!p?.n || p.last < LEAST) return;
  const spread = p.n * p.tt - p.t * p.t;
  if (!(spread > 0)) return;
  run.drop += (-(p.n * p.ty - p.t * p.y) / spread) * hours;
  run.gap += (p.gap / p.n) * hours;
  run.hours += hours;
}

/**
 * Temps de refroidissement d'une pièce (heures) : plus il est grand, mieux elle garde sa chaleur. Mesuré chauffage
 * éteint et fenêtre fermée, en additionnant plusieurs arrêts. `runs` : { [pièce]: { drop, gap, hours, off, piece } },
 * °C perdus, écart avec dehors × heures, heures comptées, début de l'arrêt, mesure en cours.
 */
export function learnCooling(memory, runs, id, { resting, temperature, outside }, now) {
  // Avant la 0.1.56, la mesure en cours avait une autre forme.
  if (!Number.isFinite(runs[id]?.drop)) runs[id] = { drop: 0, gap: 0, hours: 0 };
  const run = runs[id];
  // Arrêt de Thermopilote : personne ne sait ce qui s'est passé, l'arrêt en cours ne compte plus.
  if (run.off && now - run.seen > PAUSED) Object.assign(run, { off: null, piece: undefined });
  // Une mesure qui manque un instant ne dit rien : la suite continue si elle revient vite.
  if (resting && run.off && (temperature === null || outside === null)) return;
  const good = resting && temperature !== null && outside !== null && temperature - outside >= 3;
  if (!good) {
    addPiece(run);
    run.off = null;
  } else {
    run.off ??= now;
    run.seen = now;
    if (now - run.off >= SKIP) {
      const p = (run.piece ??= { at: now, last: 0, n: 0, t: 0, y: 0, tt: 0, ty: 0, gap: 0 });
      p.last = now - p.at;
      const t = p.last / HOUR;
      p.n += 1;
      p.t += t;
      p.y += temperature;
      p.tt += t * t;
      p.ty += t * temperature;
      p.gap += temperature - outside;
      if (p.last >= PIECE) addPiece(run);
    }
  }
  const enough = run.hours >= COOL_HOURS - 1e-6 && run.drop >= 0.3;
  if (enough || run.hours > COOL_MOST) {
    // Une pièce qui se réchauffe sans chauffage (soleil, voisine) n'apprend rien.
    if (run.drop > 0)
      memory[id] = ema(memory[id], between(run.gap / Math.max(run.drop, 0.05), 8, 200), 0.3);
    Object.assign(run, { drop: 0, gap: 0, hours: 0 });
  }
}

/** Heures sans chauffer déjà comptées, mesure en cours comprise. */
export const cooledHours = (run) =>
  Number.isFinite(run?.drop) ? run.hours + (run.piece?.last ?? 0) / HOUR : 0;

const ENOUGH = 36; // six heures de mesures
const SPREAD = 0.03; // en dessous, le chauffage n'a pas assez changé pour juger
const SLOW = 0.003; // environ deux jours : le jour et la nuit comptent autant
const short = (v) => Math.round(v * 1e6) / 1e6;

/**
 * Écart habituel entre deux pièces, au plus une fois toutes les 10 minutes. `heats` : chauffe récente
 * de chaque pièce (voir heatShare). `s` garde les moyennes de la chauffe v, de l'écart d, de v² et de
 * v × d : elles donnent l'écart sans chauffage, et ce que le chauffage de la pièce y ajoute.
 */
export function learnOffsets(memory, pairs, measured, now, heats = {}) {
  if (memory.at && now - memory.at < 10 * MIN) return;
  memory.at = now;
  memory.v ??= {};
  // `state` : porte avec un capteur, ouverte ou fermée. L'écart est appris à part dans chaque état.
  const keys = pairs.flatMap(([a, b, state]) =>
    state
      ? [
          [a, b, `${a}>${b}`],
          [a, b, `${a}>${b}|${state}`],
        ]
      : [[a, b, `${a}>${b}`]],
  );
  for (const [a, b, key] of keys) {
    if (measured[a] == null || measured[b] == null) continue;
    const old = memory.v[key];
    const n = Math.min(500, (old?.n ?? 0) + 1);
    memory.v[key] = { v: ema(old?.v, measured[a] - measured[b], Math.max(1 / n, 0.01)), n };
    const m = Math.min(1e4, (old?.m ?? 0) + 1);
    const [d, v] = [measured[a] - measured[b], heats[a] ?? 0];
    const weight = Math.max(1 / m, SLOW);
    const last = old?.s ?? [0, 0, 0, 0];
    memory.v[key].m = m;
    memory.v[key].s = [v, d, v * v, v * d].map((x, i) => short(last[i] + weight * (x - last[i])));
    // Avec la chauffe des deux pièces. Compté à part : les mesures d'avant la 0.1.43 n'avaient pas la voisine.
    const w = heats[b] ?? 0;
    const k = Math.min(1e4, (old?.k ?? 0) + 1);
    const part = Math.max(1 / k, SLOW);
    const both = old?.b ?? Array(8).fill(0);
    memory.v[key].k = k;
    memory.v[key].b = [v, w, d, v * v, w * w, v * w, v * d, w * d].map((x, i) =>
      short(both[i] + part * (x - both[i])),
    );
  }
}

const BOTH = 72; // douze heures : les nouvelles mesures remplacent celles sans la voisine
const EFFECT = 0.8; // °C par heure de chauffe récente, tant que les mesures ne le montrent pas

/**
 * Écart quand aucune des deux pièces ne chauffe, effet de la chauffe de la pièce (`gain`) et de la voisine
 * (`other`), séparés par les moindres carrés. Vu de l'autre pièce, l'écart est exactement l'opposé.
 */
function pairOf([v, w, d, vv, ww, vw, vd, wd], deduced) {
  const [A, B, C, D, E] = [vv - v * v, ww - w * w, vw - v * w, vd - v * d, wd - w * d];
  const keep = (x) => between(x, 0.2, 4);
  let gain = deduced ?? EFFECT;
  let other = EFFECT;
  const det = A * B - C * C;
  // Deux pièces qui chauffent toujours ensemble : leurs effets ne se séparent pas.
  if (A > SPREAD && B > SPREAD && det > 0.1 * A * B) {
    gain = keep((D * B - E * C) / det);
    other = keep((D * C - E * A) / det);
  } else if (A > SPREAD && B <= SPREAD) gain = keep((D + other * C) / A);
  else if (B > SPREAD && A <= SPREAD) other = keep((gain * C - E) / B);
  return { offset: d - gain * v + other * w, gain, other };
}

/**
 * Écart sans chauffage (`offset`) et effet d'une heure de chauffe (`gain`, null si inconnu : l'écart est
 * alors celui d'une chauffe moyenne, `usual`). `deduced` : effet déduit de la puissance et de la taille, qui
 * sert seulement tant que les mesures ne le montrent pas. `back` : le même écart vu de l'autre pièce. Sans lui,
 * la chauffe de la voisine reste dans l'écart, et chacune semble plus froide que l'autre.
 */
export function offsetOf({ v, s, m = 0, b, k = 0, fit }, deduced = null, back = null) {
  if (fit) {
    if (fit.seen || deduced === null) return fit;
    return { ...fit, gain: deduced, offset: fit.offset + (fit.gain - deduced) * fit.heat };
  }
  if (k >= BOTH || (k >= ENOUGH && k >= m)) return pairOf(b, deduced);
  if (m < ENOUGH) return { offset: v, gain: null, usual: s ? s[0] : 0.3 };
  const gain = gainOf(s, deduced);
  const own = s[1] - gain * s[0];
  if (!back?.s || !(back.m >= ENOUGH)) return { offset: own, gain };
  const other = gainOf(back.s, null);
  return { offset: own + other * back.s[0], gain, other };
}
/** Chauffage presque toujours allumé, ou presque jamais : son effet ne se voit pas encore. */
function gainOf([heat, gap, heat2, both], deduced) {
  const spread = heat2 - heat * heat;
  return spread > SPREAD ? between((both - heat * gap) / spread, 0.2, 4) : (deduced ?? EFFECT);
}

/**
 * Accorde tous les écarts entre eux. Deux à deux, chaque paire donne à la même pièce un effet du chauffage
 * différent : A plus froide que B, B égale à C, et pourtant A plus chaude que C. Ici chaque pièce a un seul niveau
 * sans chauffer et un seul effet de sa chauffe, cherchés ensemble sur toutes les mesures des paires (moindres
 * carrés). Tous les écarts en découlent. Rend les mêmes écarts avec `fit` en plus. `missing` : seulement là où la
 * chauffe des deux pièces n'a pas encore été assez mesurée ensemble. Ailleurs, pour estimer une température, la
 * paire seule est un peu plus juste (40 maisons simulées : 0,22 °C d'erreur contre 0,25).
 */
export function agree(offsets = {}, missing = false) {
  const pairs = [];
  for (const [key, own] of Object.entries(offsets)) {
    const [a, b, more] = key.split('>');
    // Une seule fois par paire : vue de l'autre pièce, c'est la même mesure.
    if (!b || more !== undefined || b.includes('|') || a > b) continue;
    const back = offsets[`${b}>${a}`];
    if (!(own.m >= ENOUGH) || !(back?.m >= ENOUGH)) continue;
    const n = Math.min(own.m, back.m, 1000);
    if (own.b && own.k >= BOTH) pairs.push({ a, b, n, s: own.b });
    else {
      // Mesures d'avant la 0.1.43 : chaque sens ne connaît que sa pièce. Les deux chauffes sont crues sans lien.
      const [v, d, vv, vd] = own.s;
      const [w, e, ww, we] = back.s;
      const gap = (d - e) / 2;
      pairs.push({
        a,
        b,
        n,
        s: [v, w, gap, vv, ww, v * w, vd + v * (gap - d), w * (gap + e) - we],
      });
    }
  }
  const rooms = [...new Set(pairs.flatMap((p) => [p.a, p.b]))];
  if (rooms.length < 3) return offsets;
  const size = rooms.length;
  const at = new Map(rooms.map((id, i) => [id, i]));
  const total = pairs.reduce((sum, p) => sum + p.n, 0);
  const grid = (n) => Array.from({ length: n }, () => Array(n).fill(0));

  // Effet de chaque chauffe : sur ce qui varie autour de la moyenne de chaque paire.
  const M = grid(size);
  const y = Array(size).fill(0);
  const spread = Array(size).fill(0);
  for (const { a, b, n, s } of pairs) {
    const [v, w, d, vv, ww, vw, vd, wd] = s;
    const [i, j, part] = [at.get(a), at.get(b), n / total];
    M[i][i] += part * (vv - v * v);
    M[j][j] += part * (ww - w * w);
    M[i][j] -= part * (vw - v * w);
    M[j][i] -= part * (vw - v * w);
    y[i] += part * (vd - v * d);
    y[j] -= part * (wd - w * d);
    spread[i] = Math.max(spread[i], vv - v * v);
    spread[j] = Math.max(spread[j], ww - w * w);
  }
  const PRIOR = 0.02 / size; // l'effet habituel, tant que les mesures n'en disent rien
  for (let i = 0; i < size; i += 1) {
    M[i][i] += PRIOR;
    y[i] += PRIOR * EFFECT;
  }
  const gains = solve(M, y)?.map((g) => between(g, 0.2, 4));
  if (!gains) return offsets;

  // Puis le niveau de chaque pièce, sans chauffer. Leur moyenne est libre : seuls les écarts comptent.
  const L = grid(size);
  const z = Array(size).fill(0);
  for (const { a, b, n, s } of pairs) {
    const [i, j, part] = [at.get(a), at.get(b), n / total];
    const gap = s[2] - gains[i] * s[0] + gains[j] * s[1];
    L[i][i] += part;
    L[j][j] += part;
    L[i][j] -= part;
    L[j][i] -= part;
    z[i] += part * gap;
    z[j] -= part * gap;
  }
  for (let i = 0; i < size; i += 1) L[i][i] += 1e-6;
  const levels = solve(L, z);
  if (!levels) return offsets;

  const out = { ...offsets };
  for (const { a, b, s } of pairs)
    for (const [from, to, heat] of [
      [a, b, s[0]],
      [b, a, s[1]],
    ]) {
      if (missing && offsets[`${from}>${to}`].k >= BOTH) continue;
      const [i, j] = [at.get(from), at.get(to)];
      const fit = {
        offset: levels[i] - levels[j],
        gain: gains[i],
        other: gains[j],
        heat,
        seen: spread[i] > SPREAD,
      };
      out[`${from}>${to}`] = { ...offsets[`${from}>${to}`], fit };
    }
  return out;
}

const HALF = 72;
/** Mesures retenues pour un écart : une toutes les 10 minutes, capteurs des deux pièces en marche. */
export const countOf = ({ m, n = 0 }) => m ?? n;
/** Part de l'appris face au calcul de départ : la moitié après 12 h de mesures, tout après 7 jours. */
export const trustOf = (count) => Math.min(1, (1.08 * count) / (count + HALF));

/** Effet du chauffage vu dans les mesures, et non supposé. */
export const heatSeen = ({ s, m = 0 }) => m >= ENOUGH && s[2] - s[0] * s[0] > SPREAD;

/** Durée d'une chauffe complète du ballon : elle finit quand il est alimenté sans consommer. */
export function learnWater(memory, reading, now) {
  if (reading.on && reading.power !== null && reading.power >= 50) {
    memory.start ??= now;
    memory.hot = false;
    memory.last = now;
  } else if (memory.start && reading.on && reading.power !== null && now - memory.last >= 5 * MIN) {
    const hours = (memory.last - memory.start) / HOUR;
    // Quelques minutes : le thermostat garde l'eau chaude, ce n'est pas une chauffe complète.
    if (hours >= 0.25) memory.hours = Math.max(0.5, ema(memory.hours, hours, 0.4));
    memory.hot = true;
    memory.hotAt = now;
    memory.start = null;
  } else if (!reading.on) {
    memory.start = null;
  }
}

const HEATED = 15 * MIN; // chauffe la plus courte qui compte
const RISES = 90 * MIN; // temps laissé à la chaleur du radiateur pour arriver
/**
 * De combien la pièce monte encore après l'arrêt du chauffage. `runs` : { [pièce]: { from, t, off, top, seen } } ;
 * `memory` : { [pièce]: { v, n } }. Une température `null` (fenêtre, appoint) annule la mesure.
 */
export function learnCoast(memory, runs, id, { heating, temperature }, now) {
  const run = runs[id];
  const finish = () => {
    const old = memory[id];
    const n = Math.min(50, (old?.n ?? 0) + 1);
    const rise = between(run.top - run.t, 0, 2);
    memory[id] = { v: ema(old?.v, rise, Math.max(0.25, 1 / n)), n };
    delete runs[id];
  };
  if (temperature === null || (run && now - run.seen > PAUSED)) {
    delete runs[id];
    return;
  }
  if (heating) {
    // Rallumé trop tôt pour voir la fin de la montée : cet arrêt ne compte que s'il a duré un peu.
    if (run?.off && now - run.off >= HEATED * 2) finish();
    const from = runs[id] && !run.off ? run.from : now;
    runs[id] = { from, t: temperature, off: null, top: temperature, seen: now };
    return;
  }
  if (!run) return;
  run.seen = now;
  if (!run.off) {
    if (now - run.from < HEATED) {
      delete runs[id];
      return;
    }
    run.off = now;
  }
  run.top = Math.max(run.top, temperature);
  if (now - run.off >= RISES || temperature <= run.top - 0.3) finish();
}

const MEAN = 72 * HOUR; // la saison suit la température dehors des trois derniers jours
const WARM = 20; // °C en moyenne : les clims peuvent refroidir
const COOL = 16; // °C : le chauffage reprend
const COLD_ROOM = 16; // °C dans une pièce : plus la saison de refroidir
/** Saison des clims réversibles. `memory` : { at, t, cool }, gardé d'un passage à l'autre et modifié sur place. */
export function followSeason(memory, { outside, inside = [], now }) {
  if (outside !== null) {
    const share = memory.at ? Math.min(1, (now - memory.at) / MEAN) : 1;
    memory.t = (memory.t ?? outside) + (outside - (memory.t ?? outside)) * share;
    memory.at = now;
  }
  const t = memory.t ?? null;
  if (t !== null && t >= WARM) memory.cool = true;
  if (t === null || t <= COOL || inside.some((v) => v < COLD_ROOM)) memory.cool = false;
  return memory.cool;
}
