// Transforme la liste d'appareils de Gladys en lectures utiles. Lecture seule.
import { isOwn } from './appareil.js';
import { driveOf, orderText, readDrive } from './reglables.js';
import { sunKind } from './soleil.js';
import { HOUR, MIN } from './temps.js';

const isPower = (f) =>
  f.type === 'power' && ['switch', 'energy-sensor', 'teleinformation'].includes(f.category);
const isSwitch = (f) => f.type === 'binary' && f.category === 'switch' && !f.read_only;
const isTemperature = (f) => f.category === 'temperature-sensor' && f.type === 'decimal';
// Un texte (« Rouge », « Jour EJP ») ou un jour de pointe donné par 0 ou 1.
const isDay = (f) =>
  ['text', 'risk'].includes(f.category) || (f.category === 'energy-sensor' && f.type === 'binary');
// Prix du kWh donné par un appareil, dans une vraie monnaie.
export const MONEY = { euro: 'EUR', 'pound-sterling': 'GBP', dollar: 'USD' };
const isPrice = (f) => f.category === 'currency' && Boolean(MONEY[f.unit]);
const isPresence = (f) =>
  (f.category === 'presence-sensor' || f.type === 'binary' || f.type === 'push') && !isSwitch(f);

const isOpening = (f) =>
  f.category === 'opening-sensor' || (f.type === 'binary' && isPresence(f) && !isBatteryLow(f));
const isAir = (f, type) => f.category === 'air-conditioning' && f.type === type;
const isBatteryLow = (f) => f.category === 'battery-low';
const isEmptyBattery = (f) =>
  f.category === 'battery' && f.type === 'integer' && f.last_value !== null && f.last_value <= 1;

/** Valeur actuelle en clair, pour reconnaître le bon appareil dans une liste. */
function describe(feature, entry, now) {
  if (feature.category === 'text') return entry.text ? entry.text.slice(0, 40) : 'aucune valeur';
  const value = finite(entry.value);
  if (value === null) return 'aucune valeur';
  if (isTemperature(feature)) {
    const days = Math.floor((now - entry.at) / (24 * HOUR));
    const unit = entry.unit === 'fahrenheit' ? '°F' : '°C';
    const text = `${String(Math.round(value * 10) / 10).replace('.', ',')} ${unit}`;
    return entry.at && days >= 1 ? `${text}, sans nouvelle valeur depuis ${days} j` : text;
  }
  if (isPrice(feature))
    return `${String(value).replace('.', ',')} ${{ EUR: '€', GBP: '£', USD: '$' }[MONEY[entry.unit]]}`;
  if (feature.category === 'risk') return String(value);
  if (isPower(feature) || sunKind(feature))
    return `${Math.round(value * (entry.unit === 'kilowatt' ? 1000 : 1))} W`;
  const drive = driveOf(feature);
  if (drive && drive !== 'pilot' && entry.unit === 'fahrenheit')
    return orderText(drive, ((value - 32) * 5) / 9);
  if (drive) return orderText(drive, value);
  if (isSwitch(feature)) return value === 1 ? 'allumé' : 'éteint';
  if (feature.category === 'opening-sensor') return value === 0 ? 'ouvert' : 'fermé';
  return value === 1 ? 'actif' : 'inactif';
}

/** Pile (%) et signal (0 à 5, comme dans Gladys) d'un capteur ; null quand il ne les donne pas. */
function healthOf(device) {
  const find = (test) => device.features.find(test);
  const battery = finite(find((f) => f.category === 'battery' && f.type === 'integer')?.last_value);
  const alarm = finite(find(isBatteryLow)?.last_value) === 1;
  const radio = find((f) => f.category === 'signal' && f.type === 'integer');
  const { min = 0, max = 100 } = radio ?? {};
  const value = finite(radio?.last_value);
  return {
    battery: battery === null ? null : Math.round(Math.min(100, Math.max(0, battery))),
    low: alarm || (battery !== null && battery < 20),
    signal:
      value === null || max <= min
        ? null
        : Math.max(0, Math.min(5, Math.round(((value - min) * 5) / (max - min)))),
  };
}

