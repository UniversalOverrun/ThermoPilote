// Largeur des textes avec la police des images : sans navigateur, il faut la lire dans le fichier de la police.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { say } from './traduction.js';

const require = createRequire(import.meta.url);

/** Largeur de chaque caractère, en part de la taille du texte. */
function readWidths(file) {
  const font = readFileSync(require.resolve(file));
  const tables = {};
  for (let i = 0; i < font.readUInt16BE(4); i += 1) {
    const at = 12 + i * 16;
    tables[font.toString('latin1', at, at + 4)] = font.readUInt32BE(at + 8);
  }
  const em = font.readUInt16BE(tables.head + 18);
  const wide = font.readUInt16BE(tables.hhea + 34);
  const width = (glyph) => font.readUInt16BE(tables.hmtx + Math.min(glyph, wide - 1) * 4) / em;
  // Table des caractères au format 4, toujours présente : des suites de codes, chacune avec son décalage.
  let map = 0;
  for (let i = 0; i < font.readUInt16BE(tables.cmap + 2); i += 1) {
    const at = tables.cmap + font.readUInt32BE(tables.cmap + 8 + i * 8);
    if (font.readUInt16BE(at) === 4) map = at;
  }
  const size = font.readUInt16BE(map + 6);
  const find = (code) => {
    for (let k = 0; k < size; k += 2) {
      if (code > font.readUInt16BE(map + 14 + k)) continue;
      const from = font.readUInt16BE(map + 16 + size + k);
      if (code < from) return 0;
      const delta = font.readUInt16BE(map + 16 + 2 * size + k);
      const place = map + 16 + 3 * size + k;
      const offset = font.readUInt16BE(place);
      if (!offset) return (code + delta) & 0xffff;
      const glyph = font.readUInt16BE(place + offset + 2 * (code - from));
      return glyph && (glyph + delta) & 0xffff;
    }
    return 0;
  };
  const known = new Map();
  return (char) => {
    if (!known.has(char)) known.set(char, width(find(char.codePointAt(0))));
    return known.get(char);
  };
}

const fonts = {};
/** Largeur d'un texte en pixels, dans la langue où il sera écrit. */
export function textWidth(text, size, bold = false) {
  const file = `dejavu-fonts-ttf/ttf/DejaVuSans${bold ? '-Bold' : ''}.ttf`;
  const of = (fonts[file] ??= readWidths(file));
  let total = 0;
  for (const char of say(text)) total += of(char);
  return total * size;
}
