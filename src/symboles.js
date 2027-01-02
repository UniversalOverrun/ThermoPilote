// Un seul jeu de symboles pour la maison, le cadran d'une pièce et la page Web.
const r1 = (v) => Math.round(v * 10) / 10;

const FLAME = 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z';
export const COOL = '#4da3f5'; // une clim en froid
export const FLAKE =
  'M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5';
// État de la flamme : [remplissage, contour, épaisseur].
const FLAMES = {
  on: ['#ff7a1a', '#e85d04', 1.4],
  wait: ['none', '#ff7a1a', 2.6],
  off: ['none', '#84909a', 2.2],
};
/**
 * Pleine et orange (`on`) : ça chauffe. Contour orange (`wait`) : allumé, mais aucune consommation mesurée.
 * Contour gris (`off`) : éteint. Flocon bleu (`cold`) : la clim refroidit. (x, y) : coin en haut à gauche.
 */
export const flame = (state, x, y, size) =>
  state === 'cold'
    ? `<g data-flame="cold" transform="translate(${r1(x)} ${r1(y)}) scale(${r1((size / 24) * 100) / 100})"><path d="${FLAKE}" fill="none" stroke="${COOL}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></g>`
    : `<g data-flame="${state}" transform="translate(${r1(x)} ${r1(y)}) scale(${r1((size / 24) * 100) / 100})"><path d="${FLAME}" fill="${FLAMES[state][0]}" stroke="${FLAMES[state][1]}" stroke-width="${FLAMES[state][2]}" stroke-linejoin="round"/></g>`;

// Par ordre d'importance : [couleur, dessin au trait dans un carré de 24, épaisseur, sens].
export const SIGNS = {
  alert: ['#e5394a', 'M12 5v9M12 18.4v.2', 3.6, 'Chauffage à vérifier'],
  window: ['#1e9bd7', 'M6 5h12v14H6zM12 5v14M6 12h12', 2, 'Fenêtre ouverte'],
  stop: ['#4b5860', 'M12 4v8M7.5 6.8a7.2 7.2 0 1 0 9 0', 2.6, 'Arrêt forcé'],
  lost: [
    '#c77700',
    'M8.3 9a3.8 3.8 0 1 1 5.4 3.4c-1.2.6-1.7 1.2-1.7 2.4M12 18.6v.2',
    3,
    'Capteur muet ou en panne',
  ],
  low: ['#c77700', 'M4 8h13v8H4zM20.5 11v2M7.6 11v2', 2.4, 'Pile faible'],
  // Trois vagues d'air chaud : un appoint, un sèche-linge, le soleil. Pas une flamme : ce n'est pas le radiateur.
  other: [
    '#8b5cd6',
    'M6 5c3 2.5-3 4.5 0 7s-3 4.5 0 7M12 5c3 2.5-3 4.5 0 7s-3 4.5 0 7M18 5c3 2.5-3 4.5 0 7s-3 4.5 0 7',
    2.2,
    'Chauffée par autre chose',
  ],
  early: ['#e8730c', 'M12 19V6M6.5 11L12 5.5l5.5 5.5', 2.8, 'Préchauffe avant une arrivée'],
};
/**
 * Une pastille par état vrai dans `facts`, la première centrée en (x, y), de rayon `r`. En ligne vers la gauche, ou
 * en colonne vers le bas.
 */
export const signs = (facts, x, y, r, { down = false } = {}) =>
  Object.keys(SIGNS)
    .filter((key) => facts[key])
    .map((key, i) => {
      const [color, d, width] = SIGNS[key];
      const cx = down ? x : x - i * r * 2.1;
      const cy = down ? y + i * r * 2.25 : y;
      return `<g data-sign="${key}"><circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${color}" stroke="#ffffff" stroke-width="2"/><g transform="translate(${r1(cx - r * 0.8)} ${r1(cy - r * 0.8)}) scale(${r1(((r * 1.6) / 24) * 100) / 100})"><path d="${d}" fill="none" stroke="#ffffff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></g></g>`;
    })
    .join('');
