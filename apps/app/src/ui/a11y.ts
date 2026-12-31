/** Ansage, Fokus, Leertaste und reduzierte Bewegung an einer Stelle. */
import { type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, type ViewInstance } from 'react-native';

/** Was von den DOM-Elementen gebraucht wird, ohne die DOM-Typen einzubinden. */
interface LiveNode {
  textContent: string;
  setAttribute: (name: string, value: string) => void;
  style: { cssText: string };
}
interface LiveDocument {
  createElement: (tag: string) => LiveNode;
  body: { appendChild: (node: LiveNode) => void; contains: (node: LiveNode) => boolean };
}

let region: LiveNode | null = null;

/** Eine unsichtbare Live-Region für alles, was keine eigene hat. */
function announceOnWeb(message: string): void {
  const page = (globalThis as unknown as { document?: LiveDocument }).document;
  if (page === undefined) return;
  if (region === null || !page.body.contains(region)) {
    region = page.createElement('div');
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('data-testid', 'announcer');
    region.style.cssText =
      'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    page.body.appendChild(region);
  }
  const node = region;
  // Erst leeren: Nur eine Änderung wird angesagt, auch wenn der Text derselbe bleibt.
  node.textContent = '';
  setTimeout(() => {
    node.textContent = message;
  }, 100);
}

/** Meldung vorlesen, die sich nicht von selbst ansagt. */
export function announce(message: unknown, os: string = Platform.OS): void {
  if (typeof message !== 'string' || message === '') return;
  if (os === 'web') announceOnWeb(message);
  else AccessibilityInfo.announceForAccessibility(message);
}

/**
 * Für Texte mit `role="alert"` oder `aria-live`: Im Web liest die der Browser vor,
 * nur iOS und Android brauchen den Aufruf.
 */
export function useAnnounce(message: unknown): void {
  useEffect(() => {
    if (Platform.OS !== 'web') announce(message);
  }, [message]);
}

/** Fokus setzen: im Browser der Tastaturfokus, sonst der des Screenreaders. */
export function moveFocus(node: unknown): void {
  if (node === null || node === undefined) return;
  if (Platform.OS === 'web') (node as { focus?: () => void }).focus?.();
  else AccessibilityInfo.sendAccessibilityEvent(node as ViewInstance, 'focus');
}

/**
 * Merkt sich den Fokus vor einer Anfrage, die den Button sperrt. Schlägt sie
 * fehl, stellt der Aufruf ihn im Browser wieder her.
 */
export function rememberFocus(): () => void {
  const page = (globalThis as unknown as { document?: Page }).document;
  const origin = Platform.OS === 'web' ? (page?.activeElement ?? null) : null;
  return () => {
    // Erst wenn der Button wieder frei ist.
    setTimeout(() => origin?.focus(), 100);
  };
}

interface PageNode {
  focus: () => void;
  getClientRects: () => { length: number };
  setAttribute: (name: string, value: string) => void;
}
interface Page {
  body: unknown;
  activeElement: PageNode | null;
  querySelectorAll: (selector: string) => Iterable<PageNode>;
}

/** Bis dahin steht die Ansicht, zu der gewechselt wurde. */
const HEADING_DELAYS_MS = [100, 300, 700];

/**
 * Nach einem Wechsel der Ansicht, dessen Auslöser verschwunden ist: Im Browser
 * fiele der Fokus sonst auf die Seite. Am Gerät führt ihn das Betriebssystem.
 */
export function focusPageHeading(): void {
  const page = (globalThis as unknown as { document?: Page }).document;
  if (Platform.OS !== 'web' || page === undefined) return;
  const shown = (node: PageNode) => node.getClientRects().length > 0;
  for (const delay of HEADING_DELAYS_MS) {
    setTimeout(() => {
      const active = page.activeElement;
      // Wer schon woanders steht, bleibt dort.
      if (active !== null && active !== page.body && shown(active)) return;
      const heading = [...page.querySelectorAll('h1, [role="heading"][aria-level="1"]')]
        .filter(shown)
        .at(-1);
      heading?.setAttribute('tabindex', '-1');
      heading?.focus();
    }, delay);
  }
}

/**
 * Für den Auslöser einer Rückfrage: Schließt sie, bekommt er den Fokus zurück.
 * Die Referenz gehört an den Button, der die Rückfrage öffnet.
 */
export function useReturnFocus(open: boolean): RefObject<ViewInstance | null> {
  const trigger = useRef<ViewInstance>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) moveFocus(trigger.current);
    wasOpen.current = open;
  }, [open]);
  return trigger;
}

/**
 * React Native Web löst Kästchen, Auswahlknöpfe und Reiter nur mit Enter aus.
 * `onKeyUp`, weil Pressable `onKeyDown` selbst belegt.
 */
export function spaceKey(onPress: () => void): object {
  if (Platform.OS !== 'web') return {};
  return {
    // Sonst rollt die Leertaste zusätzlich die Seite.
    onKeyDownCapture: (event: { key: string; preventDefault: () => void }) => {
      if (event.key === ' ') event.preventDefault();
    },
    onKeyUp: (event: { key: string }) => {
      if (event.key === ' ') onPress();
    },
  };
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      listener?.remove();
    };
  }, []);
  return reduced;
}
