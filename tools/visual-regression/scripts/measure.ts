/**
 * Misst die Live-Seite: berechnete Styles der Typografie, Abschnitte mit
 * Abständen und Hintergründen, geladene Schriften und Seitenhöhe, je Seite und
 * Bildschirmbreite. Ergebnis: docs/phase-1/messung-live.json, Screenshots unter
 * reports/live/ (nicht im Repo).
 *
 * Aufruf: pnpm --filter @gt/visual-regression measure [--base https://...]
 * Lesend, ein Durchlauf ruft 30 Seiten ab. Nicht in einer Schleife laufen lassen.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { LIVE_URL, pages, viewports } from '../src/pages.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const baseArg = process.argv.indexOf('--base');
const base = baseArg > -1 ? (process.argv[baseArg + 1] ?? LIVE_URL) : LIVE_URL;
const label = base === LIVE_URL ? 'live' : 'neubau';
const shotDir = join(root, 'reports', label);
mkdirSync(shotDir, { recursive: true });

/** Entfernt den Cookie-Banner, damit er Screenshots und Messungen nicht verdeckt. */
async function dismissCookieBanner(page: Page): Promise<void> {
  const deny = page.locator('.cmplz-deny, [data-gt-cookie="deny"]').first();
  if (await deny.isVisible().catch(() => false)) {
    await deny.click();
  }
}

/** Läuft im Browser. Muss ohne Imports auskommen. */
function collect() {
  const pick = (el: Element) => {
    const s = getComputedStyle(el);
    return {
      text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
      fontFamily: s.fontFamily,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      lineHeight: s.lineHeight,
      letterSpacing: s.letterSpacing,
      textTransform: s.textTransform,
      color: s.color,
      marginTop: s.marginTop,
      marginBottom: s.marginBottom,
      top: Math.round(el.getBoundingClientRect().top + window.scrollY),
    };
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const sample = (selector: string, limit = 4) =>
    [...document.querySelectorAll(selector)].filter(visible).slice(0, limit).map(pick);

  const sections = [...document.querySelectorAll('.fusion-fullwidth')]
    .filter(visible)
    .map((el, index) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const bg =
        s.backgroundImage
          .match(/url\("?([^")]+)"?\)/)?.[1]
          ?.split('/')
          .pop() ?? null;
      return {
        index,
        top: Math.round(r.top + window.scrollY),
        height: Math.round(r.height),
        paddingTop: s.paddingTop,
        paddingBottom: s.paddingBottom,
        paddingInline: `${s.paddingLeft} ${s.paddingRight}`,
        backgroundColor: s.backgroundColor,
        backgroundImage: bg,
        backgroundSize: s.backgroundSize,
        backgroundPosition: s.backgroundPosition,
        firstHeading: (el.querySelector('h1,h2,h3')?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 50),
      };
    });

  const header = document.querySelector('.fusion-tb-header, header');
  const footer = document.querySelector('.fusion-tb-footer, footer');
  const box = (el: Element | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      top: Math.round(r.top + window.scrollY),
      height: Math.round(r.height),
      backgroundColor: s.backgroundColor,
    };
  };

  return {
    scrollHeight: document.documentElement.scrollHeight,
    fontsLoaded: [...document.fonts]
      .filter((f) => f.status === 'loaded')
      .map((f) => `${f.family.replace(/"/g, '')} ${f.weight} ${f.style}`)
      .sort(),
    header: box(header),
    footer: box(footer),
    logo: (() => {
      const img = document.querySelector('.fusion-tb-header img, header img');
      if (!img) return null;
      const r = img.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height) };
    })(),
    typography: {
      h1: sample('h1'),
      h2: sample('h2'),
      h3: sample('h3'),
      h4: sample('h4'),
      paragraph: sample('main p, .fusion-text p'),
      nav: sample('.awb-menu__main-a, nav a'),
      button: sample('.fusion-button, button[type="submit"]'),
      label: sample('label'),
      input: sample('input[type="text"], input[type="tel"], input[type="email"], select'),
      footerText: sample('.fusion-tb-footer p, .fusion-tb-footer a, footer p, footer a'),
    },
    sections,
  };
}

const browser = await chromium.launch();
const result: Record<string, Record<string, unknown>> = {};
try {
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      locale: 'de-DE',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    for (const entry of pages) {
      const url = new URL(entry.path, base).toString();
      const response = await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
      await dismissCookieBanner(page);
      await page.evaluate(() => document.fonts.ready);
      // Lazy-Load-Bilder durch Scrollen laden, dann zurück nach oben.
      await page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(500);
      const data = await page.evaluate(collect);
      const pageResult = (result[entry.name] ??= {});
      pageResult[viewport.name] = { status: response?.status() ?? null, ...data };
      await page.screenshot({
        path: join(shotDir, `${entry.name}-${viewport.name}.png`),
        fullPage: true,
      });
      process.stdout.write(`${entry.name} ${viewport.name} ${response?.status()}\n`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const outFile = join(root, 'docs', 'phase-1', `messung-${label}.json`);
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(
  outFile,
  `${JSON.stringify({ base, measuredAt: new Date().toISOString(), pages: result }, null, 2)}\n`,
);
process.stdout.write(`Gespeichert: ${outFile}\n`);
