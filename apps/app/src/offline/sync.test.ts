import type { SyncChange, SyncPull, SyncPushResult, SyncType } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { MemoryStore, type WorkoutDoc } from './store.ts';
import { hasSynced, syncOnce, type SyncTransport } from './sync.ts';

/** Server im Kleinen mit den Regeln der echten Sync-API: idempotent, Löschen gewinnt. */
class FakeServer {
  private seq = 0;
  readonly docs = new Map<
    string,
    { type: SyncType; doc: { id: string }; seq: number; deleted: boolean }
  >();
  reject = new Set<string>();

  push(changes: SyncChange[]): SyncPushResult {
    return {
      results: changes.map((change) => {
        const key = `${change.type}:${change.id}`;
        const current = this.docs.get(key);
        if (current?.deleted === true)
          return { type: change.type, id: change.id, status: 'deleted' };
        if (this.reject.has(change.id)) {
          return {
            type: change.type,
            id: change.id,
            status: 'conflict',
            error: 'Es läuft schon ein Workout.',
          };
        }
        this.seq += 1;
        if (change.op === 'delete') {
          if (current !== undefined)
            this.docs.set(key, { ...current, deleted: true, seq: this.seq });
          return { type: change.type, id: change.id, status: 'deleted' };
        }
        const doc = {
          id: change.id,
          ...change.data,
          ...('routineId' in change ? { routineId: change.routineId } : {}),
        };
        this.docs.set(key, { type: change.type, doc, seq: this.seq, deleted: false });
        return { type: change.type, id: change.id, status: 'ok' };
      }),
    };
  }

  pull(since: number, limit: number): SyncPull {
    const changed = [...this.docs.values()]
      .filter((entry) => entry.seq > since)
      .sort((a, b) => a.seq - b.seq);
    const page = changed.slice(0, limit);
    const of = (type: SyncType) =>
      page.filter((entry) => entry.type === type && !entry.deleted).map((entry) => entry.doc);
    return {
      folders: of('folder') as SyncPull['folders'],
      routines: of('routine') as SyncPull['routines'],
      workouts: of('workout') as SyncPull['workouts'],
      deleted: page
        .filter((entry) => entry.deleted)
        .map((entry) => ({ type: entry.type, id: entry.doc.id })),
      next: page.at(-1)?.seq ?? since,
      more: changed.length > page.length,
    };
  }
}

/** Verbindung zum Fake-Server, lässt sich in den Flugmodus schalten. */
const connect = (server: FakeServer) => {
  const state = { offline: false, loseResponse: false };
  const transport: SyncTransport = {
    push: (changes) => {
      if (state.offline) return Promise.reject(new Error('offline'));
      const result = server.push(changes);
      if (state.loseResponse) {
        state.loseResponse = false;
        return Promise.reject(new Error('Antwort verloren'));
      }
      return Promise.resolve(result);
    },
    pull: (since, limit) =>
      state.offline
        ? Promise.reject(new Error('offline'))
        : Promise.resolve(server.pull(since, limit)),
  };
  return { transport, state };
};

const workout = (id: string, name = 'Push'): WorkoutDoc => ({
  id,
  routineId: null,
  name,
  notes: '',
  startedAt: '2026-12-04T08:00:00.000Z',
  endedAt: null,
  exercises: [],
});
const put = (doc: WorkoutDoc): SyncChange => ({
  type: 'workout',
  op: 'put',
  id: doc.id,
  routineId: doc.routineId,
  data: {
    name: doc.name,
    notes: doc.notes,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    exercises: [],
  },
});
const save = async (store: MemoryStore, doc: WorkoutDoc) => {
  await store.put('workout', doc);
  await store.enqueue(put(doc));
};

