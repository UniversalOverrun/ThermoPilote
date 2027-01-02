// Cadran de thermostat : consigne, température mesurée, chauffage allumé ou éteint, et le mode en cours.
import { COOL, FLAKE, SIGNS, flame, signs } from './symboles.js';
import { lookOf } from './styles.js';

const [W, H] = [960, 540];
const [LOW, HIGH] = [5, 25]; // °C, les limites des réglages
const [CX, CY, R] = [300, 270, 214];
const SIDE = 548; // les symboles, entre le cadran et les modes
const [START, SWEEP] = [0.335, 0.83]; // ouvert à droite, du bas vers le haut

// Dessins au trait, dans un carré de 24.
const ICONS = {
  Arrêt: 'M12 3v9M7.5 6a8 8 0 1 0 9 0',
  'Hors-gel': FLAKE,
  Absence:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M17 8l5 5M22 8l-5 5',
  Éco: 'M20 4C10 3 5 9 5 18M20 4c1 9-4 14-13 13M4 21l1-3L15 9',
  Nuit: 'M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10z',
  Confort: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z',
};
const THERMOMETER = 'M14 14V5a2 2 0 0 0-4 0v9a4 4 0 1 0 4 0zM12 9v8';
const WEAK = '#e5484d';
const DROP = 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const r1 = (v) => Math.round(v * 10) / 10;
export const comma = (v) => String(r1(v)).replace('.', ',');

const at = (turn, radius = R) => {
  const a = (turn - 0.25) * 2 * Math.PI;
  return [r1(CX + radius * Math.cos(a)), r1(CY + radius * Math.sin(a))];
};
const turnFor = (low, high) => (t) =>
  START + (SWEEP * (Math.min(high, Math.max(low, t)) - low)) / (high - low);
