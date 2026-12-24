import { theme, tokens } from './tokens.ts';

/** Wandelt camelCase in kebab-case um: fontSize -> font-size. */
function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
}

/**
 * Flacht ein Token-Objekt zu CSS-Variablen ab. Arrays (Schriftschnitte) und
 * Zahlen ohne Einheit (Breakpoints) gehören nicht in Variablen, Breakpoints
 * funktionieren in Media Queries ohnehin nicht als var().
 */
function flatten(prefix: string, value: unknown, out: Map<string, string>): void {
  if (typeof value === 'string') {
    out.set(`--gt-${prefix}`, value);
    return;
  }
  if (typeof value === 'number' && !prefix.startsWith('breakpoint')) {
    out.set(`--gt-${prefix}`, String(value));
    return;
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(`${prefix}-${kebab(key)}`, child, out);
    }
  }
}

/**
 * Wie flatten, aber für theme: Dort stehen Maße als Zahlen und bekommen px.
 * Ausnahmen sind das Schriftgewicht und die Laufweite in em.
 */
function flattenTheme(prefix: string, value: unknown, out: Map<string, string>): void {
  if (typeof value === 'string') {
    out.set(`--gt-${prefix}`, value);
  } else if (typeof value === 'number') {
    const unit = prefix.endsWith('-weight') ? '' : prefix.endsWith('-tracking-em') ? 'em' : 'px';
    out.set(`--gt-${prefix}`, `${value}${unit}`);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flattenTheme(`${prefix}-${kebab(key)}`, child, out);
    }
  }
}

/** Erzeugt den Inhalt von tokens.css mit allen Variablen unter :root. */
export function toCss(): string {
  const vars = new Map<string, string>();
  const { palette, color, fontFamily, typography, button, input, layout, radius } = tokens;
  for (const [group, value] of Object.entries({
    palette,
    color,
    font: fontFamily,
    type: typography,
    button,
    input,
    layout,
    radius,
  })) {
    flatten(group, value, vars);
  }
  // Die Schriftnamen der App und die Liste der Schnitte braucht kein Stylesheet.
  const { color: themeColor, space, stroke, focusRing, size, type } = theme;
  const { webHeading, webBody } = theme.font;
  const styles = Object.entries(type).map(([name, style]) => [
    name,
    { ...style, family: `var(--gt-theme-font-web-${style.family})` },
  ]);
  for (const [group, value] of Object.entries({
    color: themeColor,
    space,
    radius: theme.radius,
    stroke,
    focusRing,
    size,
    layout: theme.layout,
    font: { webHeading, webBody },
    type: Object.fromEntries(styles),
  })) {
    flattenTheme(`theme-${kebab(group)}`, value, vars);
  }
  const lines = [...vars].map(([name, value]) => `  ${name}: ${value};`);
  return `/* Automatisch erzeugt aus packages/design-tokens/src/tokens.ts. Nicht von Hand ändern. */\n:root {\n${lines.join('\n')}\n}\n`;
}
