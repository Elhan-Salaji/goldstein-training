/**
 * Lokaler Speicher in SQLite (iOS, Android). Die Datenbank-Schnittstelle ist
 * schmal gehalten, damit die Tests dieselbe Logik mit node:sqlite prüfen.
 *
 * Gehört die Datenbank einem anderen Nutzer als dem angemeldeten, wird sie
 * geleert: Auf einem geteilten Gerät sieht niemand die Workouts des anderen.
 */
import type { SyncChange, SyncType } from '@gt/contracts';
import type { DocByType, OfflineStore, OutboxEntry } from './store.ts';

/** Was der Speicher von expo-sqlite braucht. */
export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(source: string, ...params: (string | number | null)[]): Promise<T[]>;
  getFirstAsync<T>(source: string, ...params: (string | number | null)[]): Promise<T | null>;
}

const SCHEMA_VERSION = 1;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS doc (
    type TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (type, id)
  );
  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    id TEXT NOT NULL,
    change TEXT NOT NULL,
    UNIQUE (type, id)
  );
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export class SqliteStore implements OfflineStore {
  private constructor(private readonly db: SqlDatabase) {}

  /** Legt die Tabellen an und leert sie, wenn die Daten einem anderen Nutzer gehören. */
  static async open(db: SqlDatabase, userId: string): Promise<SqliteStore> {
    await db.execAsync(`PRAGMA journal_mode = WAL; ${SCHEMA}`);
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if ((version?.user_version ?? 0) < SCHEMA_VERSION) {
      await db.execAsync(`PRAGMA user_version = ${String(SCHEMA_VERSION)}`);
    }
    const store = new SqliteStore(db);
    const owner = await store.meta('user');
    if (owner !== null && owner !== userId) await store.clear();
    await store.setMeta('user', userId);
    return store;
  }

  /** Adresse des Eigentümers, damit „Konto löschen“ ohne Sitzung nichts Fremdes trifft. */
  async setOwnerEmail(email: string): Promise<void> {
    await this.setMeta('email', email.toLowerCase());
  }

  /** Nach einer Löschung ohne Sitzung: leeren, außer die Daten gehören einer anderen Adresse. */
  static async clearFor(db: SqlDatabase, email: string): Promise<void> {
    await db.execAsync(SCHEMA);
    const store = new SqliteStore(db);
    const owner = await store.meta('email');
    if (owner === null || owner === email.toLowerCase()) await store.clear();
  }

  /** Alles löschen, z. B. beim Abmelden. */
  async clear(): Promise<void> {
    await this.db.execAsync(
      'DELETE FROM doc; DELETE FROM outbox; DELETE FROM meta; DELETE FROM cache;',
    );
  }

  private async meta(key: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ value: string }>(
      'SELECT value FROM meta WHERE key = ?',
      key,
    );
    return row?.value ?? null;
  }

  private async setMeta(key: string, value: string): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }

  async get<T extends SyncType>(type: T, id: string): Promise<DocByType[T] | null> {
    const row = await this.db.getFirstAsync<{ data: string }>(
      'SELECT data FROM doc WHERE type = ? AND id = ?',
      type,
      id,
    );
    return row === null ? null : (JSON.parse(row.data) as DocByType[T]);
  }

  async list<T extends SyncType>(type: T): Promise<DocByType[T][]> {
    const rows = await this.db.getAllAsync<{ data: string }>(
      'SELECT data FROM doc WHERE type = ?',
      type,
    );
    return rows.map((row) => JSON.parse(row.data) as DocByType[T]);
  }

  async put<T extends SyncType>(type: T, doc: DocByType[T]): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO doc (type, id, data) VALUES (?, ?, ?) ON CONFLICT (type, id) DO UPDATE SET data = excluded.data',
      type,
      doc.id,
      JSON.stringify(doc),
    );
  }

  async remove(type: SyncType, id: string): Promise<void> {
    await this.db.runAsync('DELETE FROM doc WHERE type = ? AND id = ?', type, id);
  }

  async ids(type: SyncType): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ id: string }>(
      'SELECT id FROM doc WHERE type = ?',
      type,
    );
    return rows.map((row) => row.id);
  }

  async enqueue(change: SyncChange): Promise<void> {
    // Löschen und neu einfügen gibt der Änderung eine neue, höhere Nummer.
    await this.db.runAsync('DELETE FROM outbox WHERE type = ? AND id = ?', change.type, change.id);
    await this.db.runAsync(
      'INSERT INTO outbox (type, id, change) VALUES (?, ?, ?)',
      change.type,
      change.id,
      JSON.stringify(change),
    );
  }

  async outbox(afterSeq: number, limit: number): Promise<OutboxEntry[]> {
    const rows = await this.db.getAllAsync<{ seq: number; change: string }>(
      'SELECT seq, change FROM outbox WHERE seq > ? ORDER BY seq LIMIT ?',
      afterSeq,
      limit,
    );
    return rows.map((row) => ({ seq: row.seq, change: JSON.parse(row.change) as SyncChange }));
  }

  async acknowledge(entry: OutboxEntry): Promise<void> {
    await this.db.runAsync('DELETE FROM outbox WHERE seq = ?', entry.seq);
  }

  async pending(type: SyncType, id: string): Promise<boolean> {
    const row = await this.db.getFirstAsync<{ n: number }>(
      'SELECT count(*) AS n FROM outbox WHERE type = ? AND id = ?',
      type,
      id,
    );
    return (row?.n ?? 0) > 0;
  }

  async getCursor(): Promise<number> {
    return Number((await this.meta('cursor')) ?? 0);
  }

  async setCursor(value: number): Promise<void> {
    await this.setMeta('cursor', String(value));
  }

  async getCached<T>(key: string): Promise<T | null> {
    const row = await this.db.getFirstAsync<{ value: string }>(
      'SELECT value FROM cache WHERE key = ?',
      key,
    );
    return row === null ? null : (JSON.parse(row.value) as T);
  }

  async setCached(key: string, value: unknown): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO cache (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value),
    );
  }

  async listCached<T>(prefix: string): Promise<T[]> {
    // Präfix ohne Platzhalter: substr statt LIKE, damit _ und % nichts bedeuten.
    const rows = await this.db.getAllAsync<{ value: string }>(
      'SELECT value FROM cache WHERE substr(key, 1, ?) = ?',
      prefix.length,
      prefix,
    );
    return rows.map((row) => JSON.parse(row.value) as T);
  }
}
