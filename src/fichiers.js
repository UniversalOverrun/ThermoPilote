// Fichiers de /data, écrits d'un seul coup pour ne jamais laisser un fichier à moitié rempli.
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function createStore(directory) {
  const queue = new Map();
  return {
    async read(name, fallback) {
      const path = join(directory, `${name}.json`);
      let text;
      try {
        text = await readFile(path, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') return fallback;
        throw error;
      }
      try {
        return JSON.parse(text);
      } catch {
        // On garde le fichier abîmé pour pouvoir le regarder, et on repart de zéro.
        await rename(path, `${path}.abime`);
        return fallback;
      }
    },
    write(name, value) {
      const text = JSON.stringify(value);
      const job = (queue.get(name) ?? Promise.resolve())
        .catch(() => {})
        .then(async () => {
          await mkdir(directory, { recursive: true });
          const path = join(directory, `${name}.json`);
          await writeFile(`${path}.tmp`, text, { mode: 0o600 });
          await rename(`${path}.tmp`, path);
        });
      queue.set(name, job);
      return job;
    },
    remove: (name) => rm(join(directory, `${name}.json`), { force: true }),
  };
}
