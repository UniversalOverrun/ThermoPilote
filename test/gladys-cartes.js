// Les cartes comme dans Gladys 5.3.8 : même mémoire sur le serveur, même chargement des images à l'écran.
// Une image n'est servie que si une carte en mémoire l'annonce ; l'écran vide le cadre dès que la clé change, et ne
// redemande pas une image refusée tant que sa clé est la même.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function createCards(gladys, { road = 5 } = {}) {
  const contents = new Map(); // carte en mémoire → { model, key, content }
  const images = new Map();
  const turns = {};
  const jobs = new Set();
  const send = gladys.requestWidgetRefresh;
  let page = [];
  let refused = 0;
  const denied = []; // images jamais annoncées : le cadre reste vide jusqu'à la suivante
  let changes = []; // { box, from, to, was, is } à chaque changement d'image d'une carte
  let asks = []; // actualisations demandées par Thermopilote
  const find = (content) => content.components.find((c) => c.type === 'image')?.key ?? null;

  const pull = async (box) => {
    const id = `${box.model}${JSON.stringify(box.settings)}`;
    if (contents.has(id)) return contents.get(id);
    const turn = turns[box.model];
    const { data } = await gladys.fake.widgetGet(box.model, { settings: box.settings });
    const content = data.content ?? data;
    const entry = { model: box.model, key: find(content), content };
    if (turn === turns[box.model]) contents.set(id, entry);
    return entry;
  };
  const load = (box) => {
    const own = (box.asked = (box.asked ?? 0) + 1);
    const job = (async () => {
      await wait(road);
      const { key, content } = await pull(box);
      if (own !== box.asked) return;
      box.content = content;
      if (key === box.key) return;
      const [from, was] = [box.key, box.image];
      Object.assign(box, { key, image: null });
      if (!key) return;
      await wait(road);
      if (box.key !== key) return;
      if (refused > 0) {
        refused -= 1;
        box.image = 'refusée';
        return;
      }
      if (![...contents.values()].some((c) => c.key === key)) {
        denied.push(key);
        box.image = 'refusée';
        return;
      }
      if (!images.has(key)) {
        const { data } = await gladys.fake.widgetGetImage(key);
        images.set(key, data.image ?? data);
      }
      if (box.key !== key) return;
      box.image = JSON.stringify(images.get(key));
      changes.push({ box, from, to: key, was, is: box.image });
    })();
    jobs.add(job);
    job.finally(() => jobs.delete(job));
    return job;
  };
  const forget = (model, told = true) => {
    turns[model] = (turns[model] ?? 0) + 1;
    for (const [id, c] of contents) if (c.model === model) contents.delete(id);
    if (told) for (const box of page) if (box.model === model) load(box);
  };
  gladys.requestWidgetRefresh = (model) => {
    asks.push(model);
    forget(model);
  };
  return {
    get page() {
      return page;
    },
    changes: () => changes.splice(0),
    asks: () => asks.splice(0),
    denied: () => denied.splice(0),
    /** Les `count` prochaines images sont refusées, sans raison connue de Thermopilote. */
    refuse: (count) => {
      refused = count;
    },
    async open(list) {
      page = list.map(([model, settings = {}]) => ({ model, settings }));
      await Promise.all(page.map(load));
    },
    async press(box, button, values, told = true) {
      const { success } = await gladys.fake.widgetAction(
        box.model,
        button.action.key,
        button.action.params ?? {},
        { settings: box.settings, ...(button.action.fields ? { values } : {}) },
      );
      forget(box.model, told);
      return success;
    },
    /** Attend que plus rien ne charge. */
    async calm() {
      while (jobs.size) await Promise.all(jobs);
    },
    close() {
      gladys.requestWidgetRefresh = send;
      page = [];
    },
  };
}
