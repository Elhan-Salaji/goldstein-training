/**
 * Reihung fürs Speichern (G-011): Es ist immer höchstens eine Anfrage unterwegs,
 * und nach ihr geht nur der neueste Stand raus. So kann keine ältere Speicherung
 * eine jüngere oder das Beenden überholen. Was noch nicht beim Server ist, liegt
 * zusätzlich in `backup` und übersteht ein Neuladen.
 */
export interface Backup<T> {
  read(): T | null;
  write(value: T): void;
  remove(): void;
}

export interface SaveQueue<T> {
  /** Neuen Stand vormerken. Gesendet wird erst mit `flush`. */
  set(value: T): void;
  /** Sendet, bis nichts mehr wartet. Scheitert mit dem Fehler von `send`. */
  flush(): Promise<void>;
  /** Stand, der noch nicht sicher beim Server ist. */
  unsent(): T | null;
  readonly pending: boolean;
  /** Erfüllt, sobald nichts mehr unterwegs ist. Sendet selbst nichts. */
  settle(): Promise<void>;
  /** Wartenden Stand samt Sicherung verwerfen; die Reihung bleibt nutzbar. */
  drop(): void;
  /** Nichts mehr senden; erfüllt, sobald nichts mehr unterwegs ist. */
  close(): Promise<void>;
  reopen(): void;
  /** Endgültig: auch die Sicherung löschen. */
  forget(): void;
}

export function createSaveQueue<T>(
  send: (value: T) => Promise<void>,
  backup: Backup<T>,
): SaveQueue<T> {
  let next: { value: T } | null = null;
  let running: Promise<void> | null = null;
  let closed = false;

  const drain = async () => {
    while (next !== null && !closed) {
      const item: { value: T } = next;
      await send(item.value);
      // Während des Sendens kam ein neuerer Stand: Er bleibt vorgemerkt.
      if (next === item) {
        next = null;
        backup.remove();
      }
    }
  };

  const settle = async () => {
    await running?.catch(() => undefined);
  };

  return {
    settle,
    drop() {
      next = null;
      backup.remove();
    },
    set(value) {
      next = { value };
      backup.write(value);
    },
    async flush() {
      while (next !== null && !closed) {
        running ??= drain().finally(() => {
          running = null;
        });
        await running;
      }
    },
    unsent: () => (next === null ? backup.read() : next.value),
    get pending() {
      return next !== null;
    },
    async close() {
      closed = true;
      await settle();
    },
    reopen() {
      closed = false;
    },
    forget() {
      closed = true;
      next = null;
      backup.remove();
    },
  };
}
