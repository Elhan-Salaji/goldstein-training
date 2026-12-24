/**
 * Die CSP der Web-App steht im Snippet (app_csp) in infra/server/Caddyfile.
 * Die Datei enthält weitere CSPs, deshalb wird nur dieses Snippet gelesen.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const CADDYFILE = resolve(import.meta.dirname, '../../../infra/server/Caddyfile');

export async function readAppCsp(): Promise<string> {
  const caddyfile = await readFile(CADDYFILE, 'utf8');
  const snippet = /^\(app_csp\) \{\n([\s\S]*?)^\}/m.exec(caddyfile)?.[1] ?? '';
  const csp = /Content-Security-Policy "([^"]+)"/.exec(snippet)?.[1];
  if (csp === undefined) throw new Error(`Keine CSP im Snippet (app_csp) in ${CADDYFILE}`);
  return csp;
}
