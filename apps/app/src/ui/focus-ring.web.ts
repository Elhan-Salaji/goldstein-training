/**
 * Ein sichtbarer Ring für alles, was per Tastatur den Fokus bekommt. Als
 * Stylesheet über das CSSOM, damit die CSP ohne 'unsafe-inline' auskommt.
 * Zeilen und Reiter setzen den Ring mit `dataSet={{ focus: 'inner' }}` nach innen.
 */
import { color, focusRing } from './theme.ts';

const RULES = [
  `:focus-visible{outline:${String(focusRing.width)}px solid ${color.focus};` +
    `outline-offset:${String(focusRing.offset)}px}`,
  `[data-focus="inner"]:focus-visible{outline-offset:-${String(focusRing.offset)}px}`,
];

/** Darf den Start nie verhindern: ohne Ring läuft die App, ohne Start nicht. */
export function installFocusRing(): void {
  if (typeof document === 'undefined') return;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(RULES.join(''));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {
    insertIntoStyleElement();
  }
}

/**
 * Für Browser ohne konstruierbare Stylesheets (Safari vor 16.4): Ein leeres
 * <style> erlaubt die CSP über seinen Hash (wie bei React Native Web), die
 * Regeln kommen danach per CSSOM hinein.
 */
function insertIntoStyleElement(): void {
  try {
    const style = document.createElement('style');
    document.head.appendChild(style);
    for (const rule of RULES) style.sheet?.insertRule(rule, style.sheet.cssRules.length);
  } catch {
    // Dann bleibt der Ring des Browsers.
  }
}
