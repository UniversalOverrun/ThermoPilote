// Fil à part qui fabrique les images PNG : pendant ce temps, Thermopilote continue de répondre à Gladys.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { parentPort } from 'node:worker_threads';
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

async function make({ svg, zoom }) {
  const fontBuffers = await prepare();
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: zoom },
    font: { fontBuffers, defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans' },
  });
  try {
    const png = image.render();
    try {
      return png.asPng();
    } finally {
      png.free();
    }
  } finally {
    image.free();
  }
}

parentPort.on('message', async ({ id, ...job }) => {
  try {
    parentPort.postMessage({ id, png: await make(job) });
  } catch (e) {
    parentPort.postMessage({ id, error: String(e?.message ?? e) });
  }
});
