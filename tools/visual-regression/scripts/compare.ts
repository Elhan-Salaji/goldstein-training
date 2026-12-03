/**
 * Bildvergleich Live gegen Neubau: ganzseitige Screenshots aller Seiten aus
 * src/pages.ts auf Desktop, Tablet und Handy, Abweichungsbild und Anteil
 * abweichender Pixel je Seite. Freigegebene Abweichungen aus src/deviations.ts
 * werden vorher ausgeblendet bzw. übermalt.
 *
 * Aufruf (Neubau-Vorschau muss laufen):
 *   pnpm --filter @gt/visual-regression compare [--neubau http://127.0.0.1:4321] [--live https://goldsteinpt.de] [--seite name]
 * Ergebnis: reports/vergleich/index.html (nicht im Repo, in der CI als Artefakt).
 * Lesend, ein Durchlauf ruft 30 Seiten der Live-Seite ab.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { maskEverywhere, removeByPage, removeEverywhere, type Target } from '../src/deviations.ts';
import { LIVE_URL, pages, viewports } from '../src/pages.ts';

type Side = 'live' | 'neubau';

interface Result {
  page: string;
  path: string;
  viewport: string;
  heightLive: number;
  heightNeubau: number;
  percent: number;
  error?: string;
}

const arg = (name: string, fallback: string): string => {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? (process.argv[index + 1] ?? fallback) : fallback;
};

const bases: Record<Side, string> = {
  live: arg('live', LIVE_URL),
  neubau: arg('neubau', 'http://127.0.0.1:4321'),
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const outDir = join(root, 'reports', 'vergleich');
mkdirSync(outDir, { recursive: true });

/** Bereitet eine Seite vor: Banner schließen, Lazy-Bilder laden, Abweichungen entfernen. */
async function prepare(page: Page, side: Side, pageName: string, viewport: string): Promise<void> {
  if (side === 'live') {
    const deny = page.locator('.cmplz-cookiebanner .cmplz-deny').first();
    if (await deny.isVisible().catch(() => false)) await deny.click();
  }

  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    window.scrollTo(0, 0);
  });
  // Einblend-Animationen und Fortschrittsbalken abwarten.
  await page.waitForTimeout(1500);

  const rules = [...removeEverywhere, ...(removeByPage[pageName] ?? [])].filter(
    (rule) => !rule.viewports || rule.viewports.includes(viewport),
  );
  const targets: Target[] = rules.flatMap((rule) => rule[side] ?? []);
  await page.evaluate((list) => {
    for (const target of list) {
      for (const element of document.querySelectorAll(target.selector)) {
        // Ausblenden statt entfernen: :last-child und Skripte der Seite bleiben unverändert.
        if (!target.text || (element.textContent ?? '').includes(target.text)) {
          (element as HTMLElement).style.setProperty('display', 'none', 'important');
        }
      }
    }
  }, targets);
  await page.evaluate(() => document.fonts.ready);
}

async function shoot(
  browser: Browser,
  side: Side,
  pageName: string,
  path: string,
  viewport: (typeof viewports)[number],
): Promise<Buffer> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    reducedMotion: 'reduce',
  });
  // Neubau: Cookie-Auswahl schon gespeichert, der Hinweis erscheint nicht.
  await context.addInitScript(() => {
    try {
      localStorage.setItem('gt-consent', JSON.stringify({ version: 1, choice: 'deny' }));
    } catch {
      // Ohne Speicher entfernt prepare() den Hinweis.
    }
  });
  const page = await context.newPage();
  await page.goto(bases[side] + path, { waitUntil: 'networkidle' });
  await prepare(page, side, pageName, viewport.name);
  const mask = (maskEverywhere[side] ?? []).map((target) => page.locator(target.selector));
  const image = await page.screenshot({
    fullPage: true,
    animations: 'disabled',
    timeout: 90_000,
    mask,
    maskColor: '#ff00ff',
  });
  await context.close();
  return image;
}

/** Bringt ein Bild auf die gemeinsame Größe, der Rest bleibt schwarz und zählt als Abweichung. */
function pad(image: PNG, width: number, height: number): PNG {
  const out = new PNG({ width, height });
  out.data.fill(0);
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  PNG.bitblt(image, out, 0, 0, image.width, image.height, 0, 0);
  return out;
}

