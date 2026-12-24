/**
 * Ein sichtbarer Ring für alles, was per Tastatur den Fokus bekommt. Als
 * Stylesheet über das CSSOM, damit die CSP ohne 'unsafe-inline' auskommt.
 * Zeilen und Reiter setzen den Ring mit `dataSet={{ focus: 'inner' }}` nach innen.
 */
import { color, focusRing } from './theme.ts';

export function installFocusRing(): void {
  if (typeof document === 'undefined') return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    `:focus-visible{outline:${String(focusRing.width)}px solid ${color.focus};` +
      `outline-offset:${String(focusRing.offset)}px}` +
      `[data-focus="inner"]:focus-visible{outline-offset:-${String(focusRing.offset)}px}`,
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
