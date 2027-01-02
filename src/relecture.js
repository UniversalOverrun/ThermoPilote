// Gladys ne donne une image que si une carte encore en mémoire l'annonce. Quand elle oublie une carte (bouton, demande
// d'actualisation) juste après l'avoir lue, l'image demandée par l'écran est refusée, et l'écran ne la redemande pas tant
// que sa clé est la même : le cadre restait vide. Mais une clé qui change vide aussi le cadre, le temps de la nouvelle
// image. Ici on suit donc chaque carte : seule l'image qui a pu se perdre change de clé, les autres restent à l'écran.
// Gladys refuse aussi plus de 30 lectures par minute, et l'écran attend alors une minute : on garde de la place aux boutons.
const ROAD = 2500; // le temps que l'écran demande l'image, même de loin
const BLUR = 100; // le temps que Gladys oublie vraiment ses cartes après notre réponse
const SOON = 1000; // le temps que l'écran relise ce que Gladys vient d'oublier
const TRIES = 3; // images redonnées de suite, sans jamais être demandées
const LIMIT = 28; // lectures par minute : Gladys en refuse plus de 30
const AGAIN = 4000; // une carte oubliée est relue dans ce délai si elle est à l'écran

/** `onLost(modèle)` : une image annoncée n'a jamais été demandée, la carte est à redonner. */
export function createReadings(now = Date.now, most = 20, onLost = () => {}) {
  const cards = new Map(); // carte et réglages → dernière lecture
  const forgets = new Map(); // modèle → heure du dernier oubli
  const asked = new Map(); // image → heure de la dernière demande
  const lost = new Set(); // images à redonner sous une autre clé
  const pressed = new Map(); // modèle → boutons en cours
  let touched = null; // modèle du dernier bouton
  let pulls = []; // heures des lectures de la dernière minute
  const of = (model) => [...cards.values()].filter((c) => c.model === model);
  const trim = (map, size) => {
    while (map.size > size) map.delete(map.keys().next().value);
  };
  const arrived = (c) => !c.image || asked.get(c.image) >= c.from;
  /** L'image annoncée par cette lecture est peut-être encore en route. */
  const onRoad = (c, road = ROAD) => c.busy > 0 || (!c.sure && !arrived(c) && now() - c.end < road);
  const lose = (c) => {
    // Jusqu'à ce que `watch` ait parlé : entre les deux, une image refusée passerait pour arrivée, et resterait vide.
    if (c.image && onRoad(c, ROAD + 5 * BLUR)) lost.add(c.image);
    trim(lost, 100);
  };
  /**
   * L'écran demande une nouvelle image aussitôt. Sinon Gladys l'a refusée, quelle qu'en soit la raison, et le cadre
   * resterait vide jusqu'au prochain changement.
   */
  const watch = (card, image, tries = TRIES) => {
    setTimeout(() => {
      if (card.image !== image || card.busy || card.sure || asked.has(image)) return;
      if (!tries || (card.missed ?? 0) >= TRIES) return;
      card.missed = (card.missed ?? 0) + 1;
      lost.add(image);
      onLost(card.model);
      watch(card, image, tries - 1); // la demande d'actualisation peut se perdre aussi
    }, ROAD + BLUR).unref?.();
  };
  return {
    /** Une lecture commence ; rend la fonction qui la finit, avec l'image annoncée et la durée de validité. */
    start(model, request) {
      const id = `${model}|${JSON.stringify(request ?? {})}`;
      const t = now();
      const card = cards.get(id) ?? { model, request, busy: 0, end: -Infinity, until: -Infinity };
      // Lue juste avant que Gladys n'oublie, puis relue aussitôt : la première lecture était peut-être perdue.
      if (card.early && !card.busy && t - card.end < ROAD && !arrived(card)) lost.add(card.image);
      const forgot = forgets.get(model) ?? -Infinity;
      const early = t - forgot < BLUR && !card.early;
      // Relue parce que Gladys vient de l'oublier : l'écran a déjà l'image d'avant. Cela ne vaut qu'une fois : la
      // lecture suivante peut venir d'une page qui s'ouvre.
      const again = card.again >= t;
      Object.assign(card, { early, from: t, busy: card.busy + 1, cut: false });
      card.again = 0;
      cards.delete(id);
      cards.set(id, card);
      trim(cards, 60);
      pulls.push(t);
      return ({ image = null, ttl = 60, mark = null } = {}) => {
        card.busy -= 1;
        card.sure = again && image === card.image && !lost.has(image);
        Object.assign(card, { image, mark, end: now(), until: now() + ttl * 1000 });
        // Oubliée pendant cette lecture : si l'image est nouvelle, elle sera refusée.
        if (card.cut && !card.sure && image) lost.add(image);
        if (image && !card.sure && !asked.has(image)) watch(card, image);
      };
    },
    /** Un bouton de ce modèle commence (1) ou finit (-1). */
    press(model, step) {
      touched = model;
      pressed.set(model, (pressed.get(model) ?? 0) + step);
    },
    /** Une autre carte vient d'être touchée, et n'a pas encore fini de répondre : elle passe d'abord. */
    rush: (model) =>
      touched !== null &&
      touched !== model &&
      (pressed.get(touched) > 0 ||
        now() - (forgets.get(touched) ?? -Infinity) < SOON ||
        of(touched).some((c) => c.busy > 0)),
    /**
     * Image à annoncer. Un bouton vient de finir, ou finira bientôt : Gladys oublie cette lecture, et refuserait une
     * nouvelle image. La carte garde donc celle qui est à l'écran ; la nouvelle vient à la lecture suivante.
     */
    safe(model, request, image) {
      const card = cards.get(`${model}|${JSON.stringify(request ?? {})}`);
      const old = card?.image;
      if (!image || !old || old === image || lost.has(old) || !asked.has(old)) return image;
      return card.cut || pressed.get(model) > 0 ? old : image;
    },
    /** Cette carte change pour une image déjà donnée : Gladys ne nous la redemandera pas, on ne saurait pas si elle arrive. */
    again(model, request, image) {
      const id = `${model}|${JSON.stringify(request ?? {})}`;
      const card = cards.get(id);
      if (!image || !card?.image || card.image === image || !asked.has(image)) return false;
      lost.add(image);
      return true;
    },
    /** Gladys demande cette image : elle arrive donc à l'écran. */
    served(image) {
      asked.delete(image);
      asked.set(image, now());
      for (const card of cards.values()) if (card.image === image) card.missed = 0;
      lost.delete(image); // demandée juste avant l'oubli : elle arrive quand même
      trim(asked, 200);
    },
    /** Gladys vient d'oublier ces cartes, ou une image est peut-être encore en route : ce n'est pas le moment. */
    recent: (model) =>
      now() - (forgets.get(model) ?? -Infinity) < SOON || of(model).some((c) => onRoad(c)),
    /** Heure du dernier oubli : a-t-il changé pendant un calcul ? */
    lastForgotten: (model) => forgets.get(model),
    /** Gladys va oublier les cartes de ce modèle. */
    forgotten(model) {
      for (const card of of(model)) {
        if (card.busy) card.cut = true;
        else lose(card);
        card.again = now() + AGAIN;
        card.early = false;
      }
      forgets.set(model, now());
    },
    /** Cette image a pu se perdre. Une fois dite, elle est oubliée, sauf si on ne fait que `look`. */
    missing: (image, look = false) => (look ? lost.has(image) : lost.delete(image)),
    /** Cartes de ce modèle que Gladys a encore en mémoire ; `null` si aucune n'a jamais été lue. */
    alive: (model) => {
      const all = of(model);
      return all.length ? all.filter((c) => c.until > now()) : null;
    },
    /** Assez de place, dans la minute (`most`), pour relire `count` cartes de plus ? `lost` : une image manque à l'écran. */
    room(count, lost = false) {
      pulls = pulls.filter((t) => now() - t < 60e3);
      if (lost) return pulls.length + count <= LIMIT || pulls.length < most / 4;
      return pulls.length + Math.min(count, most) <= most || pulls.length < most / 4;
    },
  };
}
