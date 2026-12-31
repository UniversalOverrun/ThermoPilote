// L'appareil « Thermopilote » dans Gladys : deux mesures en lecture seule et le badge de connexion.
// Gladys n'affiche ce badge que sur les appareils créés par l'intégration elle-même.
import { MIN } from './temps.js';

const ID = 'thermopilote';
const STALE = 5 * MIN;
const HEARTBEAT = 30 * MIN;
const cut = (text) => (text.length > 200 ? `${text.slice(0, 199)}…` : text);

/** Notre propre appareil ne doit pas être proposé comme compteur de la maison. */
export const isOwn = (device) => /^ext:.+:thermopilote$/.test(device.external_id ?? '');

export function describeDevice(gladys) {
  const power = (key, name) => ({
    name,
    external_id: gladys.externalId(`${ID}:${key}`),
    category: 'energy-sensor',
    type: 'power',
    unit: 'watt',
    read_only: true,
    has_feedback: false,
    keep_history: true,
    min: 0,
    max: 36000,
  });
  return {
    name: 'Thermopilote',
    external_id: gladys.externalId(ID),
    model: 'Chauffage et chauffe-eau',
    features: [power('prevue', 'Puissance prévue'), power('restante', 'Puissance restante')],
  };
}

/** Par où passent les lectures, et si quelque chose empêche de bien décider. */
export function connection(snapshot) {
  const { linked, error, live, now } = snapshot;
  const down = (en, fr) => ({
    transport: 'unreachable',
    degraded: true,
    message: { en, fr: cut(fr) },
  });
  if (!linked) return down('Not linked to Gladys yet', 'Pas encore relié à Gladys');
  if (!live || now - live.at > STALE) {
    return down('Gladys cannot be read', error ?? 'Première lecture en cours');
  }
  if (!live.faults.length) return { transport: 'local' };
  return {
    transport: 'local',
    degraded: true,
    message: {
      en: `${live.faults.length} thing(s) to check. Open the Thermopilote log.`,
      fr: cut(`À vérifier : ${live.faults.map((f) => f.text).join('. ')}`),
    },
  };
}

export function createDevice(gladys) {
  let last = '';
  return {
    /** À chaque connexion, et quand l’utilisateur crée l'appareil : tout renvoyer. */
    async announce() {
      last = '';
      await gladys.publishDiscoveredDevices([describeDevice(gladys)]);
    },
    forget() {
      last = '';
    },
    async publish(snapshot) {
      const external_id = gladys.externalId(ID);
      if (!gladys.connected || !gladys.devices.some((d) => d.external_id === external_id)) return;
      const badge = connection(snapshot);
      const key = JSON.stringify(badge);
      if (key !== last) {
        await gladys.publishTransports([{ external_id, ...badge }]);
        last = key;
      }
      // Pas de vieille valeur quand Gladys ne se lit plus.
      if (badge.transport !== 'local') return;
      const { total, left } = snapshot.live.decision.power;
      await gladys.publishChangedStates(
        [
          ['prevue', total],
          ['restante', left],
        ].map(([name, watts]) => ({
          device_feature_external_id: gladys.externalId(`${ID}:${name}`),
          state: Math.max(0, Math.round(watts)),
        })),
        { heartbeat: HEARTBEAT },
      );
    },
  };
}
