/**
 * Schutz vor Mehrfachklicks bei zerstörenden Aktionen. Eine Rückfrage erscheint unter dem
 * Zeiger, und nach dem Bestätigen rückt anderes nach: Der zweite Klick eines Doppelklicks
 * darf dort nichts auslösen. Wer schnell hintereinander tippt, löst nie aus: Erst ein Druck
 * nach einer kurzen Pause zählt. Nur eine Wartezeit, keine Frist für den Nutzer.
 */
export const PRESS_DELAY_MS = 500;

/** Zeitpunkt der letzten Bestätigung oder des letzten abgewiesenen Drucks. */
let quietSince = Number.NEGATIVE_INFINITY;

/** Nach einer angenommenen Bestätigung: Das Layout verschiebt sich gleich. */
export function noteConfirm(): void {
  quietSince = Date.now();
}

/**
 * Ob dieser Druck zählt: Seit `shownAt`, seit der letzten Bestätigung und seit dem letzten
 * abgewiesenen Druck war Ruhe. Ein abgewiesener Druck startet die Wartezeit neu.
 */
export function pressAllowed(shownAt = Number.NEGATIVE_INFINITY): boolean {
  const now = Date.now();
  if (now - Math.max(shownAt, quietSince) >= PRESS_DELAY_MS) return true;
  quietSince = now;
  return false;
}

/** Ob der Tastendruck in ein Textfeld geht: Dort bleibt die Wiederholung erhalten. */
export function isTextEntry(target: unknown): boolean {
  const tag = (target as { tagName?: string } | null | undefined)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

/** Im Web: Eine gehaltene Taste (Enter, Leertaste) drückt keinen Button immer wieder. */
export function ignoreKeyRepeat(event: {
  key: string;
  repeat?: boolean;
  preventDefault: () => void;
}): void {
  if (event.repeat === true && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
  }
}