const arc = (from, to, color, width) =>
  to - from < 0.001
    ? ''
    : `<path d="M${at(from).join(' ')}A${R} ${R} 0 ${to - from > 0.5 ? 1 : 0} 1 ${at(to).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;

/**
 * `state` : { on, label } d'après le contacteur. `mode` : celui de la pièce. `t`, `humidity` et
 * `target` valent null quand on ne les connaît pas ; `humidity` : { v, estimated } ;
 * `facts` : voir `roomFacts`, pour la flamme et les pastilles, comme sur la maison.
 * `health` : { battery, low, signal, lost } du capteur (`lost` : « muet 9 j » s'il ne répond plus).
 */
export function drawThermostat({
  name,
  t,
  estimated,
  humidity,
  health,
  target,
  mode,
  state,
  facts = {},
  look: lookName,
}) {
  const look = lookOf(lookName);
  const g = look.graph;
  const [strong, plain, soft] = look.ink;
  // En été avec une clim : du bleu, et les températures vont plus haut.
  const cool = Boolean(facts.cool);
  const turnOf = cool ? turnFor(12, 34) : turnFor(LOW, HIGH);
  const accent = cool ? COOL : state.on ? g.hp : g.hc;
  const stopped = mode === 'Arrêt' || target == null;
  const text = (x, y, value, size, color, { anchor = 'middle', weight = 400 } = {}) =>
    `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${color}">${esc(value)}</text>`;
  const icon = (path, x, y, size, color, width = 2, fill = 'none') =>
    `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1((size / 24) * 100) / 100})"><path d="${path}" fill="${fill}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></g>`;

  let dial = arc(START, START + SWEEP, g.track, 28);
  if (!stopped) dial += arc(START, turnOf(target), accent, 28);
  if (t != null) {
    const turn = turnOf(t);
    // Repère de la température mesurée, à l'intérieur de l'arc.
    dial += `<path d="M${at(turn, R - 26).join(' ')}L${at(turn, R - 48).join(' ')}" stroke="${strong}" stroke-width="7" stroke-linecap="round"/>`;
  }
  if (!stopped) {
    const [x, y] = at(turnOf(target));
    dial += `<circle cx="${x}" cy="${y}" r="23" fill="${g.panel}" stroke="${accent}" stroke-width="9"/>`;
  }

  const measured = t == null ? '?' : `${estimated ? '≈ ' : ''}${comma(t)} °C`;
  const half = measured.length * 10.5;
  let inside =
    icon(THERMOMETER, CX - half - 26, CY - 126, 38, soft) +
    text(CX + 14, CY - 94, measured, 38, plain);
  if (humidity) {
    const damp = `${humidity.estimated ? '≈ ' : ''}${Math.round(humidity.v)} %`;
    inside +=
      icon(DROP, CX - damp.length * 8.5 - 22, CY - 78, 30, g.hc) +
      text(CX + 14, CY - 53, damp, 30, soft);
  }
  inside += text(CX, CY + 50, stopped ? 'Arrêt' : `${comma(target)}°`, stopped ? 78 : 104, strong, {
    weight: 600,
  });
  inside += text(CX, CY + 114, state.label, 36, state.on ? accent : soft, { weight: 600 });

  // Pile et signal du capteur, dans le coin : en rouge seulement quand c'est faible.
  let corner = '';
  // Plus haut avec un texte plus long, pour ne pas toucher le cadran.
  let line = health?.lost ? 14 : 24;
  if (health?.lost) {
    for (let i = 0; i < 4; i += 1) {
      const height = 10 + i * 7;
      corner += `<rect x="${27 + i * 11}" y="${line + 32 - height}" width="7" height="${height}" rx="2" fill="${WEAK}" opacity="0.4"/>`;
    }
    corner += `<path d="M25 ${line}L71 ${line + 34}" stroke="${WEAK}" stroke-width="5" stroke-linecap="round"/>`;
    corner += text(84, line + 26, health.lost, 27, WEAK, { anchor: 'start', weight: 600 });
    line += 46;
  }
  if (health && (health.battery != null || health.low)) {
    const color = health.low ? WEAK : soft;
    const level = health.battery ?? 5;
    corner +=
      `<rect x="25" y="${line + 4}" width="42" height="24" rx="6" fill="none" stroke="${color}" stroke-width="3"/><path d="M72 ${line + 12}v8" stroke="${color}" stroke-width="5" stroke-linecap="round"/><rect x="30" y="${line + 9}" width="${r1(Math.max(3, level * 0.32))}" height="14" rx="2" fill="${color}"/>` +
      (health.battery == null
        ? ''
        : text(84, line + 27, `${health.battery} %`, health.lost ? 26 : 30, color, {
            anchor: 'start',
          }));
    line += 50;
  }
  if (health?.signal != null) {
    const color = health.signal <= 1 ? WEAK : soft;
    for (let i = 0; i < 5; i += 1) {
      const height = 8 + i * 6;
      corner += `<rect x="${25 + i * 10}" y="${line + 32 - height}" width="7" height="${height}" rx="2" fill="${color}" opacity="${i < health.signal ? 1 : 0.28}"/>`;
    }
  }

  // Dans l'ouverture du cadran, à droite : la flamme, puis une pastille par état.
  const count = Object.keys(SIGNS).filter((key) => facts[key]).length;
  const icons = (facts.heated ? 1 : 0) + count;
  const begin = CY - (icons - 1) * 26;
  const side =
    (facts.heated ? flame(facts.flame, SIDE - 29, begin - 30, 58) : '') +
    signs(facts, SIDE, begin + (facts.heated ? 56 : 0), 23, { down: true });

  const [left, top, step] = [600, 42, 78];
  const modes = ['Confort', 'Nuit', 'Éco', 'Absence', 'Hors-gel', 'Arrêt']
    .map((label, i) => {
      // Rien à protéger du gel en été : la place reste vide, le reste ne bouge pas.
      if (cool && label === 'Hors-gel') return '';
      const y = top + i * step;
      const active = label === mode;
      return `${active ? `<rect x="${left}" y="${y}" width="290" height="68" rx="34" fill="${accent}" opacity="0.22"/><rect x="${left}" y="${y}" width="290" height="68" rx="34" fill="none" stroke="${accent}" stroke-width="3"/>` : ''}${icon(cool && label === 'Confort' ? FLAKE : ICONS[label], left + 26, y + 15, 38, active ? strong : soft)}${text(left + 88, y + 47, label, 36, active ? strong : soft, { anchor: 'start', weight: active ? 700 : 400 })}`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'DejaVu Sans', sans-serif" role="img" aria-label="Thermostat : ${esc(name)}"><rect width="${W}" height="${H}" fill="${g.panel}"/>${dial}${inside}${side}${corner}${modes}</svg>`;
}
