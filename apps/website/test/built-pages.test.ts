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

describe('Hauptaktion führt zum Formular', () => {
  const links = (page: string) =>
    [...read(page).matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].map((match) => ({
      href: match[1] ?? '',
      label: text(match[2] ?? '').trim(),
    }));

  it('das Sprungziel auf der Startseite enthält das Erstgespräch-Formular', () => {
    expect(site.requestHref).toBe('/#anfrage');
    expect(read('index.html')).toMatch(
      /id="anfrage"[^>]*>\s*<h2[^>]*>.*?<\/h2>\s*<form[^>]*id="erstgespraech"/s,
    );
  });

  it.each([
    'index.html',
    'uber-mich/index.html',
    'mein-angebot/index.html',
    'neujahr-goldener-start-reden-ist-silber-taten-sind-gold-aktion/index.html',
  ])('%s hat einen Hauptknopf zum Formular', (page) => {
    const primary = [
      ...read(page).matchAll(/<a href="([^"]+)" class="[^"]*gt-button--primary[^"]*"/g),
    ].map((match) => match[1]);
    expect(primary.length).toBeGreaterThan(0);
    for (const href of primary) expect(href).toBe(site.requestHref);
  });

  it.each(['index.html', 'impressum/index.html', '404.html'])(
    '%s bietet im Menü Anfrage und Anruf an',
    (page) => {
      expect(links(page)).toContainEqual({ href: site.requestHref, label: site.requestLabel });
      expect(links(page)).toContainEqual({
        href: site.phoneHref,
        label: `Anrufen: ${site.phoneDisplay}`,
      });
    },
  );

  it('wählt nirgends eine Nummer, ohne dass der Text sie nennt', () => {
    const calls = files(/\.html$/)
      .flatMap((page) => links(page))
      .filter((link) => link.href.startsWith('tel:'));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call.label).toMatch(/\d{4}/);
  });
});

describe.each(['index.html', 'mein-angebot/index.html'])('Logo auf %s', (page) => {
  it('kommt in Kopfbereich, Social-Bild und strukturierten Daten vom neuen Pfad', () => {
    const html = read(page);
    const url = new URL(site.logo.src, site.url).toString();
    expect(html).toMatch(new RegExp(`<header.*?<img[^>]*src="${site.logo.src}"`, 's'));
    if (page === 'index.html') {
      expect(html).toContain(`property="og:image" content="${url}"`);
      expect(html).toContain(`"logo":"${url}"`);
    }
    expect(html).not.toContain('gold-stein-pt-logo');
    expect(readFileSync(join(dist, site.logo.src)).length).toBeGreaterThan(0);
  });
});

