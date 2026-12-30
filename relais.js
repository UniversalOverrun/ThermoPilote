// Petit relais : seul ce conteneur a un port ouvert sur le réseau de la maison.
// Il ne connaît ni Gladys, ni sa clé, ni le mot de passe de l'interface.
import { createServer, request } from 'node:http';
import { pathToFileURL } from 'node:url';

export function createRelay({ target, secret }) {
  const { hostname, port } = new URL(target);
  return createServer((req, res) => {
    const headers = { ...req.headers, 'x-thermopilote-relais': secret };
    delete headers.connection;
    const upstream = request(
      { hostname, port, path: req.url, method: req.method, headers, timeout: 40e3 },
      (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on('timeout', () => upstream.destroy(new Error('délai dépassé')));
    upstream.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5' });
      return res.end('Thermopilote démarre. Recharge la page dans quelques secondes.');
    });
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { THERMOPILOTE_CIBLE: target, THERMOPILOTE_SECRET: secret } = process.env;
  if (!target || !secret) {
    console.error('Le relais est démarré par Thermopilote, pas à la main.');
    process.exit(1);
  }
  const server = createRelay({ target, secret });
  server.listen(8080, () => console.log('Relais prêt'));
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
}
