/**
 * Schutz vor Mehrfachklicks bei zerstörenden Aktionen. Eine Rückfrage erscheint unter dem
 * Zeiger, und nach dem Bestätigen rückt anderes nach: Der zweite Klick eines Doppelklicks
 * darf dort nichts auslösen. Nur eine Mindestwartezeit, keine Frist für den Nutzer.
 */
export const PRESS_DELAY_MS = 500;

let confirmedAt = Number.NEGATIVE_INFINITY;

/** Nach einer angenommenen Bestätigung: Das Layout verschiebt sich gleich. */
export function noteConfirm(): void {
  confirmedAt = Date.now();
}

/** Ob seit der letzten Bestätigung und seit `shownAt` genug Zeit vergangen ist. */
export function pressAllowed(shownAt = Number.NEGATIVE_INFINITY): boolean {
  return Date.now() - Math.max(shownAt, confirmedAt) >= PRESS_DELAY_MS;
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
