// Transforme un dessin SVG en image PNG, sans rien installer dans le système. Le travail se fait dans un fil à part.
import { Worker } from 'node:worker_threads';

let worker = null;
let count = 0;
const waiting = new Map(); // numéro → { resolve, reject }

function open() {
  const own = new Worker(new URL('./image-atelier.js', import.meta.url));
  const stop = (error) => {
    if (worker !== own) return;
    worker = null; // le prochain dessin en ouvre un neuf
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  own.on('message', ({ id, png, error }) => {
    const job = waiting.get(id);
    waiting.delete(id);
    // Rien à dessiner : il n'empêche pas Thermopilote de s'arrêter.
    if (!waiting.size) own.unref();
    if (error) job?.reject(new Error(error));
    else job?.resolve(Buffer.from(png));
  });
  own.on('error', stop);
  own.on('exit', () => stop(new Error('Dessin interrompu')));
  return own;
}

/** `zoom` : points de l'image pour un point du dessin. */
export const toPng = (svg, zoom = 1) =>
  new Promise((resolve, reject) => {
    worker ??= open();
    count += 1;
    waiting.set(count, { resolve, reject });
    worker.ref();
    worker.postMessage({ id: count, svg, zoom });
  });
