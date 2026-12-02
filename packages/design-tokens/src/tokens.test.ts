import { describe, expect, it } from 'vitest';
import { toCss } from './css.ts';
import { breakpoint, color, layout, palette, typography } from './tokens.ts';

// Erwartete Werte aus docs/phase-0/live-analyse.md und dem Avada-Export.
// Schlägt ein Test fehl, hat jemand einen Wert geändert, der zur Live-Seite passen muss.
describe('Design-Tokens entsprechen der Live-Seite', () => {
  it('übernimmt die Avada-Palette unverändert', () => {
    expect(Object.values(palette)).toEqual([
      '#ffffff',
      '#ebeaea',
      '#999999',
      '#f9a22b',
      '#747474',
      '#25292b',
      '#1e2123',
      '#000000',
    ]);
  });

  it('nutzt Gold als Markenfarbe und den dunklen Seitenhintergrund', () => {
    expect(color.brand).toBe('#f9a22b');
    expect(color.background).toBe('#1e2123');
    expect(color.text).toBe('#999999');
    expect(color.heading).toBe('#ffffff');
  });

  it('übernimmt die Typografie der Überschriften und des Fließtexts', () => {
    expect(typography.h1).toMatchObject({ fontSize: '100px', fontWeight: 700, lineHeight: '1.2' });
    expect(typography.h2.fontSize).toBe('36px');
    expect(typography.h3.fontSize).toBe('22px');
    expect(typography.body).toMatchObject({ fontSize: '15px', lineHeight: '2' });
    expect(typography.body.fontFamily).toContain('Open Sans');
    expect(typography.label.textTransform).toBe('uppercase');
  });

  it('setzt die Navigation in Arial, wie Avada sie ohne eigene Schrift rendert', () => {
    expect(typography.nav.fontFamily.startsWith('Arial')).toBe(true);
  });

  it('übernimmt Inhaltsbreite und Breakpoints', () => {
    expect(layout.siteWidth).toBe('1170px');
    expect(breakpoint).toEqual({ content: 800, grid: 1099, header: 1100 });
  });
});

describe('CSS-Ausgabe', () => {
  const css = toCss();

  it('schreibt alle Variablen unter :root', () => {
    expect(css).toMatch(/^\/\*.*\*\/\n:root \{\n/);
    expect(css).toContain('--gt-color-brand: #f9a22b;');
    expect(css).toContain('--gt-type-h1-font-size: 100px;');
    expect(css).toContain('--gt-layout-site-width: 1170px;');
  });

  it('gibt Breakpoints nicht als Variablen aus', () => {
    expect(css).not.toContain('--gt-breakpoint');
  });

  it('erzeugt jeden Variablennamen nur einmal', () => {
    const names = [...css.matchAll(/(--gt-[a-z0-9-]+):/g)].map((match) => match[1]);
    expect(new Set(names).size).toBe(names.length);
  });
});
