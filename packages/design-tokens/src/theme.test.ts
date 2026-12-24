import { describe, expect, it } from 'vitest';
import { toCss } from './css.ts';
import { breakpoint, theme } from './tokens.ts';

type ColorName = keyof typeof theme.color;
type Rgb = [number, number, number];

/** Liest die Zahlen, die die Gruppen eines Musters treffen. */
function channels(pattern: RegExp, value: string, radix: number): number[] {
  const match = pattern.exec(value);
  if (!match) throw new Error(`Unbekannte Farbschreibweise: ${value}`);
  return match.slice(1).map((part) => (radix === 16 ? parseInt(part, 16) : Number(part)));
}

function parseHex(value: string): Rgb {
  return channels(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i, value, 16) as Rgb;
}

/** Legt eine halbdurchsichtige Farbe über einen deckenden Grund. */
function composite(rgba: string, below: Rgb): Rgb {
  const pattern = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/;
  const [red, green, blue, alpha] = channels(pattern, rgba, 10) as [number, number, number, number];
  const mix = (top: number, bottom: number) => top * alpha + bottom * (1 - alpha);
  return [mix(red, below[0]), mix(green, below[1]), mix(blue, below[2])];
}

/** Relative Leuchtdichte nach WCAG 2.2. */
function luminance(rgb: Rgb): number {
  const [red, green, blue] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: Rgb, second: Rgb): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const onSurfaces: ColorName[] = ['background', 'surface1', 'surface2'];
const onAllSurfaces: ColorName[] = [...onSurfaces, 'accentSurface'];
const base: ColorName[] = ['background', 'surface1'];

const pairings: [ColorName[], ColorName[], number][] = [
  [['textPrimary', 'textSecondary', 'textMuted', 'accent'], onAllSurfaces, 4.5],
  [['error', 'success', 'warning'], onSurfaces, 4.5],
  [['onAccent'], ['accent', 'accentHover', 'accentPressed'], 4.5],
  [['error', 'textPrimary'], ['errorSurface'], 4.5],
  [['success', 'textPrimary'], ['successSurface'], 4.5],
  [['borderControl'], base, 3],
  [['borderControlRaised'], onAllSurfaces, 3],
  [['focus'], onAllSurfaces, 3],
  [['accent'], ['background'], 3],
  [['borderSubtle', 'divider'], base, 1.5],
  [['dividerRaised'], ['surface2'], 1.5],
];

const cases = pairings.flatMap(([foregrounds, backgrounds, minimum]) =>
  foregrounds.flatMap((foreground) =>
    backgrounds.map((background) => ({ foreground, background, minimum })),
  ),
);