/**
 * Index des fonctionnalités par sélecteur, et listes proposées dans l'interface. `gauges` : mesure de puissance choisie
 * à la main pour un contacteur, dans un autre appareil, ou `none`.
 */
export function indexDevices(devices, now = Date.now(), gauges = {}) {
  const features = {};
  const choices = {
    sensor: [],
    heater: [],
    meter: [],
    presence: [],
    window: [],
    day: [],
    price: [],
    sun: [],
  };
  for (const device of devices ?? []) {
    if (isOwn(device)) continue;
    const power = device.features?.find(isPower);
    const heard = (device.features ?? []).map((f) =>
      f.last_value_changed ? new Date(f.last_value_changed).getTime() : 0,
    );
    for (const feature of device.features ?? []) {
      const several = device.features.filter(
        (f) => f.category === feature.category && f.type === feature.type,
      );
      const label = several.length > 1 ? `${device.name} (${feature.name})` : device.name;
      const entry = {
        value: feature.last_value,
        text: typeof feature.last_value_string === 'string' ? feature.last_value_string : null,
        // Humidité donnée par le même capteur que la température.
        humidity: isTemperature(feature)
          ? finite(device.features.find((f) => f.category === 'humidity-sensor')?.last_value)
          : null,
        at: feature.last_value_changed ? new Date(feature.last_value_changed).getTime() : 0,
        unit: feature.unit,
        label,
        opening: feature.category === 'opening-sensor',
        // Dernier signe de vie de l'appareil, toutes valeurs confondues, et pile vide.
        alive: Math.max(0, ...heard),
        talks: heard.length > 1,
        battery: device.features.some(isEmptyBattery),
        ...(isTemperature(feature) ? { health: healthOf(device) } : {}),
        // Le contacteur est relié à la mesure de puissance du même appareil, si elle est unique.
        power:
          (isSwitch(feature) || driveOf(feature)) &&
          power &&
          device.features.filter(isPower).length === 1
            ? power.selector
            : null,
      };
      let drive = driveOf(feature);
      // Sans marche et arrêt à part (Matter), rien ne dit comment éteindre cette clim.
      const onOff = device.features.filter((f) => isAir(f, 'binary') && !f.read_only);
      if (drive === 'ac' && onOff.length !== 1) drive = null;
      if (drive) {
        const sister = (type) =>
          device.features.find((f) => f.category === 'thermostat' && f.type === type);
        Object.assign(entry, { drive, min: feature.min, max: feature.max });
        if (drive === 'target') {
          const mode = sister('mode');
          entry.mode = mode && !mode.read_only ? mode.selector : null;
          entry.state = sister('operating-state')?.selector ?? null;
        }
        if (drive === 'ac') {
          const mode = device.features.find((f) => isAir(f, 'mode') && !f.read_only);
          Object.assign(entry, { binary: onOff[0].selector, mode: mode?.selector ?? null });
        }
      }
      const sun = sunKind(feature);
      if (sun) {
        entry.sun = sun;
        // Le même appareil dit souvent aussi ce que la maison achète.
        entry.bought = device.features.find(
          (f) => f.category === 'grid-sensor' && f.type === 'input-power',
        )?.selector;
      }
      features[feature.selector] = entry;
      const choice = {
        value: feature.selector,
        label,
        room: device.room?.name ?? '',
        power: Boolean(entry.power),
        ...(drive ? { drive } : {}),
        now: describe(feature, entry, now),
      };
      if (isTemperature(feature)) choices.sensor.push(choice);
      if (isSwitch(feature) || drive) choices.heater.push(choice);
      if (isPower(feature)) choices.meter.push(choice);
      if (isPresence(feature)) choices.presence.push(choice);
      if (isOpening(feature)) choices.window.push(choice);
      if (isDay(feature)) choices.day.push(choice);
      if (sun) choices.sun.push({ ...choice, net: sun === 'net' });
      if (isPrice(feature)) choices.price.push(choice);
    }
  }
  for (const choice of choices.heater) {
    const gauge = gauges[choice.value];
    choice.auto = features[choice.value].power; // ce que la liaison automatique donne
    if (!gauge) continue;
    // Une mesure choisie mais absente de Gladys : mieux vaut aucune mesure que celle d'un autre appareil.
    features[choice.value].power = gauge === 'none' || !features[gauge] ? null : gauge;
    choice.power = Boolean(features[choice.value].power);
  }
  for (const list of Object.values(choices))
    list.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  return { features, choices };
}

