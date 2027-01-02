// Le fichier « pour un problème » : lire Gladys sans la gêner, dire ce qui est réduit ou manquant, et écrire
// un gros fichier par petits morceaux, pour ne jamais retarder une décision.
import { HOUR, MIN } from './temps.js';

const DAY = 24 * HOUR;
const LONGEST = 5 * MIN; // temps laissé à la lecture de Gladys
const REST = 2e3; // pause la plus longue entre deux lectures
const FULL = { days: 2, most: 10e3 }; // compteur, puissances, températures : chaque mesure
const FINE = { days: 7, most: 3000 }; // puis une moyenne toutes les quelques minutes
const HOURLY = 60; // puis une ligne par heure, et une par jour jusqu'à un an
const YEAR = 365;
const MOST = 10e3; // changements d'un contacteur ou d'un capteur d'ouverture

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tidy = (v) => Math.round(v * 100) / 100;

/** [heure, valeur], ou [heure, moyenne, minimum, maximum] quand Gladys a réuni plusieurs mesures. */
function pointOf(s) {
  const t = new Date(s.created_at).getTime();
  const v = Number(s.value);
  if (s.value === null || !Number.isFinite(t) || !Number.isFinite(v)) return null;
  return s.count_value > 1 && s.min_value !== s.max_value
    ? [t, tidy(v), tidy(s.min_value), tidy(s.max_value)]
    : [t, tidy(v)];
}

/**
 * Un an de mesures pour chaque `keys`. Les plus récentes d'abord, car ce sont elles qui expliquent un problème.
 * Une lecture à la fois, puis une pause aussi longue : Gladys garde la moitié de son temps. `steps` est prévenu
 * avant chaque appareil. Rend { values, cut, missing, seconds } : ce qui est réduit ou coupé est toujours dit.
 */
export async function readGladys({
  client,
  keys,
  binary,
  now,
  steps = () => {},
  most = LONGEST,
  rest = REST,
}) {
  const begun = Date.now();
  const values = {};
  const cut = {};
  const missing = [];
  let failures = 0;
  const day = (t) =>
    new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const read = async (key, from, to, options) => {
    const start = Date.now();
    try {
      const found = await client.states(
        key,
        Math.round((to - from) / MIN),
        Math.round((now - to) / MIN),
        options,
      );
      failures = 0;
      return found;
    } catch (e) {
      failures += 1;
      throw e;
    } finally {
      await pause(Math.min(rest, Date.now() - start));
    }
  };

  for (const [done, key] of keys.entries()) {
    steps(done, keys.length);
    // Gladys ne répond plus, ou trop lentement : ce qui est lu suffit.
    if (failures >= 3 || Date.now() - begun > most) {
      missing.push(key);
      continue;
    }
    const parts = [];
    const notes = [];
    try {
      if (binary(key)) {
        for (const [near, far] of [
          [0, FINE.days],
          [FINE.days, YEAR],
        ]) {
          const to = now - near * DAY;
          let from = now - far * DAY;
          let found = await read(key, from, to, { most: MOST });
          // Gladys garde les plus anciens changements quand il y en a trop : on resserre sur les plus récents.
          while (found.length >= MOST && to - from > HOUR) {
            from = to - (to - from) / 4;
            found = await read(key, from, to, { most: MOST });
          }
          parts.unshift(found);
          if (from > now - far * DAY) {
            notes.push(`Trop de changements : rien avant le ${day(from)}`);
            break;
          }
        }
      } else {
        parts.unshift(await read(key, now - FULL.days * DAY, now, { most: FULL.most }));
        if (parts[0].some((s) => s.count_value > 1))
          notes.push('Deux derniers jours : plusieurs mesures réunies par point');
        for (const [near, far, options] of [
          [FULL.days, FINE.days, { most: FINE.most }],
          [FINE.days, HOURLY, { group: 'hour' }],
          [HOURLY, YEAR, { group: 'day' }],
        ])
          parts.unshift(await read(key, now - far * DAY, now - near * DAY, options));
      }
    } catch (e) {
      if (!parts.length) {
        missing.push(key);
        continue;
      }
      notes.push(`Mesures plus anciennes pas lues : ${e.message}`);
    }
    values[key] = parts.flat().map(pointOf).filter(Boolean);
    if (notes.length) cut[key] = notes;
  }
  steps(keys.length, keys.length);
  return { values, cut, missing, seconds: Math.round((Date.now() - begun) / 1000) };
}

const split = (x) => Array.isArray(x) || (x !== null && typeof x === 'object');

/**
 * Le fichier en texte, par morceaux. Rend la main au moins toutes les 20 ms. `mask` : remplace les noms d'une
 * valeur, et `mask.key` ceux d'une clé.
 */
export async function pour(file, mask = Object.assign((x) => x, { key: (k) => k })) {
  const out = [];
  let since = performance.now();
  const breathe = async () => {
    if (performance.now() - since < 20) return;
    await new Promise((resolve) => setImmediate(resolve));
    since = performance.now();
  };
  const put = async (x, depth) => {
    if (Array.isArray(x) && x.length > 200) {
      for (let i = 0; i < x.length; i += 200) {
        out.push((i ? ',' : '[') + JSON.stringify(mask(x.slice(i, i + 200))).slice(1, -1));
        await breathe();
      }
      out.push(']');
    } else if (split(x) && !Array.isArray(x) && depth < 3 && !('label' in x)) {
      let first = true;
      out.push('{');
      for (const [k, v] of Object.entries(x)) {
        if (v === undefined || mask.hidden?.(k)) continue;
        out.push(`${first ? '' : ','}${JSON.stringify(mask.key(k))}:`);
        first = false;
        // Les réglages ne portent aucun nom, et l'import doit pouvoir les relire.
        if (k === 'config' && !depth) out.push(JSON.stringify(v));
        else if (split(v)) await put(v, depth + 1);
        else out.push(JSON.stringify(mask(v, k)));
      }
      out.push('}');
    } else {
      out.push(JSON.stringify(mask(x)) ?? 'null');
      await breathe();
    }
  };
  await put(file, 0);
  return out;
}

const DEVICES = new Set([
  'dev',
  'ref',
  'meter',
  'sun',
  'deal',
  'colors',
  'rates',
  'stops',
  'gauges',
]);

/** Ce qui change entre deux réglages, en texte : « Salon, t.0 : 19 → 20 ». */
export function changesOf(a, b, path = '', out = []) {
  const name = (x, k) => x?.name || k;
  const show = (v) => (v === undefined ? 'rien' : split(v) ? 'nouveau' : String(v));
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    if (out.length >= 20) break;
    const [x, y] = [a?.[k], b?.[k]];
    if (x === y) continue;
    if (DEVICES.has(k)) {
      // Un identifiant d'appareil peut porter un prénom : pas dans un texte.
      if (JSON.stringify(x) !== JSON.stringify(y))
        out.push(`${path}${path ? ', ' : ''}${k} : ${y ? 'autre appareil' : 'aucun appareil'}`);
      continue;
    }
    const at = `${path}${path ? ', ' : ''}${name(y ?? x, k)}`;
    if (split(x) && split(y)) {
      // Pièces, appareils, personnes : comparés par leur identifiant, pas par leur place.
      const byId = (l) => Object.fromEntries(l.map((e) => [e.id, e]));
      const ids = Array.isArray(x) && Array.isArray(y) && [...x, ...y].every((e) => e?.id);
      changesOf(ids ? byId(x) : x, ids ? byId(y) : y, at, out);
    } else out.push(`${at} : ${show(x)} → ${split(x) ? 'retiré' : show(y)}`);
  }
  return out;
}
