// Coût de l'électricité : prix du kWh à un instant, et façon de l'écrire.
import { CONTRACTS, pricesOf, rateAt } from './tarif.js';
import { HOUR, localDay } from './temps.js';

const CENTS = { '€': ['ct', 'centimes'], '£': ['p', 'pence'], $: ['¢', 'cents'] };

/** 0.214 → « 21 ct », ou « 21 centimes » en entier (`long`) ; 1.5 → « 1,50 € ». Vide sans montant. */
export function money(value, sign = '€', { long = false } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const cents = Math.round(value * 100);
  if (cents < 100) {
    const [short, word] = CENTS[sign] ?? ['ct', 'centimes'];
    return `${cents} ${!long ? short : cents < 2 ? word.replace(/s$/, '') : word}`;
  }
  return `${value < 100 ? value.toFixed(2).replace('.', ',') : Math.round(value)} ${sign}`;
}

/**
 * Prix du kWh à cet instant, ou null s'il n'est pas connu : prix non saisis, ou couleur du jour inconnue.
 * `former` : { until, contract, prices }, les prix d'avant le dernier changement prévu.
 */
export function costAt(config, days, time, former = null) {
  if (config.contract === 'gladys') {
    const rate = config.deal?.at(time);
    return !rate || rate.name === 'Prix pas connu' ? null : rate.price;
  }
  const kind = CONTRACTS[config.contract].days;
  const day = localDay(time - (kind === 'tempo' ? 6 : 1) * HOUR);
  if (kind && !days?.[day]) return null;
  const old = former?.contract === config.contract && localDay(time) < former.until;
  const used = old ? { ...config, ...former.prices, live: null, next_prices: '' } : config;
  return pricesOf(used, time).typed ? rateAt(used, days, time).price : null;
}

/** Ce qui, une fois changé à la main, oblige à recompter les jours gardés. */
export const pricesSigned = (config) =>
  JSON.stringify([
    config.contract,
    config.price_mode,
    ...(config.price_mode === 'dev'
      ? []
      : Object.keys(CONTRACTS[config.contract].prices).map((key) => config[key])),
  ]);
