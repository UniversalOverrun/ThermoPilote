// Les dessins de l'interface, pour la page web et pour la carte « Toute l'interface ».
import {
  GRAPHS,
  HOUSE_GRAPHS,
  drawGraph,
  drawHouseGraph,
  drawLive,
  drawMonth,
  drawTotal,
  houseRows,
  monthRows,
} from './graphes.js';
import { drawMini, drawProgramme, miniPages } from './dessin-programme.js';
import { parseRanges } from './temps.js';
import { drawHouse, frameOf } from './vue.js';
import { liveRows, stateSvg, tankSvg, thermostatSvg } from './widgets.js';

/** La maison, comme sur la carte Maison du tableau de bord. */
export const viewSvg = (state, { turns = 0, level = null, narrow = false, small, look } = {}) =>
  drawHouse(state, {
    ...(small
      ? { names: 'chiffres', width: 960, height: 540, text: 1.15 }
      : frameOf(state.house.rooms.length, narrow)),
    turns,
    level,
    look,
  });

/** Un graphique : '' tant qu'il n'y a pas de mesure, null s'il n'existe pas. */
export function graphSvg(state, id, kind, narrow = false) {
  const { use, house, config, cheap, now } = state;
  const sign = state.tariff.money;
  const { look } = config;
  if (id === 'programme') {
    if (!state.programme?.days[0].lines.length) return '';
    if (narrow === 'mini')
      return Array.from({ length: miniPages(state.programme) }, (_, page) =>
        drawMini(state.programme, { day: kind === 'demain' ? 1 : 0, page, look }),
      ).join('');
    return drawProgramme(state.programme, { day: kind === 'demain' ? 1 : 0, narrow, look });
  }
  if (id === 'all' && kind === 'direct') {
    const rows = state.live ? liveRows(state) : [];
    return rows.length ? drawLive({ rows, look }) : '';
  }
  if (id === 'all' && kind === 'total')
    return state.whole ? drawTotal({ use: state.whole, look, sign }) : '';
  if (id === 'all' && ['mois', 'dernier'].includes(kind)) {
    const report = monthRows(state, kind === 'mois' ? 0 : 1);
    return report ? drawMonth(report, { look, sign }) : '';
  }
  const ranges = parseRanges(cheap.hours);
  if (id === 'all' && Object.hasOwn(HOUSE_GRAPHS, kind)) {
    const all = houseRows(state);
    if (!(kind === 'courbe' ? all.temps : all.rows).length) return '';
    return drawHouseGraph(kind, { ...all, ranges, now, look, sign });
  }
  const name = [{ id: 'wh', ...house.wh }, ...house.tanks, ...house.rooms].find(
    (r) => r.id === id,
  )?.name;
  const room = house.rooms.find((r) => r.id === id);
  if (kind === 'thermostat') {
    if (!state.live) return '';
    if (room) return thermostatSvg(state, room);
    return name && use[id] ? tankSvg(state, { id, name }) : '';
  }
  if (name && kind === 'etat') return use[id] ? stateSvg(state, { id, name }) : '';
  if (!name || !Object.hasOwn(GRAPHS, kind)) return null;
  return (use[id] && drawGraph(kind, { use: use[id], name, ranges, now, look, sign })) || '';
}
