// Gladys ne donne une image que si une carte encore en mémoire l'annonce. Quand elle oublie une carte (bouton, demande
// d'actualisation) juste après l'avoir lue, l'image demandée par l'écran est refusée, et l'écran ne la redemande pas tant
// que sa clé est la même : le cadre restait vide. Ici on suit ces lectures, pour attendre ou pour changer la clé.
const ROAD = 2500; // le temps que l'écran demande l'image, même de loin

export function createReadings(now = Date.now) {
  const cards = new Map(); // carte → { busy, end, turn }
  const of = (key) => {
    if (!cards.has(key)) cards.set(key, { busy: 0, end: -Infinity, turn: 0 });
    return cards.get(key);
  };
  const recent = (key) => of(key).busy > 0 || now() - of(key).end < ROAD;
  return {
    /** Une lecture commence ; rend la fonction qui la finit. */
    start(key) {
      const card = of(key);
      card.busy += 1;
      return () => {
        card.busy -= 1;
        card.end = now();
      };
    },
    /** Une carte vient d'être lue : son image est peut-être encore en route. */
    recent,
    /** Gladys va oublier cette carte : si son image est en route, la prochaine aura une autre clé. */
    forgotten(key) {
      if (recent(key)) of(key).turn += 1;
    },
    turn: (key) => of(key).turn,
  };
}
