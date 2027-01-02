// Copie du plan, des appareils choisis et de ce qui est appris, gardée dans la base de Gladys.
// Ses sauvegardes prennent la base, mais pas les fichiers des intégrations : sans cette copie, une
// restauration sur une autre machine ferait tout perdre.
import { gunzipSync, gzipSync } from 'node:zlib';

export const DAY = 864e5;
// Une copie normale fait quelques milliers de caractères : au-delà, on ne charge pas la base de Gladys.
const MAX = 200e3;
// Ni la clé d'accès, ni ce qui ne vaut que sur le moment.
export const KEPT = [
  'home', // numéro au hasard de cette installation, pour reconnaître ses propres fichiers
  'power',
  'rates',
  'cooling',
  'coasts',
  'coolRates',
  'season',
  'climbs',
  'offsets',
  'air',
  'water',
  'waters',
  'habits',
  'presence',
  'people',
  'delay',
  'balance',
];

const pack = (value) => gzipSync(JSON.stringify(value)).toString('base64');

/** Trop gros avec ce qui est appris : le plan et les appareils passent d'abord. */
export function makeCopy(at, house, memory) {
  const learned = Object.fromEntries(KEPT.map((k) => [k, memory[k]]));
  const whole = pack({ v: 1, at, house, learned });
  if (whole.length <= MAX) return whole;
  // Un an de chauffes pèse le plus, et se réapprend.
  const light = pack({ v: 1, at, house, learned: { ...learned, climbs: undefined } });
  return light.length <= MAX ? light : pack({ v: 1, at, house, learned: {} });
}

/** Copie relue, ou null si elle est absente ou abîmée. */
export function readCopy(text) {
  if (typeof text !== 'string' || !text) return null;
  try {
    const plain = gunzipSync(Buffer.from(text, 'base64'), { maxOutputLength: 20e6 });
    const { v, at, house, learned } = JSON.parse(plain);
    if (v !== 1 || !house || typeof house !== 'object') return null;
    const known = Object.entries(learned ?? {}).filter(([k, x]) => KEPT.includes(k) && x);
    return { at: Number(at) || 0, house, learned: Object.fromEntries(known) };
  } catch {
    return null;
  }
}
