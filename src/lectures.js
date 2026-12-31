// Transforme la liste d'appareils de Gladys en lectures utiles. Lecture seule.
import { isOwn } from './appareil.js';
import { HOUR, MIN } from './temps.js';

const isPower = (f) =>
  f.type === 'power' && ['switch', 'energy-sensor', 'teleinformation'].includes(f.category);
const isSwitch = (f) => f.type === 'binary' && f.category === 'switch' && !f.read_only;
const isTemperature = (f) => f.category === 'temperature-sensor' && f.type === 'decimal';
const isPresence = (f) =>
  (f.category === 'presence-sensor' || f.type === 'binary' || f.type === 'push') && !isSwitch(f);

/** Valeur actuelle en clair, pour reconnaître le bon appareil dans une liste. */
function describe(feature, entry, now) {
  const value = finite(entry.value);
  if (value === null) return 'aucune valeur';
  if (isTemperature(feature)) {
    const days = Math.floor((now - entry.at) / (24 * HOUR));
    const unit = entry.unit === 'fahrenheit' ? '°F' : '°C';
    const text = `${String(Math.round(value * 10) / 10).replace('.', ',')} ${unit}`;
    return entry.at && days >= 1 ? `${text}, sans nouvelle valeur depuis ${days} j` : text;
  }
  if (isPower(feature)) return `${Math.round(value * (entry.unit === 'kilowatt' ? 1000 : 1))} W`;
  if (isSwitch(feature)) return value === 1 ? 'allumé' : 'éteint';
  return value === 1 ? 'actif' : 'inactif';
}

/** Index des fonctionnalités par sélecteur, et listes proposées dans l'interface. */
export function indexDevices(devices, now = Date.now()) {
  const features = {};
  const choices = { sensor: [], heater: [], meter: [], presence: [] };
  for (const device of devices ?? []) {
    if (isOwn(device)) continue;
    const power = device.features?.find(isPower);
    for (const feature of device.features ?? []) {
      const several = device.features.filter(
        (f) => f.category === feature.category && f.type === feature.type,
      );
      const label = several.length > 1 ? `${device.name} (${feature.name})` : device.name;
      const entry = {
        value: feature.last_value,
        at: feature.last_value_changed ? new Date(feature.last_value_changed).getTime() : 0,
        unit: feature.unit,
        label,
        // Le contacteur est relié à la mesure de puissance du même appareil, si elle est unique.
        power:
          isSwitch(feature) && power && device.features.filter(isPower).length === 1
            ? power.selector
            : null,
      };
      features[feature.selector] = entry;
      const choice = {
        value: feature.selector,
        label,
        room: device.room?.name ?? '',
        power: Boolean(entry.power),
        now: describe(feature, entry, now),
      };
      if (isTemperature(feature)) choices.sensor.push(choice);
      if (isSwitch(feature)) choices.heater.push(choice);
      if (isPower(feature)) choices.meter.push(choice);
      if (isPresence(feature)) choices.presence.push(choice);
    }
  }
  for (const list of Object.values(choices))
    list.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  return { features, choices };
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
    changedAt: feature.at,
    power: power === null ? null : power * factor,
    powerAt: measured?.at ?? 0,
  };
}

/** Puissance totale de la maison, ou null si le compteur est absent ou muet depuis 10 minutes. */
export function readMeter(index, selector, now) {
  const feature = index.features[selector];
  const value = feature ? finite(feature.value) : null;
  if (value === null || now - feature.at > 10 * MIN) return null;
  return value * (feature.unit === 'kilowatt' ? 1000 : 1);
}
