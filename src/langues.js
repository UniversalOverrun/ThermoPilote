// Les langues. Le français reste la langue du code : modes, journal et comparaisons ne changent jamais. Un texte n'est
// traduit qu'au moment de le montrer, d'après son modèle français : « Repos encore {0} min » → « {0} min of rest left ».
// Ce fichier sert aussi tel quel dans la page web : pas d'import ici.

export const LANGUAGES = { fr: 'Français', en: 'English', de: 'Deutsch', es: 'Español' };
const LOCALES = { en: 'en-GB', de: 'de-DE', es: 'es-ES' };
const AT = { en: 'at', de: 'um', es: 'a las' };

/** Gladys peut connaître une langue que nous n'avons pas : l'anglais la remplace, comme dans Gladys. */
export const languageOf = (code) => {
  const short = String(code ?? '')
    .slice(0, 2)
    .toLowerCase();
  return Object.hasOwn(LANGUAGES, short) ? short : short ? 'en' : 'fr';
};

// Donnés par Thermopilote quand rien n'est choisi : ceux-là se traduisent.
const OURS = new Set(['Chauffe-eau', 'Rez-de-chaussée']);
/** Les noms que l'utilisateur a choisis : ils restent comme il les a écrits. */
export function namesOf(house, choices = {}, users = []) {
  const lists = [
    house.rooms,
    house.items,
    house.people,
    house.tanks,
    house.plugs,
    [house.wh],
    users,
  ];
  return [
    ...new Set(
      [
        ...lists.flatMap((list) => (list ?? []).map((x) => x?.name ?? x?.n)),
        ...(house.levels ?? []),
        ...Object.values(choices ?? {}).flatMap((list) =>
          Array.isArray(list) ? list.flatMap((c) => [c.label, c.name]) : [],
        ),
      ].filter((name) => typeof name === 'string' && name.length > 1 && !OURS.has(name)),
    ),
  ];
}

const UNITS =
  /^(?:k?W(?:h|c)?|kVA|[AVms]|cm|ms?²?|m³|°C?|h|min|ct|p|CHF|C|L|l|Thermopilote|Gladys|Tempo|EJP|EDF|VMC|HC|HP|Enedis|Ecowatt|Zigbee|MQTT|Tuya|Node-RED|GitHub|https?|JSON|PNG|OK)$/;
const MARK = /[\uE000-\uF8FF]/g; // un nom choisi par l'utilisateur, caché pendant la recherche
const plain = (text) => text.replace(/[’ʼ]/g, "'").replace(/[\u00a0\u202f]/g, ' ');
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** Jours, mois et heures : « sam. 2 janv. à 13h52 » → « Sat 2 Jan at 13:52 ». */
function datesIn(lang) {
  const names = (locale, options, list) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    return list.map((time) => format.formatToParts(time).find((p) => p.type !== 'literal').value);
  };
  const days = Array.from({ length: 7 }, (_, i) => Date.UTC(2027, 0, 4 + i));
  const months = Array.from({ length: 12 }, (_, i) => Date.UTC(2027, i, 15));
  const words = (list, options) => {
    const to = names(LOCALES[lang], options, list);
    return names('fr-FR', options, list).map((fr, i) => [fr, to[i]]);
  };
  const day = new Map([...words(days, { weekday: 'long' }), ...words(days, { weekday: 'short' })]);
  const month = new Map([
    ...words(months, { month: 'long' }),
    ...words(months, { month: 'short' }),
  ]);
  const any = (map) =>
    [...map.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escaped)
      .join('|');
  const edge = '(?<![\\p{L}\\d])';
  const date = new RegExp(
    `${edge}(?:(${any(day)}) )?(\\d{1,2}|1er) (${any(month)})(?: (\\d{4}))?(?![\\p{L}])`,
    'giu',
  );
  const dayAlone = new RegExp(
    `${edge}(${any(day)})(?: (\\d{1,2})(?![\\p{L}\\d]| ?[:h]))?(?![\\p{L}])`,
    'giu',
  );
  const monthAlone = new RegExp(`${edge}(${any(month)})(?: (\\d{4}))?(?![\\p{L}])`, 'giu');
  const like = (from, to) => (/^\p{Lu}/u.test(from) ? upper(to) : to);
  const of = (map, word) => like(word, map.get(word.toLowerCase()));
  const dot = lang === 'de' ? '.' : '';
  const de = lang === 'es' ? ' de ' : ' ';
  return (text) =>
    text
      .replace(date, (_, d, n, m, y) => {
        const number = n === '1er' ? '1' : n;
        const long = lang === 'es' && m.length > 5 ? ' de ' : ' ';
        return `${d ? `${of(day, d)}${lang === 'en' ? '' : ','} ` : ''}${number}${dot}${long}${of(month, m)}${y ? `${long === ' ' ? ' ' : de}${y}` : ''}`;
      })
      .replace(
        dayAlone,
        (_, d, n) => of(day, d) + (n ? `${lang === 'en' ? ' ' : ', '}${n}${dot}` : ''),
      )
      .replace(monthAlone, (_, m, y) => of(month, m) + (y ? `${de}${y}` : ''));
}

