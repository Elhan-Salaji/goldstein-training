/**
 * Liefert den Web-Export der App unter /app aus, mit der Content-Security-
 * Policy aus apps/app/public/.htaccess. So prüfen die E2E-Tests auch, dass
 * die CSP im Betrieb nichts blockiert. Die API-Adresse wird durch die lokale
 * ersetzt.
 *
 *   node scripts/serve.ts            Port 8081, API http://localhost:3000
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const PORT = Number(process.env['E2E_WEB_PORT'] ?? 8081);
const API = process.env['E2E_API_URL'] ?? 'http://localhost:3000';
const root = resolve(import.meta.dirname, '../../../apps/app/dist');
const htaccess = await readFile(
  resolve(import.meta.dirname, '../../../apps/app/public/.htaccess'),
  'utf8',
);

const match = /Content-Security-Policy "([^"]+)"/.exec(htaccess);
if (match?.[1] === undefined) throw new Error('Keine CSP in apps/app/public/.htaccess gefunden');
const csp = match[1]
  .replaceAll('https://api.goldsteinpt.de', API)
  // Lokal gibt es kein HTTPS.
  .replace(/;\s*upgrade-insecure-requests/, '');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.css': 'text/css',
  '.ico': 'image/x-icon',
};

createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname));
  if (!path.startsWith('/app')) {
    response.writeHead(302, { location: '/app/' }).end();
    return;
  }
  // Wie die RewriteRule: vorhandene Dateien direkt, alles andere ist eine App-Route.
  const file = join(root, path.slice('/app'.length));
  const send = (target: string) =>
    readFile(target).then((body) => {
      response.writeHead(200, {
        'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
        'content-security-policy': csp,
      });
      response.end(body);
    });
  send(file.startsWith(root) ? file : join(root, 'index.html')).catch(() =>
    send(join(root, 'index.html')).catch(() => {
      response.writeHead(404).end();
    }),
  );
}).listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`App unter http://localhost:${String(PORT)}/app/ (API ${API})\n`);
});
