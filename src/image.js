// Transforme un dessin SVG en image PNG, sans rien installer dans le système.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { Resvg, initWasm } from '@resvg/resvg-wasm';

const require = createRequire(import.meta.url);
let ready = null;

const prepare = () =>
  (ready ??= (async () => {
    const [wasm, ...fonts] = await Promise.all(
      [
        '@resvg/resvg-wasm/index_bg.wasm',
        'dejavu-fonts-ttf/ttf/DejaVuSans.ttf',
        'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf',
      ].map((name) => readFile(require.resolve(name))),
    );
    await initWasm(wasm);
    return fonts;
  })());

/** `zoom` : points de l'image pour un point du dessin. */
export async function toPng(svg, zoom = 1) {
  const fontBuffers = await prepare();
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: zoom },
    font: { fontBuffers, defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans' },
  });
  try {
    const png = image.render();
    try {
      return Buffer.from(png.asPng());
    } finally {
      png.free();
    }
  } finally {
    image.free();
  }
}