/**
 * Un traducteur vers `lang`. `dict` : { [modèle français]: traduction }. Rend `say(texte, noms)` : les noms choisis par
 * l'utilisateur (pièces, appareils, personnes) ne sont jamais traduits. `missing(texte)` reçoit ce qui reste en français.
 */
export function createTranslator(lang, dict, missing = null) {
  if (lang === 'fr') return (text) => text;
  const exact = new Map();
  const models = [];
  for (const [key, value] of Object.entries(dict)) {
    const from = plain(key).trim();
    if (!/\{\d\}/.test(from)) {
      exact.set(from, value);
      continue;
    }
    const pieces = from.split(/\{(\d)\}/);
    const texts = pieces.filter((_, i) => i % 2 === 0);
    const order = pieces.filter((_, i) => i % 2);
    models.push({
      value,
      order,
      size: texts.join('').length,
      hint: texts.reduce((a, b) => (b.length > a.length ? b : a)).trim(),
      // Une valeur peut être vide : l'espace qui la touche s'en va avec elle.
      test: new RegExp(
        `^${texts.map((t) => escaped(t).replace(/^ | $/g, ' ?')).join('([^]*?)')}$`,
        'u',
      ),
    });
  }
  models.sort((a, b) => b.size - a.size);
  const dates = datesIn(lang);
  const figures = (text) => {
    const hours = dates(text)
      .replace(/ à (?=\d{1,2}h\d{2}(?!\d))/g, ` ${AT[lang]} `)
      .replace(/(?<!\d)(\d{1,2})h(\d{2})(?!\d)/g, '$1:$2')
      .replace(/ : /g, ': ')
      .replace(/ ([!?;])/g, '$1');
    return lang === 'en' ? hours.replace(/(\d),(\d)/g, '$1.$2').replace(/(\d) %/g, '$1%') : hours;
  };
  /** Ne reste-t-il que des nombres, des unités et des noms ? */
  const settled = (text) =>
    dates(text)
      .replace(MARK, ' ')
      .split(/[^\p{L}²³°-]+/u)
      .every((word) => !/\p{L}/u.test(word) || UNITS.test(word)) ||
    (dates(text) !== text &&
      !/\p{L}{3}/u.test(text.replace(/\p{L}{3,}\.?/gu, (w) => (dates(w) === w ? w : ''))));

  const known = new Map();
  const find = (text, depth) => {
    const hit = known.get(text);
    if (hit) return hit;
    const found = search(text, depth);
    if (depth < 3) {
      if (known.size > 20000) known.clear();
      known.set(text, found);
    }
    return found;
  };
  const word = (text) => {
    if (exact.has(text)) return exact.get(text);
    const other = lower(text) === text ? upper(text) : lower(text);
    if (!exact.has(other)) return null;
    return lower(text) === text ? lower(exact.get(other)) : upper(exact.get(other));
  };
  const fill = (text, depth) => {
    let best = null;
    for (const model of models) {
      if (!text.includes(model.hint)) continue;
      const match = model.test.exec(text);
      if (!match) continue;
      const parts = {};
      let bad = 0;
      model.order.forEach((n, i) => {
        const inside = match[i + 1];
        const part = find(inside.trim(), depth + 1);
        if (!part.ok) bad += inside.length;
        parts[n] =
          /^\s*/.exec(inside)[0] + part.text + (inside.trim() ? /\s*$/.exec(inside)[0] : '');
      });
      if (best && best.bad <= bad) continue;
      best = {
        bad,
        text: model.value
          .replace(/\{(\d)\}/g, (_, n) => parts[n] ?? '')
          .replace(/ {2,}/g, ' ')
          .trim(),
      };
      if (!bad) break;
    }
    return best;
  };
  const split = (text, by, depth) => {
    const parts = text.split(by);
    if (parts.length < 2) return null;
    const done = parts.map((p, i) => (i % 2 ? { text: p, ok: true } : find(p.trim(), depth + 1)));
    return {
      ok: done.every((d) => d.ok),
      text: done.map((d, i) => (i % 2 && d.text === ' : ' ? ': ' : d.text)).join(''),
      some: done.some((d, i) => i % 2 === 0 && d.ok && /\p{L}/u.test(d.text)),
    };
  };
  function search(text, depth) {
    if (!/\p{L}/u.test(text)) return { text: figures(text), ok: true };
    const whole = word(text);
    if (whole !== null) return { text: whole, ok: true };
    if (settled(text)) return { text: figures(text), ok: true };
    if (depth > 6) return { text: figures(text), ok: false };
    const filled = fill(text, depth);
    if (filled && !filled.bad) return { text: filled.text, ok: true };
    // Plusieurs phrases, puis plusieurs morceaux, chacun de son côté.
    let rest = null;
    for (const by of [
      /(\s*\n\s*)/,
      /(\. | · | — |\? |! )/,
      /( : )/,
      /(, )/,
      /( \(|\)$|\) )/,
      /( et | à )/,
    ]) {
      const cut = split(text, by, depth);
      if (!cut) continue;
      if (/et \| à/.test(by.source)) {
        if (!cut.ok) continue;
        const and = { en: [' and ', ' to '], de: [' und ', ' bis '], es: [' y ', ' a '] }[lang];
        cut.text =
          split(
            text.replace(/ et /g, and[0]).replace(/ à /g, and[1]),
            /( and | to | und | bis | y | a )/,
            depth,
          )?.text ?? cut.text;
      }
      if (cut.ok) return { text: cut.text, ok: true };
      if (cut.some) rest ??= cut;
    }
    const end = /^(.*[^\s.,:;!?…])(\s?[.,:;!?…]+)$/su.exec(text);
    if (end) {
      const body = find(end[1], depth + 1);
      if (body.ok) return { text: body.text + end[2].trim(), ok: true };
    }
    const front = /^([^\p{L}\d\uE000-\uF8FF]+)(.+)$/su.exec(text);
    if (front) {
      const body = find(front[2], depth + 1);
      if (body.ok) return { text: front[1] + body.text, ok: true };
    }
    const best = filled ?? rest;
    return { text: best ? best.text : figures(text), ok: false };
  }

  const said = new Set(); // déjà traduit : ne pas recommencer
  return (text, names = []) => {
    if (typeof text !== 'string' || !/\p{L}|\d[,h]\d/u.test(text) || said.has(text)) return text;
    const [, head, body, tail] = /^(\s*)([^]*?)(\s*)$/.exec(text);
    const own = names.filter((name) => name && plain(body).includes(plain(name)));
    if (own.some((name) => name === body)) return text;
    let result;
    if (own.length) {
      own.sort((a, b) => b.length - a.length);
      const hidden = own.reduce(
        (all, name, i) =>
          all.replace(
            new RegExp(`(?<![\\p{L}\\d])${escaped(plain(name))}(?![\\p{L}\\d])`, 'gu'),
            String.fromCharCode(0xe000 + i),
          ),
        plain(body),
      );
      result = find(hidden, 0);
      // Un nom comme « Chauffage » se retrouve aussi dans nos phrases.
      if (!result.ok) {
        const bare = find(plain(body), 0);
        if (bare.ok) result = bare;
      }
      result = {
        ...result,
        text: result.text.replace(MARK, (c) => own[c.charCodeAt(0) - 0xe000] ?? c),
      };
    } else result = find(plain(body), 0);
    if (!result.ok) missing?.(body, result.text);
    const out = head + result.text + tail;
    if (said.size > 20000) said.clear();
    if (out !== text) said.add(out);
    return out;
  };
}