describe('Offline-Sync', () => {
  it('Flugmodus: Änderung bleibt in der Outbox und geht später raus', async () => {
    const server = new FakeServer();
    const store = new MemoryStore();
    const { transport, state } = connect(server);
    state.offline = true;
    await save(store, workout('w1'));
    await expect(syncOnce(store, transport)).rejects.toThrow('offline');
    expect(await store.pending('workout', 'w1')).toBe(true);

    state.offline = false;
    const report = await syncOnce(store, transport);
    expect(report.pushed).toBe(1);
    expect(await store.pending('workout', 'w1')).toBe(false);
    expect(server.docs.has('workout:w1')).toBe(true);
  });

  it('doppelter Push nach verlorener Antwort legt nichts doppelt an', async () => {
    const server = new FakeServer();
    const store = new MemoryStore();
    const { transport, state } = connect(server);
    await save(store, workout('w1'));
    state.loseResponse = true;
    await expect(syncOnce(store, transport)).rejects.toThrow('Antwort verloren');
    await syncOnce(store, transport);
    expect([...server.docs.keys()]).toEqual(['workout:w1']);
    expect(await store.outbox(0, 10)).toEqual([]);
  });

  it('Gerät A löscht, Gerät B ändert offline: Löschen gewinnt auf beiden', async () => {
    const server = new FakeServer();
    const a = new MemoryStore();
    const b = new MemoryStore();
    const linkA = connect(server);
    const linkB = connect(server);
    await save(a, workout('w1'));
    await syncOnce(a, linkA.transport);
    await syncOnce(b, linkB.transport);
    expect(await b.get('workout', 'w1')).not.toBeNull();

    linkB.state.offline = true;
    await save(b, workout('w1', 'Push geändert'));
    await a.remove('workout', 'w1');
    await a.enqueue({ type: 'workout', op: 'delete', id: 'w1' });
    await syncOnce(a, linkA.transport);

    linkB.state.offline = false;
    await syncOnce(b, linkB.transport);
    expect(await b.get('workout', 'w1')).toBeNull();
    expect(await b.pending('workout', 'w1')).toBe(false);
  });

  it('eingehende Daten überschreiben keine offene lokale Änderung', async () => {
    const server = new FakeServer();
    const a = new MemoryStore();
    const b = new MemoryStore();
    const linkA = connect(server);
    const linkB = connect(server);
    await save(a, workout('w1', 'von A'));
    await syncOnce(a, linkA.transport);
    linkB.state.offline = true;
    await save(b, workout('w1', 'von B'));
    linkB.state.offline = false;
    // B schickt zuerst, dann holt es: Die eigene Fassung gewinnt (zuletzt beim Server).
    await syncOnce(b, linkB.transport);
    expect((await b.get('workout', 'w1'))?.name).toBe('von B');
    await syncOnce(a, linkA.transport);
    expect((await a.get('workout', 'w1'))?.name).toBe('von B');
  });

  it('Konflikt bleibt in der Outbox und wird gemeldet, ohne Daten zu verlieren', async () => {
    const server = new FakeServer();
    const store = new MemoryStore();
    const { transport } = connect(server);
    server.reject.add('w2');
    await save(store, workout('w2'));
    const report = await syncOnce(store, transport);
    expect(report.rejected).toEqual([
      { type: 'workout', id: 'w2', status: 'conflict', message: 'Es läuft schon ein Workout.' },
    ]);
    expect(await store.get('workout', 'w2')).not.toBeNull();
    expect(await store.pending('workout', 'w2')).toBe(true);

    server.reject.clear();
    expect((await syncOnce(store, transport)).pushed).toBe(1);
  });

  it('holt in Seiten und merkt sich den Stand', async () => {
    const server = new FakeServer();
    const writer = new MemoryStore();
    const { transport } = connect(server);
    for (let index = 0; index < 250; index += 1) await save(writer, workout(`w${String(index)}`));
    await syncOnce(writer, transport);
    const reader = new MemoryStore();
    const report = await syncOnce(reader, transport);
    expect(report.received).toBe(250);
    expect(await reader.getCursor()).toBe(250);
    expect((await syncOnce(reader, transport)).received).toBe(0);
  });
});

describe('Erster Abgleich', () => {
  it('gilt erst, wenn alle Seiten da sind', async () => {
    const server = new FakeServer();
    server.push(Array.from({ length: 150 }, (_, index) => put(workout(`w${String(index)}`))));
    const store = new MemoryStore();
    const { transport } = connect(server);
    let pages = 0;
    await expect(
      syncOnce(store, {
        ...transport,
        pull: (since, limit) =>
          (pages += 1) > 1 ? Promise.reject(new Error('offline')) : transport.pull(since, limit),
      }),
    ).rejects.toThrow('offline');
    expect(await store.getCursor()).toBeGreaterThan(0);
    expect(await hasSynced(store)).toBe(false);
    await syncOnce(store, transport);
    expect(await hasSynced(store)).toBe(true);
  });

  it('gilt auch für ein Konto ohne Daten und für Speicher aus früheren Fassungen', async () => {
    const empty = new MemoryStore();
    expect(await hasSynced(empty)).toBe(false);
    await syncOnce(empty, connect(new FakeServer()).transport);
    expect(await hasSynced(empty)).toBe(true);

    const old = new MemoryStore();
    await old.setCursor(7);
    expect(await hasSynced(old)).toBe(true);
  });
});
