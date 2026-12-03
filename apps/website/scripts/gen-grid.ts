/**
 * Erzeugt src/styles/grid-columns.css: Breiten- und Abstandsklassen für das
 * Avada-Spaltenmodell. Klassen statt Inline-Styles, damit die CSP ohne
 * 'unsafe-inline' auskommt.
 *
 * Aufruf: node scripts/gen-grid.ts (nach Änderungen an WIDTHS)
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Avada-Brüche (1/6 bis 1/1) und die zusätzlich im Header verwendeten Breiten. */
const WIDTHS = [12, 16.67, 20, 24, 25, 28, 33.33, 40, 44, 50, 60, 64, 66.67, 75, 80, 83.33, 100];

const BREAKPOINTS = [
  { key: 'l', media: null },
  { key: 'm', media: '(max-width: 1099px)' },
  { key: 's', media: '(max-width: 800px)' },
] as const;

/** Klassenname-tauglich: 33.33 -> 33-33 */
export const widthToken = (width: number) => String(width).replace('.', '-');

/** Avada-Innenabstand bei 4 % Spaltenabstand: 1,92 % der Zeile, umgerechnet auf die Spalte. */
const spacing = (width: number) => `${+(1.92 / (width / 100)).toFixed(2)}%`;

function rules(bp: string) {
  return WIDTHS.map((width) => {
    const t = widthToken(width);
    return [
      `.col-${bp}-${t} { width: ${width}%; }`,
      `.col-${bp}-${t} > .awb-col-inner { margin-inline: ${spacing(width)}; }`,
      `.awb-row--no-spacing > .col-${bp}-${t} > .awb-col-inner { margin-inline: 0; }`,
    ].join('\n');
  }).join('\n');
}

const css = [
  '/* Automatisch erzeugt von scripts/gen-grid.ts. Nicht von Hand ändern. */',
  ...BREAKPOINTS.map(({ key, media }) =>
    media ? `@media ${media} {\n${rules(key)}\n}` : rules(key),
  ),
  '',
].join('\n\n');

const out = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'styles',
  'grid-columns.css',
);
writeFileSync(out, css);
