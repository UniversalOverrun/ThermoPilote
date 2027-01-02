// Les dessins de l'interface, pour la page web et pour la carte « Toute l'interface ».
import {
  GRAPHS,
  HOUSE_GRAPHS,
  drawGraph,
  drawHouseGraph,
  drawLive,
  drawMonth,
  REPORTS,
  drawTotal,
  houseRows,
  monthRows,
} from './graphes.js';
import { drawBig, drawProgramme } from './dessin-programme.js';
import { parseRanges } from './temps.js';
import { drawHouse, frameOf } from './vue.js';
import { saySvg } from './traduction.js';
import { liveRows, stateSvg, tankSvg, thermostatSvg } from './widgets.js';

/** La maison, comme sur la carte Maison du tableau de bord. */
export const viewSvg = (
  state,
  { turns = 0, level = null, narrow = false, big = false, look } = {},
) =>
  saySvg(
    drawHouse(state, {
      ...(big
        ? { names: 'cotes', width: 960, height: 505, text: 1.3 }
        : frameOf(state.house.rooms.length, narrow)),
      turns,
      level,
      look,
    }),
  );

/** Un graphique : '' tant qu'il n'y a pas de mesure, null s'il n'existe pas. */
export const graphSvg = (...given) => saySvg(graph(...given));
function graph(state, id, kind, narrow = false) {
  const { use, house, config, cheap, now } = state;
  const sign = state.tariff.money;
  const { look } = config;
  if (id === 'programme') {
    if (!state.programme?.days[0].lines.length) return '';
    if (narrow === 'big') return drawBig(state.programme, { day: kind === 'demain' ? 1 : 0, look });
    return drawProgramme(state.programme, { day: kind === 'demain' ? 1 : 0, narrow, look });
  }
  if (id === 'all' && kind === 'direct') {
    const rows = state.live ? liveRows(state) : [];
    return rows.length ? drawLive({ rows, look }) : '';
  }
  if (id === 'all' && kind === 'total')
    return state.whole ? drawTotal({ use: state.whole, look, sign }) : '';
  if (id === 'all' && Object.hasOwn(REPORTS, kind ?? '')) {
    const report = monthRows(state, kind);
    return report ? drawMonth(report, { look, sign }) : '';
  }
  const ranges = parseRanges(cheap.hours);
  if (id === 'all' && Object.hasOwn(HOUSE_GRAPHS, kind)) {
    const all = houseRows(state);
    if (!(kind === 'courbe' ? all.temps : all.rows).length) return '';
    return drawHouseGraph(kind, { ...all, ranges, now, look, sign });
  }
  const name = [{ id: 'wh', ...house.wh }, ...house.tanks, ...house.rooms, ...house.plugs].find(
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
  const svg = (use[id] && drawGraph(kind, { use: use[id], name, ranges, now, look, sign })) || '';
  // Un ordinateur ne chauffe pas : il marche.
  return house.plugs.some((p) => p.id === id)
    ? svg.replace(/>Chauffe /g, '>Marche ').replace(/>de chauffe/g, '>de marche')
    : svg;
}
