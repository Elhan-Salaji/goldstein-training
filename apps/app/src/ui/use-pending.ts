/**
 * Je Schlüssel höchstens eine Anfrage zur selben Zeit: Ein Doppeltipp sendet
 * nur einmal. Die Sperre greift sofort, nicht erst mit dem nächsten Rendern.
 */
import { useCallback, useRef, useState } from 'react';

export function usePending() {
  const running = useRef(new Set<string>());
  const [pending, setPending] = useState<readonly string[]>([]);
  /** `action` behandelt ihre Fehler selbst. */
  const run = useCallback((key: string, action: () => Promise<unknown>) => {
    if (running.current.has(key)) return;
    running.current.add(key);
    setPending([...running.current]);
    void action().finally(() => {
      running.current.delete(key);
      setPending([...running.current]);
    });
  }, []);
  return { isPending: (key: string) => pending.includes(key), run };
}
