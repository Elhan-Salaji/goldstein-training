/** Zustand einer Rückfrage zu einem Eintrag aus einer Liste. */
import { useState } from 'react';
import { useReturnFocus } from './a11y.ts';
import { noteConfirm } from './press-guard.ts';

export function useConfirm<T>(idOf: (item: T) => string) {
  const [target, setTarget] = useState<T | null>(null);
  // Jedes Antippen baut die Rückfrage neu auf: Sie holt sich Fokus und Bild auch dann,
  // wenn schon eine für einen anderen Eintrag offen ist.
  const [round, setRound] = useState(0);
  const [asked, setAsked] = useState('');
  const trigger = useReturnFocus(target !== null);
  return {
    target,
    round,
    trigger,
    /** Ob der Auslöser dieses Eintrags nach „Abbrechen“ den Fokus bekommt. */
    isAsked: (id: string) => id === asked,
    ask: (item: T) => {
      noteConfirm();
      setAsked(idOf(item));
      setTarget(item);
      setRound((current) => current + 1);
    },
    cancel: () => {
      noteConfirm();
      setTarget(null);
    },
    /** Nach dem Bestätigen: Der Auslöser verschwindet, der Aufrufer setzt den Fokus. */
    done: () => {
      setAsked('');
      setTarget(null);
    },
  };
}
