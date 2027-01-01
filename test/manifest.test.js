import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Script } from 'node:vm';
import { DEFAULT_CONFIG } from '../src/reglages.js';
import { WIDGETS } from '../src/widgets.js';

const read = async (name) => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
const manifest = JSON.parse(await read('gladys-assistant-integration.json'));

test('le manifeste suit le code', async () => {
  const fields = manifest.config_schema.filter((f) => f.type !== 'section');
  assert.deepEqual(fields.map((f) => f.key).sort(), Object.keys(DEFAULT_CONFIG).sort());
  for (const f of fields)
    if (f.default !== undefined) assert.equal(f.default, DEFAULT_CONFIG[f.key], f.key);
  assert.deepEqual(
    manifest.widgets.map((w) => w.key),
    Object.keys(WIDGETS),
  );
});

test('connexion locale seulement', () => {
  assert.deepEqual(manifest.transports, ['local']);
});

test('versions alignées', async () => {
  const { version } = JSON.parse(await read('package.json'));
  assert.equal(manifest.version, version);
  assert.ok(manifest.docker_image.endsWith(`:${version}`));
  assert.equal(manifest.containers[0].docker_image, manifest.docker_image);
});

test('descriptions entre 10 et 100 caractères', () => {
  for (const text of Object.values(manifest.description))
    assert.ok(text.length >= 10 && text.length <= 100);
});

test('une seule adresse de commande dans le code, celle du contacteur', async () => {
  const only = 'device_feature/${encodeURIComponent(selector)}/value`';
  assert.equal((await read('src/gladys.js')).split(only).length, 2);
  for (const name of await readdir(new URL('../src/', import.meta.url))) {
    assert.doesNotMatch(
      (await read(`src/${name}`)).replace(only, ''),
      /device_feature\/(?!aggregated_states\?)|setValue|\/scene\//,
      name,
    );
  }
});

test("le bouton d'ouverture vise le dépôt avec les mêmes majuscules que le manifeste", async () => {
  // GitHub Pages répond 404 si une seule majuscule diffère.
  const repo = manifest.cover_image.split('/')[4];
  const source = await read('src/widgets.js');
  assert.equal(source.match(/github\.io\/([^/]+)\/ouvrir\.html/)[1], repo);
});

test('port de l’interface : affiché par Gladys, sans son bouton « Ouvrir » faux depuis Gladys Plus', async () => {
  const text = await readFile(
    new URL('../gladys-assistant-integration.json', import.meta.url),
    'utf8',
  );
  const [port] = JSON.parse(text).containers.find((c) => c.name === 'interface').ports;
  assert.equal(port.browsable, false);
  assert.equal(port.name, 'interface');
  assert.ok(text.includes('{{port:interface}}'));
});

test('page : ses scripts se lisent sans erreur', async () => {
  const page = await read('web/index.html');
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length);
  for (const [, code] of scripts) new Script(code);
});

test('chaque partie des Réglages est rangée dans un groupe', async () => {
  const page = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const groups = page.slice(page.indexOf("['Électricité et eau chaude', ["));
  assert.match(groups.slice(0, 200), /'sun'/);
});