describe('Kontraste', () => {
  it('rechnet Schwarz gegen Weiß als 21:1', () => {
    expect(contrast(parseHex('#000000'), parseHex('#ffffff'))).toBeCloseTo(21, 5);
  });

  it.each(cases)(
    '$foreground auf $background erreicht $minimum:1',
    ({ foreground, background, minimum }) => {
      const ratio = contrast(parseHex(theme.color[foreground]), parseHex(theme.color[background]));
      expect(ratio).toBeGreaterThanOrEqual(minimum);
    },
  );

  // Weiß ist die hellste Stelle, die ein Foto unter der Abdunklung haben kann.
  it.each([
    ['textPrimary', 'photoScrim'],
    ['textSecondary', 'photoScrim'],
    ['accent', 'photoScrim'],
    ['textPrimary', 'headerScrim'],
  ] as const)('%s auf %s über Weiß erreicht 4.5:1', (foreground, scrim) => {
    const below = composite(theme.color[scrim], parseHex('#ffffff'));
    expect(contrast(parseHex(theme.color[foreground]), below)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Werte', () => {
  it('hält die Farben fest', () => {
    expect(theme.color).toEqual({
      background: '#141618',
      surface1: '#1e2123',
      surface2: '#2c3134',
      accentSurface: '#342e24',
      errorSurface: '#331f21',
      successSurface: '#1c2e26',
      borderSubtle: '#3a4145',
      divider: '#3a4145',
      dividerRaised: '#6b757b',
      borderControl: '#6b757b',
      borderControlRaised: '#808a90',
      textPrimary: '#ffffff',
      textSecondary: '#cccccc',
      textMuted: '#999999',
      accent: '#f9a22b',
      accentHover: '#ffb04a',
      accentPressed: '#e0901f',
      onAccent: '#141618',
      error: '#ff6b6b',
      success: '#5fd08a',
      warning: '#f2d45c',
      focus: '#ffffff',
      scrim: 'rgba(0,0,0,0.6)',
      photoScrim: 'rgba(20,22,24,0.8)',
      headerScrim: 'rgba(20,22,24,0.9)',
      imageBackdrop: '#ffffff',
    });
  });

  it('hält Abstände, Radien, Rahmen und Größen fest', () => {
    expect(Object.values(theme.space)).toEqual([4, 8, 12, 16, 24, 32, 48, 64, 96]);
    expect(theme.radius).toEqual({ xs: 4, sm: 8, md: 10, lg: 14, pill: 999 });
    expect(theme.stroke).toEqual({ thin: 1, strong: 2, accentBar: 3 });
    expect(theme.focusRing).toEqual({ width: 2, offset: 2 });
    expect(theme.size).toEqual({
      targetMin: 24,
      target: 44,
      button: 52,
      buttonCompact: 44,
      field: 48,
      cell: 44,
      row: 56,
      chip: 36,
      checkbox: 20,
      tabBar: 64,
    });
    expect(theme.layout).toEqual({
      siteWidth: 1170,
      gutterMobile: 20,
      gutter: 30,
      formWidth: 560,
      appColumn: 480,
      appColumnForm: 640,
      appColumnWide: 1100,
    });
  });

  it('hält die Breakpoints fest', () => {
    expect(breakpoint).toEqual({ content: 800, grid: 1099, header: 1100 });
  });

  it('hält die Schriften fest', () => {
    expect(theme.font).toEqual({
      webHeading: 'Montserrat, Arial, Helvetica, sans-serif',
      webBody: 'Inter, Arial, Helvetica, sans-serif',
      app: {
        headingSemiBold: 'Montserrat_600SemiBold',
        headingBold: 'Montserrat_700Bold',
        body: 'Inter_400Regular',
        bodyMedium: 'Inter_500Medium',
        bodySemiBold: 'Inter_600SemiBold',
      },
    });
    expect(theme.fontFaces).toEqual([
      { family: 'Montserrat', weights: [600, 700] },
      { family: 'Inter', weights: [400, 500, 600] },
    ]);
  });

  // Je Zeile: Familie, Gewicht, Versalien, Laufweite, dann Größe/Zeile für App, Web, Desktop.
  it.each([
    ['h1', 'heading', 700, true, 0, [28, 34], [28, 34], [36, 44]],
    ['h2', 'heading', 700, false, 0, [20, 26], [22, 28], [24, 30]],
    ['h3', 'heading', 600, false, 0, [16, 22], [18, 24], [18, 24]],
    ['body', 'body', 400, false, 0, [16, 24], [16, 26], [16, 26]],
    ['bodySmall', 'body', 400, false, 0, [14, 20], [14, 22], [14, 22]],
    ['caption', 'body', 500, false, 0, [12, 16], [13, 18], [13, 18]],
    ['overline', 'body', 600, true, 0.08, [11, 16], [12, 16], [12, 16]],
    ['button', 'heading', 700, true, 0.02, [15, 20], [16, 20], [16, 20]],
    ['data', 'body', 500, false, 0, [16, 22], [16, 22], [16, 22]],
    ['dataLarge', 'body', 600, false, 0, [24, 30], [28, 34], [28, 34]],
  ] as const)('hält die Schriftstufe %s fest', (name, family, weight, upper, em, app, web, big) => {
    const step = ([size, line]: readonly [number, number]) => ({ size, line });
    expect(theme.type[name]).toEqual({
      family,
      weight,
      uppercase: upper,
      trackingEm: em,
      app: step(app),
      web: step(web),
      desktop: step(big),
    });
  });

  it('hält die Schriftstufe display fest, die es nur auf der Website gibt', () => {
    expect(theme.type.display).toEqual({
      family: 'heading',
      weight: 700,
      uppercase: true,
      trackingEm: 0,
      web: { size: 'clamp(30px, 9vw, 36px)', line: '1.15' },
      tablet: { size: 'clamp(36px, 5.5vw, 60px)', line: '1.1' },
      desktop: { size: 60, line: 66 },
    });
  });
});

describe('CSS-Ausgabe', () => {
  const css = toCss();

  it.each([
    '--gt-theme-color-background: #141618;',
    '--gt-theme-color-surface1: #1e2123;',
    '--gt-theme-color-border-control-raised: #808a90;',
    '--gt-theme-space-9: 96px;',
    '--gt-theme-radius-pill: 999px;',
    '--gt-theme-stroke-accent-bar: 3px;',
    '--gt-theme-focus-ring-offset: 2px;',
    '--gt-theme-size-tab-bar: 64px;',
    '--gt-theme-layout-site-width: 1170px;',
    '--gt-theme-font-web-body: Inter, Arial, Helvetica, sans-serif;',
    '--gt-theme-type-h1-family: var(--gt-theme-font-web-heading);',
    '--gt-theme-type-h1-weight: 700;',
    '--gt-theme-type-h1-desktop-size: 36px;',
    '--gt-theme-type-h1-desktop-line: 44px;',
    '--gt-theme-type-overline-tracking-em: 0.08em;',
    '--gt-theme-type-display-web-size: clamp(30px, 9vw, 36px);',
    '--gt-theme-type-display-web-line: 1.15;',
  ])('enthält %s', (declaration) => {
    expect(css).toContain(`  ${declaration}\n`);
  });

  it('schreibt ausschließlich Variablen von theme unter :root', () => {
    expect(css).toMatch(/^\/\*.*\*\/\n:root \{\n( {2}--gt-theme-[a-z0-9-]+: [^\n]+;\n)+\}\n$/);
  });

  it('erzeugt jeden Variablennamen nur einmal', () => {
    const names = [...css.matchAll(/(--gt-[a-z0-9-]+):/g)].map((match) => match[1]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('gibt Schriftnamen der App, Schnitte und Schalter nicht aus', () => {
    expect(css).not.toMatch(/--gt-theme-(font-app|font-faces)/);
    expect(css).not.toContain('uppercase:');
    expect(css).not.toContain('-uppercase:');
  });
});
