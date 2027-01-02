// Demandes d'actualisation des cartes. Gladys oublie aussitôt les cartes du modèle demandé : si l'une vient d'être lue et
// que son image n'est pas encore demandée par l'écran, cette image est refusée et le cadre reste vide jusqu'à la demande
// suivante, dix secondes plus tard. Une demande attend donc toujours que les images en route soient arrivées.
const CALM = 500;
const FULL = 3000;
const PATIENT = 20; // essais : dix secondes au plus pour une image en route
const SPARE = 30; // essais : la place finit par se libérer, une minute et demie au plus

/**
 * `readings` : suivi des lectures (relecture.js). `differs(cartes)` : l'une montrerait-elle autre chose ? `send(modèle)`
 * demande l'actualisation ; `pause` : temps que Gladys impose entre deux demandes.
 */
export function createNudges({
  readings,
  differs,
  send,
  ready = () => true,
  pause,
  now = Date.now,
}) {
  const nudges = new Map(); // modèle → { at, timer, busy, more, calm, full }
  const nudge = (key, { lost = false } = {}) => {
    const own = nudges.get(key) ?? { at: -Infinity, calm: 0, full: 0 };
    nudges.set(key, own);
    own.lost ||= lost;
    if (own.busy) own.more = true;
    if (own.timer || own.busy) return;
    const cards = readings.alive(key);
    // Deux comptes à part : avoir attendu une place ne permet pas de couper une image en route.
    const calm = own.calm < PATIENT && (readings.recent(key) || readings.rush(key)) ? CALM : 0;
    // Peu de lectures restent : on les garde pour les boutons, et pour une image perdue.
    const room = readings.room(cards?.length ?? 1, own.lost);
    const full = !room && own.full < SPARE ? FULL : 0;
    const wait = Math.max(calm, full, own.at + pause - now());
    if (wait > 0) {
      if (calm) own.calm += 1;
      if (full) own.full += 1;
      own.timer = setTimeout(() => {
        own.timer = null;
        nudge(key);
      }, wait);
      return;
    }
    if (!ready()) return;
    own.busy = true;
    const since = readings.lastForgotten(key);
    (cards ? differs(cards) : Promise.resolve(true))
      .then((yes) => {
        if (!yes || !ready()) {
          Object.assign(own, { calm: 0, full: 0, lost: false });
          return;
        }
        // Pendant ce calcul, un bouton a déjà fait relire ces cartes, ou l'une vient d'être lue : on regarde de nouveau.
        const reading = own.calm < PATIENT && readings.recent(key);
        if (readings.lastForgotten(key) !== since || reading) {
          if (reading) own.calm += 1;
          own.more = true;
          return;
        }
        Object.assign(own, { at: now(), calm: 0, full: 0, lost: false });
        readings.forgotten(key);
        send(key);
      })
      .finally(() => {
        own.busy = false;
        if (!own.more) return;
        own.more = false;
        nudge(key);
      });
  };
  nudge.stop = () => {
    for (const { timer } of nudges.values()) clearTimeout(timer);
  };
  return nudge;
}
