// Une petite maison d'exemple, partagée par les tests.
import { normalizeConfig, normalizeHouse } from '../src/reglages.js';

process.env.TZ = 'Europe/Paris';

export const at = (text) => new Date(text).getTime();

export const config = (over = {}) =>
  normalizeConfig({
    off_peak: '01:00-06:00, 14:00-17:00',
    wh_time: 'free',
    back_mode: 'comfort', // les essais d'avance comptent jusqu'au Confort
    ...over,
  });

export const maison = (over = {}) =>
  normalizeHouse({
    levels: ['RDC'],
    rooms: [
      {
        id: 'salon',
        l: 0,
        name: 'Salon',
        x: 0,
        y: 0,
        w: 6,
        h: 5,
        t: [19, 17, 17, 16, 7],
        types: ['other'],
        rk: 1,
      },
      {
        id: 'cuisine',
        l: 0,
        name: 'Cuisine',
        x: 6,
        y: 0,
        w: 4,
        h: 5,
        t: [19, 17, 17, 16, 7],
        types: ['other'],
        rk: 2,
      },
      {
        id: 'chambre',
        l: 0,
        name: 'Chambre',
        x: 0,
        y: 5,
        w: 6,
        h: 4,
        t: [19, 18, 17, 16, 7],
        types: ['other'],
        rk: 3,
      },
    ],
    items: [
      { id: 'porte', k: 'door', l: 0, x: 6, y: 2, v: 1 },
      { id: 's1', k: 'sensor', l: 0, x: 1, y: 1, dev: 't-salon' },
      { id: 's2', k: 'sensor', l: 0, x: 8, y: 1, dev: 't-cuisine' },
      { id: 's3', k: 'sensor', l: 0, x: 1, y: 7, dev: 't-chambre' },
      { id: 'h1', k: 'heater', l: 0, x: 2, y: 4, dev: 'c-salon', pm: 'man', w: 1400 },
      { id: 'h2', k: 'heater', l: 0, x: 8, y: 4, dev: 'c-cuisine', pm: 'man', w: 900 },
      { id: 'h3', k: 'heater', l: 0, x: 2, y: 8, dev: 'c-chambre', pm: 'man', w: 1500 },
    ],
    people: [{ id: 'a', name: 'Adulte', how: 'button', in: true }],
    wh: { dev: 'c-eau' },
    meter: 'compteur',
    ...over,
  });

export const entree = (over = {}) => ({
  house: maison(),
  config: config({ off_peak_boost: false }),
  people: [{ id: 'a', in: true }],
  habits: {},
  temps: { salon: { t: 17 }, cuisine: { t: 17 }, chambre: { t: 17 } },
  readings: {},
  whReading: null,
  meter: 0,
  learned: {},
  virtual: {},
  now: at('2026-12-30T10:00'),
  ...over,
});