describe('Urkunden', () => {
  it('führt jede Urkunde als benannter Link zu ihrer vorhandenen Bilddatei', () => {
    const links = [
      ...read('uber-mich/index.html').matchAll(
        /<a class="certificate__link[^"]*" href="([^"]+)" aria-label="([^"]+) groß ansehen">\s*<img src="([^"]+)"[^>]*alt="([^"]+)"/g,
      ),
    ];
    expect(links).toHaveLength(7);
    for (const [, href, name, src, alt] of links) {
      expect(href).toBe(src);
      expect(name).toBe(alt);
      expect(files(/\.jpg$/)).toContain(href?.slice(1));
    }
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
    expect(privacy()).toContain(
      'Fehlgeschlagene Anmeldeversuche und abgewiesene Verbindungen löschen wir nach rund sieben, spätestens acht Tagen.',
    );
    expect(read('datenschutzerklarung/index.html')).toContain(
      '<td>Fehlgeschlagene Anmeldeversuche am Server selbst, abgewiesene Verbindungen (mit IP-Adresse)</td><td>rund sieben, höchstens acht Tage, bei einem Sicherheitsvorfall bis zu seiner Klärung</td>',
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

describe.each([
  [
    'datenschutzerklarung',
    [
      'Ab der Anfrage seht ihr gegenseitig euren Kontonamen',
      'Das umfasst auch Angaben zu deiner Gesundheit in Notizen.',
      'Ein Programm auf unserem Server vergleicht Profile, Kommentare',
      'Gesperrte Konten löschen:',
      'Wer welche Daten sehen kann, steht in Abschnitt 8.',
      'Die App braucht keine Angaben zu deiner Gesundheit.',
      'Ohne diese Angaben können wir kein Konto anlegen.',
      '(Art. 18 Digital Services Act).',
      'Nach zu vielen falschen Codes sperren wir die Eingabe für 15 Minuten.',
      'Der Entwurf ist an dein Konto gebunden.',
      'Die Web-App nutzt dafür Cookies, die nur für die Anmeldung da sind und die Skripte nicht lesen können (§ 25 Abs. 2 Nr. 2 TDDDG).',
      'Nutzen andere deine eigenen Übungen',
      'mit sudo ausführen, löschen wir spätestens nach 31 Tagen.',
      'sichern wir gesondert und verschlüsselt, bis er geklärt ist.',
      'Automatisch arbeiten nur der Wortfilter und der Abgleich neuer Registrierungen mit gelöschten gesperrten Konten (Abschnitt 4.7).',
      'War dein Konto gesperrt, bleibt außerdem der Abdruck deiner E-Mail-Adresse (Abschnitt 4.7).',
      'bis wir die Sperre aufheben, höchstens ein Jahr nach der Löschung',
      'viele Daten ändern, exportieren und das Konto löschen. Deine E-Mail-Adresse ändern wir auf Anfrage.',
    ],
    [
      'Wir treffen keine automatisierten Entscheidungen',
      'Wir löschen es dann sofort mit allen Daten',
      'Meldungen und Sperren löschen wir zusammen mit dem betroffenen Konto',
      'Diese Einträge löschen wir nach spätestens acht Tagen',
    ],
  ],
  [
    'nutzungsbedingungen',
    [
      // Auf diese beiden Abschnitte verweisen App-Hinweis und E-Mails.
      '5. Regeln für die Community',
      '6. Melden und Moderation',
      'Automatischer Wortfilter:',
      'Ergebnis und Beschwerde:',
      'Schweigen gilt nicht als Zustimmung.',
      'Ein Personal Training ist nicht Teil der kostenlosen App.',
      'Ausnahme: Namen deiner eigenen Übungen und Routinen',
      'Solange eine Sperre gilt, darfst du kein neues Konto anlegen.',
      'Löschen kannst du es weiterhin selbst.',
    ],
    ['ohne automatisierte Entscheidung', 'Über eine Entscheidung informieren wir dich'],
  ],
  [
    'konto-loeschen',
    [
      'Wenn dein Konto gesperrt ist',
      'höchstens ein Jahr.',
      'War dein Konto gesperrt, bleibt der pseudonymisierte Abdruck',
      'spätestens innerhalb eines Monats',
      'Was bleibt',
      'Vor dem Löschen kannst du',
    ],
    ['und alle zugehörigen Daten', 'Wir löschen das Konto sofort mit allen Daten'],
  ],
  [
    'cookie-richtlinie',
    [
      'Entwurf eines Workouts in der Web-App',
      'gt.workout-entwurf',
      '__Secure-gt.two_factor',
      'Der Entwurf enthält Name, Beginn, Übungen, Sätze und Notizen',
    ],
    ['Cookies gibt es nur für die Anmeldung in der Web-App. 2.'],
  ],
])('Wortlaute auf %s', (slug, present, absent) => {
  const page = () => read(`${slug}/index.html`);
  const headings = () =>
    [
      ...read(
        `${slug === 'nutzungsbedingungen' ? slug : 'datenschutzerklarung'}/index.html`,
      ).matchAll(/<h[23][^>]*>(\d+(?:\.\d+)?)\.? /g),
    ].map((match) => match[1]);

  it('enthält die neuen Kernsätze und keine alten', () => {
    for (const sentence of present) expect(text(page())).toContain(sentence);
    for (const sentence of absent) expect(text(page())).not.toContain(sentence);
  });

  it('verweist nur auf vorhandene Seiten und Abschnitte', () => {
    // Nur der Rechtstext selbst, ohne Kopf und Fuß der Seite.
    const source = readFileSync(join(ROOT, 'src/content/legal', `${slug}.html`), 'utf8');
    for (const [, path] of source.matchAll(/href="\/([a-z-]+)\/"/g)) {
      // /app/ liefert der Server aus der Web-App, nicht aus diesem Build.
      if (path !== 'app') expect(files(/\.html$/), path).toContain(`${path}/index.html`);
    }
    for (const [, first, second] of text(page()).matchAll(
      /Abschnitt (\d+(?:\.\d+)?)(?: und (\d+(?:\.\d+)?))?/g,
    )) {
      for (const section of [first, second].filter(Boolean)) expect(headings()).toContain(section);
    }
  });
});
