// Défauts visibles dans les lectures réelles.
import { BLIND } from './decision.js';
import { failed, ruleOf } from './rearmement.js';
import { MIN } from './temps.js';

const LONG_PAUSE = 30; // minutes
const NO_HEAT = 180; // minutes de chauffe sans effet

/**
 * Chauffage sans mesure de puissance : minutes de chauffe depuis que la pièce a gagné 0,3 °C pour la dernière fois.
 * `memory` : { [contacteur]: { t, min, at, off } }.
 */
export function watchUnheated(memory, { dev, on, t, closed, now }) {
  const before = memory[dev];
  const rest = on ? null : (before?.off ?? now);
  if (t === null || !closed || (rest !== null && now - rest > 60 * MIN)) {
    delete memory[dev];
    return;
  }
  // La pièce se refroidit à l'arrêt : c'est de là qu'elle doit remonter.
  const warmer = !before || t >= before.t + 0.3;
  const step = before && on && before.off === null ? Math.min(10, (now - before.at) / MIN) : 0;
  memory[dev] = {
    t: warmer ? t : Math.min(t, before.t),
    min: warmer ? 0 : before.min + step,
    at: now,
    off: rest,
  };
}

export function findFaults({
  house,
  temps,
  sensors,
  openings = [],
  readings,
  meter,
  config,
  learned,
  leaks = [],
  now,
}) {
  const faults = [];
  const add = (key, text) => faults.push({ key, text });
  for (const s of sensors) {
    if (s.state === 'muet')
      add(
        `capteur:${s.id}`,
        `${s.room} : capteur muet depuis ${s.days >= 1 ? `${s.days} jour${s.days > 1 ? 's' : ''}` : 'plusieurs heures'}`,
      );
    if (s.state === 'impossible')
      add(`capteur:${s.id}`, `${s.room} : le capteur donne une valeur impossible`);
    if (s.state === 'absent' && s.dev)
      add(`capteur:${s.id}`, `${s.room} : capteur introuvable dans Gladys`);
  }
  for (const o of openings) {
    if (!o.ok)
      add(
        `fenetre:${o.id}`,
        o.door
          ? `${o.room} : capteur de porte ${o.why}. Thermopilote fait comme sans capteur`
          : `${o.room} : capteur de fenêtre ${o.why}. La chute rapide de température prend le relais`,
      );
  }
  const seen = new Set();
  const cold = []; // vannes ouvertes sans effet : l'eau vient du même endroit pour toutes
  for (const h of house.heaters) {
    const r = readings[h.id];
    // Un contacteur partagé ne donne qu'un seul défaut.
    if (!h.dev || seen.has(h.dev)) continue;
    seen.add(h.dev);
    const forced = Boolean(house.stops?.[h.dev]);
    const rooms = house.heaters.filter((o) => o.dev === h.dev).map((o) => o.roomId);
    if (!forced && rooms.every((id) => temps[id]?.t == null))
      add(
        `temperature:${h.id}`,
        `${h.room} : aucune température, même estimée. ${config.summer ? 'Vérifie le capteur' : `Chauffe courte de ${BLIND.on} min par heure en attendant`}`,
      );
    if (!r?.known) {
      // Disjoncteur coupé pour la maintenance : normal qu'il ne réponde plus.
      if (forced) continue;
      add(`chauffage:${h.id}`, `${h.room} : contacteur introuvable dans Gladys`);
      continue;
    }
    if (config.summer && !config.control && r.on) {
      add(
        `chauffage:${h.id}`,
        `${h.room} : encore allumé dans Gladys alors que les chauffages doivent être coupés pour l’été`,
      );
      continue;
    }
    if (r.power === null) {
      // Sans mesure de puissance, seule la température dit que le radiateur ne chauffe pas.
      const cool = learned.unheated?.[h.dev];
      if (!forced && r.on && cool?.min >= NO_HEAT && temps[h.roomId]?.t < h.eco) {
        if (h.ty === 'eau') cold.push(h);
        else
          add(
            `chauffage:${h.id}`,
            `${h.room} : allumé ${Math.floor(cool.min / 60)} h sans que la pièce se réchauffe. Panne, radiateur éteint ou réglé plus bas à la main, ou fenêtre ouverte`,
          );
      }
      continue;
    }
    const settled = now - r.changedAt > 5 * MIN;
    const t = temps[h.roomId];
    // Un radiateur se règle aussi tout seul : une courte pause à 0 W est normale, et une longue
    // pause aussi : son propre réglage, inconnu ici, peut être Éco. On compare donc à Éco.
    const zero = learned.pauses?.[h.id]?.zero;
    const minutes = zero ? Math.floor((now - zero) / MIN) : 0;
    const chilly = t?.t != null && t.t < h.eco;
    const silent = !forced && r.on && r.power < 50 && minutes >= LONG_PAUSE;
    const state = learned.resets?.[h.dev];
    const rule = config.control ? ruleOf({ items: house.heaters }, h.dev) : null;
    if (silent && failed(state, rule))
      add(
        `chauffage:${h.id}`,
        `${h.room} : toujours aucune puissance après ${state.tries} coupure${state.tries > 1 ? 's' : ''} du courant. Panne, ou radiateur éteint ou réglé plus bas à la main. Nouvel essai demain`,
      );
    // Sinon Thermopilote coupe et remet le courant tout seul : pas encore d'alerte.
    else if (silent && chilly && !rule)
      add(
        `chauffage:${h.id}`,
        `${h.room} : allumé, mais aucune puissance depuis plus de ${LONG_PAUSE} min alors que la pièce est froide. Panne, ou radiateur éteint ou réglé plus bas à la main`,
      );
    if (r.on === false && settled && r.powerAt - r.changedAt > 5 * MIN && r.power > 50) {
      add(
        `chauffage:${h.id}`,
        `${h.room} : éteint mais il consomme ${Math.round(r.power)} W. Contacteur peut-être collé`,
      );
    }
    if (forced) continue;
    const usual = learned.power?.[h.id];
    // Une mesure basse isolée est une moyenne prise pendant un arrêt du thermostat.
    const since = learned.powerSeen?.[h.id]?.low;
    const lowFor = since ? r.powerAt - since : 0;
    if (r.on && usual && r.power >= 50 && r.power < usual * 0.6 && lowFor > 20 * MIN) {
      add(
        `chauffage:${h.id}`,
        `${h.room} : ${Math.round(r.power)} W au lieu de ${usual} W. Radiateur réglé plus bas ?`,
      );
    }
  }
  if (cold.length > 1)
    add(
      'eau-froide',
      `L’eau du chauffage semble froide : ${cold.length} vannes ouvertes sans que les pièces se réchauffent (${cold.map((h) => h.room).join(', ')}). Chaudière ou chauffage de l’immeuble à vérifier`,
    );
  else
    for (const h of cold)
      add(
        `chauffage:${h.id}`,
        `${h.room} : vanne ouverte depuis plus de 3 h sans que la pièce se réchauffe. Radiateur fermé à la main, à purger, ou eau froide`,
      );
  for (const l of leaks)
    add(`porte:${l.id}`, `${l.room} : porte ouverte vers ${l.to}, la chaleur s’en va`);
  if (house.meter && meter === null)
    add('compteur', 'Compteur général muet : marge de sécurité agrandie');
  if (meter !== null && meter > config.max_power) {
    add(
      'puissance',
      `La maison consomme ${Math.round(meter)} W, plus que la limite de ${config.max_power} W`,
    );
  }
  return faults;
}
