// Relire un fichier qui vient peut-être de n'importe qui : chaque valeur est vérifiée, le reste est ignoré.
export const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
export const bool = (x) => (typeof x === 'boolean' ? x : undefined);
export const orNull = (read) => (x) => (x === null ? null : read(x));
export const list = (read, size, exact) => (x) => {
  if (!Array.isArray(x) || (exact && x.length !== size)) return undefined;
  const all = x.slice(-size).map(read);
  return exact && all.includes(undefined) ? undefined : all.filter((v) => v !== undefined);
};
export const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export const map =
  (read, most = 400) =>
  (x) => {
    if (!plain(x)) return undefined;
    const good = Object.entries(x)
      .filter(([k]) => k.length <= 80 && k !== '__proto__')
      .slice(0, most)
      .map(([k, v]) => [k, read(v)])
      .filter(([, v]) => v !== undefined);
    return Object.fromEntries(good);
  };
/** `must` : sans ces valeurs, tout l'objet est ignoré. */
export const shape =
  (fields, must = []) =>
  (x) => {
    if (!plain(x)) return undefined;
    const good = Object.entries(fields)
      .filter(([k]) => Object.hasOwn(x, k))
      .map(([k, read]) => [k, read(x[k])])
      .filter(([, v]) => v !== undefined);
    const own = Object.fromEntries(good);
    return must.every((k) => Object.hasOwn(own, k)) ? own : undefined;
  };
export const text = (most) => (x) => (typeof x === 'string' ? x.slice(0, most) : undefined);
