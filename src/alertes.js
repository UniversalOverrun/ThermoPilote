// Alertes envoyées aux scènes de Gladys : une fois par panne, pour ne pas inonder le téléphone.
import { HOUR, MIN } from './temps.js';

const WAIT = 5 * MIN; // un défaut plus court n'est pas envoyé
const AGAIN = 24 * HOUR; // rappel d'une alerte urgente toujours là
const CALM = HOUR; // un défaut revenu avant ce délai est encore le même
export const MOST = 5; // par passage

/** Ce qui peut faire sauter le compteur, chauffer sans fin ou laisser geler une pièce. */
const URGENT = [
  [/^ordre:|^temperature:|^puissance$/, /./],
  [/^chauffage:/, /collé|introuvable/],
];
export const isUrgent = ({ key, text }) => URGENT.some(([k, t]) => k.test(key) && t.test(text));

/**
 * Défauts à annoncer maintenant. `memory` est mis à jour sur place : { [clé]: { since, seen, sent } }.
 * L'appelant note `sent` quand l'envoi a réussi.
 */
export function newAlerts(memory, faults, now) {
  const due = [];
  for (const fault of faults) {
    // Un même chauffage peut avoir deux pannes différentes ; ailleurs, la clé suffit.
    const kind = fault.key.startsWith('chauffage:')
      ? `|${fault.text.replace(/\d+/g, '#').slice(0, 80)}`
      : '';
    const key = fault.key + kind;
    const known = memory[key];
    if (known && now - known.seen > CALM) delete memory[key];
    const alert = (memory[key] ??= { since: now, seen: now, sent: 0 });
    alert.seen = now;
    const urgent = isUrgent(fault);
    const wanted = alert.sent ? urgent && now - alert.sent >= AGAIN : now - alert.since >= WAIT;
    if (wanted) due.push({ key, urgent, text: fault.text, again: alert.sent > 0 });
  }
  for (const [key, alert] of Object.entries(memory))
    if (now - alert.seen > CALM) delete memory[key];
  return due.sort((a, b) => b.urgent - a.urgent).slice(0, MOST);
}

/** Données du déclencheur « Alerte Thermopilote ». */
export const alertData = ({ urgent, text, again }) => ({
  message: `Thermopilote : ${text}${again ? ' (toujours là)' : ''}`.slice(0, 500),
  level: urgent ? 'urgent' : 'info',
});
