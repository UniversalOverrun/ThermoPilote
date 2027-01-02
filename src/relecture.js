// Gladys ne donne une image que si une carte encore en mémoire l'annonce. Quand elle oublie une carte (bouton, demande
// d'actualisation) juste après l'avoir lue, l'image demandée par l'écran est refusée, et l'écran ne la redemande pas tant
// que sa clé est la même : le cadre restait vide. Ici on suit ces lectures, pour attendre ou pour changer la clé.
const ROAD = 2500; // le temps que l'écran demande l'image, même de loin
const BLUR = 100; // le temps que Gladys oublie vraiment ses cartes après notre réponse

export function createReadings(now = Date.now) {
  const cards = new Map(); // carte → { busy, from, end, turn, lost, redone }
  const of = (key) => {
    if (!cards.has(key))
      cards.set(key, {
        busy: 0,
        from: -Infinity,
        end: -Infinity,
        turn: 0,
        lost: -Infinity,
        redone: true,
      });
    return cards.get(key);
  };
  const recent = (key) => of(key).busy > 0 || now() - of(key).end < ROAD;
  return {
    /** Une lecture commence ; rend la fonction qui la finit. */
    start(key) {
      const card = of(key);
      // Lue juste avant que Gladys n'oublie, puis relue aussitôt : la première lecture était peut-être perdue.
      const soon = card.from >= card.lost && card.from - card.lost < BLUR;
      if (soon && now() - card.end < ROAD && !card.redone) {
        card.turn += 1;
        card.redone = true;
      }
      card.from = now();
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
      const card = of(key);
      if (recent(key)) card.turn += 1;
      card.lost = now();
      card.redone = false;
    },
    turn: (key) => of(key).turn,
  };
}
