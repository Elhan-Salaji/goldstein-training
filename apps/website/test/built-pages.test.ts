/**
 * Prüft die gebauten Seiten, so wie sie ausgeliefert werden: beide Anfrageformulare
 * und die Rechtstexte. Baut selbst in einen eigenen Ordner, weil die CI die Tests
 * vor `pnpm build` startet.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { site } from '../src/data/site.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUILD_TIMEOUT_MS = 120_000;

let dist = '';

const read = (path: string): string => readFileSync(join(dist, path), 'utf8');

const files = (extension: RegExp): string[] =>
  readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((file) => extension.test(file));

/** Sichtbarer Text ohne Tags und Zeilenumbrüche. */
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

beforeAll(() => {
  dist = mkdtempSync(join(tmpdir(), 'gt-website-'));
  const build = spawnSync(
    join(ROOT, 'node_modules', '.bin', 'astro'),
    ['build', '--outDir', dist],
    // Ohne NODE_ENV=test von Vitest, damit der Build dem ausgelieferten gleicht.
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } },
  );
  if (build.status !== 0) throw new Error(`Build fehlgeschlagen:\n${build.stdout}${build.stderr}`);
}, BUILD_TIMEOUT_MS);

afterAll(() => {
  if (dist !== '') rmSync(dist, { recursive: true, force: true });
});

describe.each([
  ['index.html', 'erstgespraech'],
  ['mein-angebot/index.html', 'paket'],
])('Anfrageformular auf %s', (page, id) => {
  const load = () => {
    const html = read(page);
    const form = new RegExp(`<form[^>]*data-contact-form="${id}"[^>]*>.*?</form>`, 's').exec(
      html,
    )?.[0];
    if (form === undefined) throw new Error(`Formular ${id} fehlt auf ${page}`);
    return { html, form };
  };

  it('hat keine Checkbox und verlinkt die Datenschutzerklärung', () => {
    const { form } = load();
    expect(form).not.toMatch(/type="checkbox"/);
    expect(form).toContain('href="/datenschutzerklarung/"');
  });

  it('jedes aria-describedby zeigt auf ein vorhandenes Element', () => {
    const { html, form } = load();
    const ids = [...form.matchAll(/aria-describedby="([^"]+)"/g)].flatMap((match) =>
      (match[1] ?? '').split(' '),
    );
    expect(ids.length).toBeGreaterThan(0);
    for (const target of ids) expect(html).toContain(`id="${target}"`);
  });

  it('nennt ohne JavaScript Telefon und E-Mail als Ausweg', () => {
    const fallback = /<noscript>.*?<\/noscript>/s.exec(load().form)?.[0] ?? '';
    expect(text(fallback)).toContain('Das Formular braucht JavaScript.');
    expect(fallback).toContain(`href="${site.phoneHref}"`);
    expect(fallback).toContain(`href="mailto:${site.email}"`);
  });
});

describe('Ausgabeordner', () => {
  it('blendet ohne JavaScript alles außer dem Hinweis aus', () => {
    const css = files(/\.css$/)
      .map(read)
      .join('');
    expect(css).toMatch(/@media \(scripting:\s*none\)\{\.contact-form[^{]*:not\(noscript\)/);
  });

  it('speichert nichts im Browser', () => {
    const output = files(/\.(html|js|css)$/);
    expect(output.length).toBeGreaterThan(0);
    // Die Cookie-Richtlinie darf vom lokalen Speicher sprechen, Code darf ihn nicht nutzen.
    for (const file of output) expect(read(file), file).not.toMatch(/gt-consent|localStorage/);
  });
});

describe('Rechtstexte nach dem Umzug', () => {
  const privacy = () => text(read('datenschutzerklarung/index.html'));

  it('nennen netcup als Ort der Website und Hostinger nur für E-Mail', () => {
    expect(privacy()).toContain(
      'Die Website liegt auf unserem Server bei der netcup GmbH in Nürnberg.',
    );
    expect(privacy()).toContain('nur E-Mail-Postfächer und Versand von E-Mails');
  });

  it.each([
    'datenschutzerklarung/index.html',
    'konto-loeschen/index.html',
    'cookie-richtlinie/index.html',
    'impressum/index.html',
  ])('%s nennt keine Sicherung, die es nicht gibt', (page) => {
    expect(text(read(page))).not.toMatch(/Hetzner|Storage Box|Sicherungen/);
  });

  it('nennen die internen Kennungen in den Protokollen der App-Schnittstelle', () => {
    expect(privacy()).toContain('In der Adresse können interne Kennungen stehen');
  });

  it('nennen den Zähler gegen Mailflut samt Speicherdauer', () => {
    expect(privacy()).toContain('Schutz vor unerwünschten E-Mails');
    expect(privacy()).toContain('Nach Störungen beim Versand können es einzelne mehr sein.');
    expect(read('datenschutzerklarung/index.html')).toContain(
      '<td>Zähler gegen zu viele E-Mails an eine Adresse (pseudonymisiert)</td><td>bis spätestens rund einen Tag nach Ablauf der Stunde</td>',
    );
  });

  it('nennen die Löschfrist für Protokolle mit IP-Adresse', () => {
    expect(privacy()).toContain('Diese Einträge löschen wir nach spätestens acht Tagen');
    expect(read('datenschutzerklarung/index.html')).toContain(
      '<td>Anmeldungen und Anmeldeversuche am Server selbst, abgewiesene Verbindungen (mit IP-Adresse)</td><td>höchstens acht Tage, bei einem Sicherheitsvorfall bis zu seiner Klärung</td>',
    );
  });

  it('versprechen keine Frist und keine Unumkehrbarkeit, die nicht belegt sind', () => {
    expect(privacy()).not.toMatch(/sechs Monate|nicht umkehrbar/);
  });

  it('nennen für Anfragen ein Kriterium, wann gelöscht wird', () => {
    expect(privacy()).toContain('sobald sie erledigt ist: wenn wir geantwortet haben');
    expect(privacy()).toContain('bis zur Erledigung (Abschnitt 3.3)');
    expect(privacy()).not.toMatch(/solange wir sie zur Bearbeitung brauchen|richtet sich danach/);
  });
});
