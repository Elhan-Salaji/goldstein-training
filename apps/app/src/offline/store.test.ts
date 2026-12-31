import type { SyncChange } from '@gt/contracts';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { SqliteStore, type SqlDatabase } from './sqlite-store.ts';
import { MemoryStore, type OfflineStore, type WorkoutDoc } from './store.ts';

/** node:sqlite mit der Schnittstelle von expo-sqlite. */
function nodeDatabase(): SqlDatabase {
  const db = new DatabaseSync(':memory:');
  return {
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
}

const doc = (id: string, name = 'Push'): WorkoutDoc => ({
  id,
  routineId: null,
  name,
  notes: '',
  startedAt: '2026-12-04T08:00:00.000Z',
  endedAt: null,
  exercises: [],
});
const change = (id: string, name = 'Push'): SyncChange => ({
  type: 'workout',
  op: 'put',
  id,
  routineId: null,
  data: { name, notes: '', startedAt: '2026-12-04T08:00:00.000Z', endedAt: null, exercises: [] },
});

describe.each([
  ['Speicher', () => Promise.resolve(new MemoryStore() as OfflineStore)],
  ['SQLite', () => SqliteStore.open(nodeDatabase(), 'anna') as Promise<OfflineStore>],
])('Lokaler Speicher (%s)', (_name, create) => {
  it('speichert, listet und entfernt Einheiten', async () => {
    const store = await create();
    await store.put('workout', doc('w1'));
    await store.put('workout', doc('w1', 'geändert'));
    await store.put('workout', doc('w2'));
    expect((await store.get('workout', 'w1'))?.name).toBe('geändert');
    expect((await store.ids('workout')).sort()).toEqual(['w1', 'w2']);
    expect(await store.list('routine')).toEqual([]);
    await store.remove('workout', 'w1');
    expect(await store.get('workout', 'w1')).toBeNull();
  });

  it('Outbox: ein Eintrag pro Einheit, neuere Änderung bekommt neue Nummer', async () => {
    const store = await create();
    await store.enqueue(change('w1', 'eins'));
    await store.enqueue(change('w2'));
    await store.enqueue(change('w1', 'zwei'));
    const entries = await store.outbox(0, 10);
    expect(entries.map((entry) => entry.change.id)).toEqual(['w2', 'w1']);
    expect(entries[1]?.change).toMatchObject({ data: { name: 'zwei' } });
    expect(await store.outbox(entries[0]?.seq ?? 0, 10)).toHaveLength(1);
  });

  it('bestätigt nur den Stand, der geschickt wurde', async () => {
    const store = await create();
    await store.enqueue(change('w1', 'eins'));
    const [sent] = await store.outbox(0, 10);
    // Während des Pushs ändert der Nutzer weiter.
    await store.enqueue(change('w1', 'zwei'));
    if (sent === undefined) throw new Error('Eintrag fehlt');
    await store.acknowledge(sent);
    expect(await store.pending('workout', 'w1')).toBe(true);
    const [left] = await store.outbox(0, 10);
    if (left === undefined) throw new Error('Eintrag fehlt');
    await store.acknowledge(left);
    expect(await store.pending('workout', 'w1')).toBe(false);
  });

  it('Zwischenspeicher mit Präfix', async () => {
    const store = await create();
    await store.setCached('exercise:a', { name: 'A' });
    await store.setCached('exercise:b', { name: 'B' });
    await store.setCached('master', { muscles: [] });
    expect(await store.getCached('exercise:a')).toEqual({ name: 'A' });
    expect(await store.getCached('fehlt')).toBeNull();
    expect(
      (await store.listCached<{ name: string }>('exercise:')).map((entry) => entry.name).sort(),
    ).toEqual(['A', 'B']);
  });

  it('merkt sich den Stand des letzten Pulls', async () => {
    const store = await create();
    expect(await store.getCursor()).toBe(0);
    await store.setCursor(42);
    expect(await store.getCursor()).toBe(42);
  });
});

describe('SQLite: anderer Nutzer', () => {
  it('leert die Daten, wenn sich jemand anderes anmeldet', async () => {
    const db = nodeDatabase();
    const anna = await SqliteStore.open(db, 'anna');
    await anna.put('workout', doc('w1'));
    await anna.enqueue(change('w1'));
    await anna.setCursor(7);
    expect(await (await SqliteStore.open(db, 'anna')).get('workout', 'w1')).not.toBeNull();
    const ben = await SqliteStore.open(db, 'ben');
    expect(await ben.ids('workout')).toEqual([]);
    expect(await ben.outbox(0, 10)).toEqual([]);
    expect(await ben.getCursor()).toBe(0);
  });
});

describe('SQLite: Löschen ohne Sitzung', () => {
  const filled = async () => {
    const db = nodeDatabase();
    const anna = await SqliteStore.open(db, 'anna');
    await anna.setOwnerEmail('Anna@example.org');
    await anna.enqueue(change('w1'));
    return { db, anna };
  };

  it('leert die Daten der gelöschten Adresse', async () => {
    const { db, anna } = await filled();
    await SqliteStore.clearFor(db, 'anna@example.org');
    expect(await anna.outbox(0, 10)).toEqual([]);
  });

  it('lässt die noch nicht übertragenen Daten eines anderen Kontos liegen', async () => {
    const { db, anna } = await filled();
    await SqliteStore.clearFor(db, 'ben@example.org');
    expect(await anna.outbox(0, 10)).toHaveLength(1);
  });
});
