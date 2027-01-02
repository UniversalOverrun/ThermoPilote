// Forme des pièces. Une pièce est un rectangle (x, y, w, h), ou un contour libre : `pts`, la liste de ses coins.
// Dans ce cas x, y, w et h donnent le rectangle qui l'entoure.
// Le bloc entre les deux repères est le même, mot pour mot, dans web/index.html : un essai le vérifie.

// formes:début
const outline = (r) =>
  r.pts ?? [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ];
/** Murs d'une pièce : deux bouts, longueur et direction. */
const edgesOf = (r) => {
  const p = outline(r);
  if (!r.pts)
    return [
      { a: p[0], b: p[3], len: r.h, u: [0, 1] },
      { a: p[1], b: p[2], len: r.h, u: [0, 1] },
      { a: p[0], b: p[1], len: r.w, u: [1, 0] },
      { a: p[3], b: p[2], len: r.w, u: [1, 0] },
    ];
  return p.map((a, i) => {
    const b = p[(i + 1) % p.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    return { a, b, len, u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
  });
};
/** Point d'un mur le plus proche : `t` mètres depuis son début, à `d` mètres. */
const onEdge = ({ a, len, u }, x, y) => {
  const t = Math.max(0, Math.min(len, (x - a[0]) * u[0] + (y - a[1]) * u[1]));
  const at = [a[0] + u[0] * t, a[1] + u[1] * t];
  return { t, x: at[0], y: at[1], d: Math.hypot(x - at[0], y - at[1]) };
};
const signedArea = (pts) =>
  pts.reduce((s, [x, y], i) => {
    const [p, q] = pts[(i + 1) % pts.length];
    return s + x * q - p * y;
  }, 0) / 2;
const areaOf = (r) => (r.pts ? Math.abs(signedArea(r.pts)) : r.w * r.h);
const within = (pts, x, y) =>
  pts.reduce((into, [ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    return ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !into : into;
  }, false);
const onWall = (r, i) => edgesOf(r).some((e) => onEdge(e, i.x, i.y).d < 2e-3);
const inBox = (r, i) => {
  const k = r.pts ? 2e-3 : 0;
  return (
    i.l === r.l && i.x >= r.x - k && i.x <= r.x + r.w + k && i.y >= r.y - k && i.y <= r.y + r.h + k
  );
};
const inRoom = (r, i) => inBox(r, i) && (!r.pts || within(r.pts, i.x, i.y) || onWall(r, i));
const strictlyIn = (r, i) =>
  inBox(r, i) &&
  (r.pts
    ? within(r.pts, i.x, i.y) && !onWall(r, i)
    : i.x > r.x && i.x < r.x + r.w && i.y > r.y && i.y < r.y + r.h);
const side = (a, b, [x, y]) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
/** Deux murs se coupent vraiment, pas seulement par un bout. */
const crossed = (e, f) =>
  side(e.a, e.b, f.a) * side(e.a, e.b, f.b) < -1e-6 &&
  side(f.a, f.b, e.a) * side(f.a, f.b, e.b) < -1e-6;
/** Points juste à l'intérieur d'une pièce, un par mur. */
const probes = (r) =>
  edgesOf(r).flatMap(({ a, len, u }) =>
    [-0.02, 0.02]
      .map((d) => ({
        l: r.l,
        x: a[0] + (u[0] * len) / 2 - u[1] * d,
        y: a[1] + (u[1] * len) / 2 + u[0] * d,
      }))
      .filter((i) => strictlyIn(r, i)),
  );
const overlap = (a, b) =>
  a.l === b.l &&
  Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y) &&
  (!(a.pts || b.pts) ||
    edgesOf(a).some((e) => edgesOf(b).some((f) => crossed(e, f))) ||
    probes(a).some((i) => strictlyIn(b, i)) ||
    probes(b).some((i) => strictlyIn(a, i)));
/** Direction à travers un mur, pour un objet posé dessus. `a` : angle du mur en degrés, s'il est incliné. */
const across = (i) =>
  i.a == null
    ? i.v
      ? [1, 0]
      : [0, 1]
    : [-Math.sin((i.a * Math.PI) / 180), Math.cos((i.a * Math.PI) / 180)];
/** Un contour utilisable : au moins 3 coins, des murs qui ne se croisent pas, une vraie surface. */
const isShape = (pts) => {
  if (pts.length < 3 || Math.abs(signedArea(pts)) < 0.25) return false;
  const walls = edgesOf({ pts });
  return walls.every((e, i) => {
    const next = (i + 1) % walls.length;
    const turns = e.u[0] * walls[next].u[0] + e.u[1] * walls[next].u[1];
    return (
      e.len > 0.05 &&
      turns > -0.999 &&
      walls.every(
        (f, j) => j === i || (!crossed(e, f) && (j === next || onEdge(f, e.b[0], e.b[1]).d > 0.02)),
      )
    );
  });
};
/** Place et forme d'un contour. Un simple rectangle droit n'a pas besoin de `pts`. */
const shapeOf = (list) => {
  const mm = (v) => Math.round(v * 1000) / 1000;
  const pts = list.map((p) => p.map(mm));
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const box = { x, y, w: mm(Math.max(...xs) - x), h: mm(Math.max(...ys) - y) };
  const plain = pts.length === 4 && Math.abs(Math.abs(signedArea(pts)) - box.w * box.h) < 1e-6;
  return { ...box, pts: plain ? undefined : pts };
};
// formes:fin

export { across, areaOf, edgesOf, inRoom, isShape, onEdge, outline, overlap, shapeOf, strictlyIn };
