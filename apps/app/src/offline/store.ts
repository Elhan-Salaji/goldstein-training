/**
 * Lokaler Speicher der Handy-App (ADR 0008, #84). Gespeichert werden ganze
 * Einheiten in der Form des Sync-Vertrags, dazu eine Outbox mit den noch
 * nicht übertragenen Änderungen und der Stand des letzten Pulls.
 */
import type { SyncChange, SyncPull, SyncType } from '@gt/contracts';

export type FolderDoc = SyncPull['folders'][number];
export type RoutineDoc = SyncPull['routines'][number];
export type WorkoutDoc = SyncPull['workouts'][number];

export interface DocByType {
  folder: FolderDoc;
  routine: RoutineDoc;
  workout: WorkoutDoc;
}

export interface OutboxEntry {
  /** Reihenfolge der Änderungen. */
  seq: number;
  change: SyncChange;
}

/**
 * Höchstens ein offener Eintrag pro Einheit: Eine neue Änderung ersetzt die
 * alte, denn der Push schickt ohnehin die ganze Einheit.
 */
export interface OfflineStore {
  get<T extends SyncType>(type: T, id: string): Promise<DocByType[T] | null>;
  list<T extends SyncType>(type: T): Promise<DocByType[T][]>;
  put<T extends SyncType>(type: T, doc: DocByType[T]): Promise<void>;
  remove(type: SyncType, id: string): Promise<void>;
  /** Alle IDs eines Typs, für den Abgleich nach einem vollen Pull. */
  ids(type: SyncType): Promise<string[]>;

  enqueue(change: SyncChange): Promise<void>;
  /** Offene Einträge nach afterSeq, älteste zuerst. */
  outbox(afterSeq: number, limit: number): Promise<OutboxEntry[]>;
  /** Entfernt den Eintrag nur, wenn seitdem keine neuere Änderung kam. */
  acknowledge(entry: OutboxEntry): Promise<void>;
  pending(type: SyncType, id: string): Promise<boolean>;

  getCursor(): Promise<number>;
  setCursor(value: number): Promise<void>;

  /** Zwischenspeicher für Daten, die nicht synchronisiert werden (Übungen, Stammdaten). */
  getCached<T>(key: string): Promise<T | null>;
  setCached(key: string, value: unknown): Promise<void>;
  /** Alle Einträge, deren Schlüssel mit prefix beginnt. */
  listCached<T>(prefix: string): Promise<T[]>;
}

/** Für Tests und als Vorlage: alles im Speicher. */
export class MemoryStore implements OfflineStore {
  private readonly docs = new Map<string, unknown>();
  private readonly queue = new Map<string, OutboxEntry>();
  private readonly cache = new Map<string, unknown>();
  private seq = 0;
  private cursor = 0;

  private static key(type: SyncType, id: string): string {
    return `${type}:${id}`;
  }

  get<T extends SyncType>(type: T, id: string): Promise<DocByType[T] | null> {
    return Promise.resolve(
      (this.docs.get(MemoryStore.key(type, id)) as DocByType[T] | undefined) ?? null,
    );
  }

  list<T extends SyncType>(type: T): Promise<DocByType[T][]> {
    return Promise.resolve(
      [...this.docs.entries()]
        .filter(([key]) => key.startsWith(`${type}:`))
        .map(([, doc]) => doc as DocByType[T]),
    );
  }

  put<T extends SyncType>(type: T, doc: DocByType[T]): Promise<void> {
    this.docs.set(MemoryStore.key(type, doc.id), structuredClone(doc));
    return Promise.resolve();
  }

  remove(type: SyncType, id: string): Promise<void> {
    this.docs.delete(MemoryStore.key(type, id));
    return Promise.resolve();
  }

  ids(type: SyncType): Promise<string[]> {
    return Promise.resolve(
      [...this.docs.keys()]
        .filter((key) => key.startsWith(`${type}:`))
        .map((key) => key.slice(type.length + 1)),
    );
  }

  enqueue(change: SyncChange): Promise<void> {
    this.seq += 1;
    this.queue.set(MemoryStore.key(change.type, change.id), {
      seq: this.seq,
      change: structuredClone(change),
    });
    return Promise.resolve();
  }

  outbox(afterSeq: number, limit: number): Promise<OutboxEntry[]> {
    return Promise.resolve(
      [...this.queue.values()]
        .filter((entry) => entry.seq > afterSeq)
        .sort((a, b) => a.seq - b.seq)
        .slice(0, limit),
    );
  }

  acknowledge(entry: OutboxEntry): Promise<void> {
    const key = MemoryStore.key(entry.change.type, entry.change.id);
    if (this.queue.get(key)?.seq === entry.seq) this.queue.delete(key);
    return Promise.resolve();
  }

  pending(type: SyncType, id: string): Promise<boolean> {
    return Promise.resolve(this.queue.has(MemoryStore.key(type, id)));
  }

  getCursor(): Promise<number> {
    return Promise.resolve(this.cursor);
  }

  setCursor(value: number): Promise<void> {
    this.cursor = value;
    return Promise.resolve();
  }

  getCached<T>(key: string): Promise<T | null> {
    return Promise.resolve((this.cache.get(key) as T | undefined) ?? null);
  }

  setCached(key: string, value: unknown): Promise<void> {
    this.cache.set(key, structuredClone(value));
    return Promise.resolve();
  }

  listCached<T>(prefix: string): Promise<T[]> {
    return Promise.resolve(
      [...this.cache.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => value as T),
    );
  }
}