/**
 * Gladys note l'heure de chaque valeur reçue, même identique. Ici on garde l'heure du vrai
 * changement pour les appareils choisis : `memory` est { [sélecteur]: { v, at } }.
 */
export function trackChanges(index, selectors, memory) {
  const used = new Set(selectors.filter(Boolean));
  for (const key of Object.keys(memory)) if (!used.has(key)) delete memory[key];
  for (const key of used) {
    const feature = index.features[key];
    if (!feature) continue;
    if (memory[key]?.v !== feature.value) memory[key] = { v: feature.value, at: feature.at };
    feature.since = memory[key].at;
  }
}

const finite = (value) =>
  value !== null && value !== undefined && Number.isFinite(Number(value)) ? Number(value) : null;

export function readTemperature(index, selector, now, maxHours) {
  const feature = index.features[selector];
  if (!feature) return { state: 'absent' };
  let value = finite(feature.value);
  if (value != null && feature.unit === 'fahrenheit') value = ((value - 32) * 5) / 9;
  if (value == null || value < -30 || value > 60)
    return { state: 'impossible', label: feature.label };
  const age = now - feature.at;
  if (age > maxHours * HOUR)
    return { state: 'muet', label: feature.label, days: Math.floor(age / (24 * HOUR)) };
  return { state: 'ok', value, label: feature.label };
}

/** État réel d'un contacteur et puissance mesurée (null si inconnue). */
export function readHeater(index, selector) {
  const feature = index.features[selector];
  if (!feature) return { known: false, on: null, power: null };
  const measured = feature.power ? index.features[feature.power] : null;
  const factor = measured?.unit === 'kilowatt' ? 1000 : 1;
  const power = measured ? finite(measured.value) : null;
  return {
    known: true,
    label: feature.label,
    measure: feature.power ?? selector,
    on: finite(feature.value) === null ? null : Number(feature.value) === 1,
    changedAt: index.features[feature.binary]?.since ?? feature.since ?? feature.at,
    setAt: feature.since ?? feature.at,
    power: power === null ? null : power * factor,
    powerAt: measured?.at ?? 0,
    ...(feature.drive ? readDrive(feature, index.features) : {}),
  };
}

/** Appareil seulement mesuré : jamais commandé. */
export function readPlug(index, selector) {
  const feature = index.features[selector];
  const value = feature ? finite(feature.value) : null;
  return {
    known: Boolean(feature),
    label: feature?.label,
    measure: selector,
    on: true,
    changedAt: 0,
    power: value === null ? null : Math.max(0, value * (feature.unit === 'kilowatt' ? 1000 : 1)),
    powerAt: feature?.at ?? 0,
  };
}

/** Puissance totale de la maison, ou null si le compteur est absent ou muet trop longtemps. */
export function readMeter(index, selector, now, delay = 5) {
  const feature = index.features[selector];
  const value = feature ? finite(feature.value) : null;
  if (value === null || now - feature.at > Math.max(10, 2 * delay) * MIN) return null;
  return value * (feature.unit === 'kilowatt' ? 1000 : 1);
}
