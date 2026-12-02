import { tokens } from './tokens.ts';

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
  const lines = [...vars].map(([name, value]) => `  ${name}: ${value};`);
  return `/* Automatisch erzeugt aus packages/design-tokens/src/tokens.ts. Nicht von Hand ändern. */\n:root {\n${lines.join('\n')}\n}\n`;
}
