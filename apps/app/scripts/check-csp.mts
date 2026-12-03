/**
 * Prüft nach dem Web-Export, dass die CSP in dist/.htaccess zur index.html passt:
 * Jeder Inline-Style braucht seinen Hash in style-src, Inline-Skripte darf es
 * nicht geben. Ändert Expo den Reset-Style, schlägt der Build fehl statt die
 * App später ungestylt auszuliefern.
 *
 * node scripts/check-csp.mts [dist]
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const html = await readFile(join(dist, 'index.html'), 'utf8');
const htaccess = await readFile(join(dist, '.htaccess'), 'utf8');

const csp = /Content-Security-Policy "([^"]+)"/.exec(htaccess)?.[1];
if (csp === undefined) throw new Error('Keine CSP in dist/.htaccess');
const styleSrc = csp.split(';').find((part) => part.trim().startsWith('style-src')) ?? '';

const problems: string[] = [];
for (const match of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
  const hash = createHash('sha256')
    .update(match[1] ?? '')
    .digest('base64');
  if (!styleSrc.includes(`'sha256-${hash}'`)) {
    problems.push(`Inline-Style ohne Hash in style-src: 'sha256-${hash}'`);
  }
}
for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)) {
  problems.push(`Inline-Skript ist mit script-src 'self' blockiert: ${match[0]}`);
}

if (problems.length > 0) {
  process.stderr.write(`CSP passt nicht zum Export:\n- ${problems.join('\n- ')}\n`);
  process.exit(1);
}
process.stdout.write('CSP passt zum Export.\n');