function compare(
  live: Buffer,
  neubau: Buffer,
  file: string,
): Omit<Result, 'page' | 'path' | 'viewport'> {
  const a = PNG.sync.read(live);
  const b = PNG.sync.read(neubau);
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const diff = new PNG({ width, height });
  const changed = pixelmatch(
    pad(a, width, height).data,
    pad(b, width, height).data,
    diff.data,
    width,
    height,
    { threshold: 0.1 },
  );
  writeFileSync(join(outDir, `${file}-diff.png`), PNG.sync.write(diff));
  return {
    heightLive: a.height,
    heightNeubau: b.height,
    percent: Math.round((changed / (width * height)) * 10000) / 100,
  };
}

const escape = (text: string): string =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char,
  );

function report(results: Result[]): string {
  const rows = results
    .map((r) => {
      const file = `${r.page}-${r.viewport}`;
      const level = r.percent < 1 ? 'ok' : r.percent < 5 ? 'warn' : 'bad';
      const img = (kind: string) =>
        `<a href="${file}-${kind}.png"><img src="${file}-${kind}.png" alt="${kind}" loading="lazy"></a>`;
      if (r.error) {
        return `<tr><td>${escape(r.page)}</td><td>${r.viewport}</td><td colspan="5" class="bad">Fehler: ${escape(r.error)}</td></tr>`;
      }
      return `<tr><td>${escape(r.page)}<br><small>${escape(r.path)}</small></td><td>${r.viewport}</td><td>${r.heightLive} / ${r.heightNeubau}</td><td class="${level}">${r.percent.toFixed(2)} %</td><td>${img('live')}</td><td>${img('neubau')}</td><td>${img('diff')}</td></tr>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Bildvergleich Live gegen Neubau</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#222}
table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px;vertical-align:top;text-align:left}
img{width:160px;display:block}.ok{background:#e6f4ea}.warn{background:#fff4d6}.bad{background:#fde2e1}
</style></head><body>
<h1>Bildvergleich Live gegen Neubau</h1>
<p>Live: ${escape(bases.live)} · Neubau: ${escape(bases.neubau)} · ${new Date().toISOString()}</p>
<p>Anteil abweichender Pixel nach Entfernen der freigegebenen Abweichungen (src/deviations.ts). Magenta: übermalte bewegte Inhalte. Unterschiedliche Seitenhöhen zählen als Abweichung.</p>
<table><thead><tr><th>Seite</th><th>Breite</th><th>Höhe live / neu</th><th>Abweichung</th><th>Live</th><th>Neubau</th><th>Differenz</th></tr></thead>
<tbody>
${rows}
</tbody></table></body></html>
`;
}

const log = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const browser = await chromium.launch();
const results: Result[] = [];
const only = arg('seite', '');
for (const { name, path } of pages.filter((entry) => !only || entry.name === only)) {
  for (const viewport of viewports) {
    const file = `${name}-${viewport.name}`;
    try {
      const live = await shoot(browser, 'live', name, path, viewport);
      const neubau = await shoot(browser, 'neubau', name, path, viewport);
      writeFileSync(join(outDir, `${file}-live.png`), live);
      writeFileSync(join(outDir, `${file}-neubau.png`), neubau);
      const result = { page: name, path, viewport: viewport.name, ...compare(live, neubau, file) };
      results.push(result);
      log(
        `${file.padEnd(32)} ${String(result.percent).padStart(6)} %  Höhe ${result.heightLive} / ${result.heightNeubau}`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? (error.message.split('\n')[0] ?? error.message) : String(error);
      results.push({
        page: name,
        path,
        viewport: viewport.name,
        heightLive: 0,
        heightNeubau: 0,
        percent: 100,
        error: message,
      });
      log(`${file.padEnd(32)} Fehler: ${message}`);
    }
  }
}
await browser.close();

writeFileSync(join(outDir, 'index.html'), report(results));
writeFileSync(join(outDir, 'ergebnis.json'), JSON.stringify(results, null, 2));

const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary) {
  const lines = [
    '## Bildvergleich Live gegen Neubau',
    '',
    '| Seite | Breite | Höhe live / neu | Abweichung |',
    '|---|---|---|---|',
    ...results.map((r) =>
      r.error
        ? `| ${r.page} | ${r.viewport} | – | Fehler: ${r.error} |`
        : `| ${r.page} | ${r.viewport} | ${r.heightLive} / ${r.heightNeubau} | ${r.percent} % |`,
    ),
    '',
    'Bilder und Bericht im Artefakt „bildvergleich“.',
  ];
  appendFileSync(summary, `${lines.join('\n')}\n`);
}
log(`Bericht: ${join(outDir, 'index.html')}`);
