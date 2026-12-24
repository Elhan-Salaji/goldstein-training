/** Ansage, Fokus, Leertaste und reduzierte Bewegung an einer Stelle. */
import { type RefObject, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, type ViewInstance } from 'react-native';

/**
 * Meldung unter iOS und Android vorlesen. Im Web übernehmen das `role="alert"`
 * und `aria-live`, ein Aufruf hier würde dort doppelt ansagen.
 */
export function announce(message: unknown, os: string = Platform.OS): void {
  if (os === 'web' || typeof message !== 'string' || message === '') return;
  AccessibilityInfo.announceForAccessibility(message);
}

export function useAnnounce(message: unknown): void {
  useEffect(() => {
    announce(message);
  }, [message]);
}

/** Fokus setzen: im Browser der Tastaturfokus, sonst der des Screenreaders. */
export function moveFocus(node: unknown): void {
  if (node === null || node === undefined) return;
  if (Platform.OS === 'web') (node as { focus?: () => void }).focus?.();
  else AccessibilityInfo.sendAccessibilityEvent(node as ViewInstance, 'focus');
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
