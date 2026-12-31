/**
 * Offline-Betrieb, wenn die Sitzung abläuft (#184): Pausieren behält die noch
 * nicht übertragenen Änderungen, Abmelden löscht sie, ein anderes Konto
 * bekommt einen leeren Speicher. Die Datenbank ist node:sqlite, Netz gibt es
 * keins, der Sync schlägt also fehl und lässt die Outbox, wie sie ist.
 */
import type { SyncChange } from '@gt/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pauseOffline, pendingChanges, startOffline, stopOffline } from './runtime.native.ts';
import { type SqlDatabase, SqliteStore } from './sqlite-store.ts';

// Alle Aufrufe von openDatabaseAsync bekommen dieselbe Datenbank, wie die
// Datei goldstein.db auf dem Gerät.
const geraet = vi.hoisted(() => ({ datenbank: null as SqlDatabase | null }));

vi.mock('expo-sqlite', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const datenbank: SqlDatabase = {
    execAsync: (source) => {
      db.exec(source);
      return Promise.resolve();
    },
    runAsync: (source, ...params) => Promise.resolve(db.prepare(source).run(...params)),
    getAllAsync: <T>(source: string, ...params: (string | number | null)[]) =>
      Promise.resolve(db.prepare(source).all(...params) as T[]),
    getFirstAsync: <T>(source: string, ...params: (string | number | null)[]) =>
      Promise.resolve((db.prepare(source).get(...params) as T | undefined) ?? null),
  };
  geraet.datenbank = datenbank;
  return { openDatabaseAsync: () => Promise.resolve(datenbank) };
});
vi.mock('expo-crypto', () => ({ getRandomBytes: (length: number) => new Uint8Array(length) }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock('../lib/api.ts', () => ({
  network: () => Promise.reject(new Error('Kein Netz im Test')),
  setLocalHandler: () => undefined,
}));

function datenbank(): SqlDatabase {
  if (geraet.datenbank === null) throw new Error('Datenbank noch nicht geöffnet');
  return geraet.datenbank;
}

/** Ein Workout, offline eingetragen: landet in der Outbox. */
async function offlineEintragen(userId: string, id: string): Promise<void> {
  const store = await SqliteStore.open(datenbank(), userId);
  const change: SyncChange = {
    type: 'workout',
    op: 'put',
    id,
    routineId: null,
    data: {
      name: 'Push',
      notes: '',
      startedAt: '2026-12-04T08:00:00.000Z',
      endedAt: null,
      exercises: [],
    },
  };
  await store.enqueue(change);
}

describe('Offline-Betrieb bei abgelaufener Sitzung', () => {
  afterEach(async () => {
    pauseOffline();
    await datenbank().execAsync(
      'DELETE FROM doc; DELETE FROM outbox; DELETE FROM meta; DELETE FROM cache;',
    );
  });

  it('behält offene Änderungen beim Pausieren, bis dasselbe Konto wieder angemeldet ist', async () => {
    await startOffline('anna', 'anna@example.org');
    await offlineEintragen('anna', 'w1');
    expect(await pendingChanges()).toBe(1);

    pauseOffline();
    expect(await pendingChanges()).toBe(0);

    await startOffline('anna', 'anna@example.org');
    expect(await pendingChanges()).toBe(1);
  });

  it('löscht beim Abmelden alle lokalen Daten', async () => {
    await startOffline('anna', 'anna@example.org');
    await offlineEintragen('anna', 'w1');

    await stopOffline();
    await startOffline('anna', 'anna@example.org');
    expect(await pendingChanges()).toBe(0);
  });

  it('gibt einem anderen Konto einen leeren Speicher', async () => {
    await startOffline('anna', 'anna@example.org');
    await offlineEintragen('anna', 'w1');

    pauseOffline();
    await startOffline('ben', 'ben@example.org');
    expect(await pendingChanges()).toBe(0);
  });
});
