import type {
  Folder,
  ExerciseList,
  OverviewStats,
  RoutineDetail,
  RoutineSummary,
  WorkoutDetail,
  WorkoutFinishResult,
  WorkoutSummary,
} from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { ApiError, UNREACHABLE } from '../lib/errors.ts';
import { createLocalApi, type Network, NOT_LOCAL } from './local-api.ts';
import { MemoryStore } from './store.ts';
import { syncOnce } from './sync.ts';

const BANK = '0190a000-0000-7000-8000-000000000001';
const bankSummary = {
  id: BANK,
  name: 'Bankdrücken LH',
  exerciseType: 'weight_reps' as const,
  source: 'wger' as const,
  status: 'active' as const,
  own: false,
  category: null,
  primaryMuscles: [{ id: 4, name: 'Brust' }],
  secondaryMuscles: [{ id: 5, name: 'Trizeps' }],
  equipment: [],
  thumbnail: null,
  favorite: false,
};

function setup(online = true) {
  const store = new MemoryStore();
  const calls: string[] = [];
  const state = { online };
  const network: Network = <T>(method: string, path: string) => {
    calls.push(`${method} ${path}`);
    if (!state.online) return Promise.reject(new ApiError(0, UNREACHABLE));
    if (path.startsWith('/exercises')) {
      return Promise.resolve({ items: [bankSummary], total: 1 } as T);
    }
    return Promise.resolve({ fromNetwork: true } as T);
  };
  let next = 0;
  let changes = 0;
  const api = createLocalApi({
    store,
    network,
    newId: () => `0190a000-0000-7000-8000-${String((next += 1)).padStart(12, '0')}`,
    now: () => new Date('2026-12-04T09:00:00Z'),
    onChange: () => {
      changes += 1;
    },
  });
  const call = <T>(method: string, path: string, body?: unknown) =>
    api(method, path, body) as Promise<T>;
  return { store, call, calls, state, changes: () => changes };
}

describe('Lokale API', () => {
  it('Routine anlegen, daraus starten, loggen, abschließen – ganz ohne Netz', async () => {
    const { store, call, calls, changes } = setup(false);
    const routine = await call<RoutineDetail>('POST', '/routines', {
      name: 'Push',
      notes: '',
      folderId: null,
      exercises: [
        {
          exerciseId: BANK,
          supersetGroup: null,
          restSeconds: 90,
          notes: '',
          sets: [{ setType: 'normal', targetMetrics: { weight_kg: 80, reps: 5 } }],
        },
      ],
    });
    expect((await call<RoutineSummary[]>('GET', '/routines')).map((entry) => entry.id)).toEqual([
      routine.id,
    ]);

    const started = await call<WorkoutDetail>('POST', '/workouts', { routineId: routine.id });
    expect(started.exercises[0]?.sets).toEqual([
      expect.objectContaining({ metrics: { weight_kg: 80, reps: 5 }, completed: false }),
    ]);
    await expect(call('POST', '/workouts', {})).rejects.toMatchObject({ status: 409 });
    expect(
      (await call<{ workout: WorkoutDetail | null }>('GET', '/workouts/active')).workout?.id,
    ).toBe(started.id);

    await expect(call('POST', `/workouts/${started.id}/finish`)).rejects.toMatchObject({
      status: 409,
    });
    await call('PUT', `/workouts/${started.id}`, {
      name: 'Push',
      notes: '',
      startedAt: started.startedAt,
      endedAt: null,
      exercises: [
        {
          exerciseId: BANK,
          supersetGroup: null,
          restSeconds: 90,
          notes: '',
          sets: [{ setType: 'normal', metrics: { weight_kg: 82.5, reps: 5 }, completed: true }],
        },
      ],
    });
    const result = await call<WorkoutFinishResult>('POST', `/workouts/${started.id}/finish`);
    expect(result.workout.endedAt).toBe('2026-12-04T09:00:00.000Z');
    expect(result.newRecords.map((record) => record.type)).toContain('heaviest_weight');

    const list = await call<WorkoutSummary[]>('GET', '/workouts?limit=50');
    expect(list).toMatchObject([{ id: started.id, volumeKg: 412.5 }]);
    expect((await call<{ workout: null }>('GET', '/workouts/active')).workout).toBeNull();

    // Training lief komplett lokal, nichts ging ans Netz.
    expect(calls).toEqual([]);
    const outbox = await store.outbox(0, 10);
    expect(outbox.map((entry) => `${entry.change.type}:${entry.change.op}`)).toEqual([
      'routine:put',
      'workout:put',
    ]);
    expect(outbox[1]?.change).toMatchObject({
      routineId: routine.id,
      data: { endedAt: '2026-12-04T09:00:00.000Z' },
    });
    expect(changes()).toBe(4);
  });

  it('Werte vom letzten Mal für eine neu hinzugefügte Übung, ohne Netz (#141)', async () => {
    const { call, calls } = setup(false);
    const startedAt = '2026-12-01T08:00:00.000Z';
    const first = await call<WorkoutDetail>('POST', '/workouts', { startedAt });
    await call('PUT', `/workouts/${first.id}`, {
      name: 'Push',
      notes: '',
      startedAt,
      endedAt: null,
      exercises: [
        {
          exerciseId: BANK,
          supersetGroup: null,
          restSeconds: 90,
          notes: '',
          sets: [{ setType: 'normal', metrics: { weight_kg: 80, reps: 6 }, completed: true }],
        },
      ],
    });
    await call('POST', `/workouts/${first.id}/finish`);

    const second = await call<WorkoutDetail>('POST', '/workouts', {});
    expect(await call('GET', `/workouts/${second.id}/previous-sets?exerciseId=${BANK}`)).toEqual({
      exerciseId: BANK,
      sets: [{ setType: 'normal', metrics: { weight_kg: 80, reps: 6 } }],
    });
    expect(await call('GET', `/workouts/${second.id}/previous-sets?exerciseId=fremd`)).toEqual({
      exerciseId: 'fremd',
      sets: [],
    });
    await expect(
      call('GET', `/workouts/unbekannt/previous-sets?exerciseId=${BANK}`),
    ).rejects.toMatchObject({ status: 404 });
    expect(calls).toEqual([]);
  });

  it('Löschen legt ein delete in die Outbox, Unbekanntes gibt 404', async () => {
    const { store, call } = setup(false);
    const started = await call<WorkoutDetail>('POST', '/workouts', {});
    await call('DELETE', `/workouts/${started.id}`);
    expect(await store.get('workout', started.id)).toBeNull();
    expect((await store.outbox(0, 10)).map((entry) => entry.change.op)).toEqual(['delete']);
    await expect(call('GET', `/workouts/${started.id}`)).rejects.toMatchObject({ status: 404 });
  });

  it('Übungen: online gemerkt, offline aus dem Zwischenspeicher gesucht', async () => {
    const { call, state } = setup(true);
    expect((await call<ExerciseList>('GET', '/exercises?q=bank')).total).toBe(1);
    state.online = false;
    expect((await call<ExerciseList>('GET', '/exercises?q=BANK')).items[0]?.name).toBe(
      'Bankdrücken LH',
    );
    expect((await call<ExerciseList>('GET', '/exercises?q=kniebeuge')).items).toEqual([]);
    // Namen im Verlauf kommen jetzt aus dem Zwischenspeicher.
    const routine = await call<RoutineDetail>('POST', '/routines', {
      name: 'Push',
      notes: '',
      folderId: null,
      exercises: [
        { exerciseId: BANK, supersetGroup: null, restSeconds: null, notes: '', sets: [] },
      ],
    });
    expect(routine.exercises[0]?.name).toBe('Bankdrücken LH');
  });

  it('Übungen offline nach Muskelgruppe der primären Muskeln filtern (#142)', async () => {
    const { store, call, state } = setup(true);
    await call<ExerciseList>('GET', '/exercises');
    await store.setCached('master-data', {
      muscleGroups: [
        { id: 1, key: 'chest', name: 'Brust' },
        { id: 4, key: 'arms', name: 'Arme' },
      ],
      muscles: [
        { id: 4, name: 'Brust', nameLatin: 'Pectoralis major', isFront: true, groupId: 1 },
        { id: 5, name: 'Trizeps', nameLatin: 'Triceps brachii', isFront: false, groupId: 4 },
      ],
      equipment: [],
      categories: [],
      exerciseTypes: [],
    });
    state.online = false;
    const names = async (query: string) =>
      (await call<ExerciseList>('GET', `/exercises?${query}`)).items.map((entry) => entry.name);
    expect(await names('group=1')).toEqual(['Bankdrücken LH']);
    expect(await names('group=4')).toEqual([]);
    expect(await names('group=1&q=bank')).toEqual(['Bankdrücken LH']);
  });

  it('Statistik: online vom Server, offline lokal berechnet', async () => {
    const { call, state } = setup(true);
    expect(await call('GET', '/stats/overview?range=1m')).toEqual({ fromNetwork: true });
    state.online = false;
    expect(await call<OverviewStats>('GET', '/stats/overview?range=1m')).toMatchObject({
      workouts: 0,
      streakWeeks: 0,
    });
  });

  it('Ordner ohne Netz: anlegen, umbenennen, Routine verschieben, kopieren, löschen', async () => {
    const { store, call } = setup(false);
    await expect(call('POST', '/routine-folders', { name: '  ' })).rejects.toMatchObject({
      status: 400,
    });
    const legs = await call<Folder>('POST', '/routine-folders', { name: 'Beine', position: 2 });
    const upper = await call<Folder>('POST', '/routine-folders', { name: 'Oberkörper' });
    expect((await call<Folder[]>('GET', '/routine-folders')).map((entry) => entry.name)).toEqual([
      'Oberkörper',
      'Beine',
    ]);
    expect(
      await call('PATCH', `/routine-folders/${legs.id}`, { name: 'Unterkörper' }),
    ).toMatchObject({ name: 'Unterkörper', position: 2 });
    const routine = await call<RoutineDetail>('POST', '/routines', {
      name: 'Kniebeuge-Tag',
      notes: '',
      folderId: null,
      exercises: [],
    });
    await expect(
      call('PATCH', `/routines/${routine.id}/folder`, {
        folderId: '0190a000-0000-7000-8000-000000009999',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(
      await call<RoutineDetail>('PATCH', `/routines/${routine.id}/folder`, { folderId: legs.id }),
    ).toMatchObject({ folderId: legs.id });
    const copy = await call<RoutineDetail>('POST', `/routines/${routine.id}/copy`);
    expect(copy).toMatchObject({ name: 'Kniebeuge-Tag (Kopie)', folderId: legs.id });
    expect(copy.id).not.toBe(routine.id);

    // Löschen nimmt beide Routinen aus dem Ordner, wie der Server.
    await call('DELETE', `/routine-folders/${legs.id}`);
    expect(await store.get('folder', legs.id)).toBeNull();
    expect((await store.list('routine')).map((doc) => doc.folderId)).toEqual([null, null]);
    expect(await store.get('folder', upper.id)).not.toBeNull();
    const changes = (await store.outbox(0, 50)).map(
      (entry) => `${entry.change.type}:${entry.change.op}`,
    );
    expect(changes).toContain('folder:delete');
    expect(changes.filter((entry) => entry === 'routine:put')).toHaveLength(2);
  });

  it('andere Routen gehen ans Netz', async () => {
    const { call } = setup(true);
    expect(await call('GET', '/me')).toBe(NOT_LOCAL);
    expect(await call('POST', '/api/auth/sign-out', {})).toBe(NOT_LOCAL);
  });
});

describe('Lokale API vor dem ersten Abgleich', () => {
  const routine = {
    id: '0190a000-0000-7000-8000-0000000000aa',
    name: 'Beine',
    notes: '',
    folderId: null,
    assignedByTrainer: false,
    exercises: [],
    updatedAt: '2026-12-01T09:00:00.000Z',
  };

  /** Frisch angemeldet: leerer Speicher, der Server kennt schon eine Routine. */
  function fresh() {
    const store = new MemoryStore();
    const state = { online: true, syncs: 0 };
    const network: Network = <T>(method: string, path: string) =>
      state.online
        ? Promise.resolve({ fromNetwork: `${method} ${path}` } as T)
        : Promise.reject(new ApiError(0, UNREACHABLE));
    const firstSync = async () => {
      state.syncs += 1;
      if (!state.online) return;
      await syncOnce(store, {
        push: () => Promise.resolve({ results: [] }),
        pull: () =>
          Promise.resolve({
            folders: [],
            routines: [routine],
            workouts: [],
            deleted: [],
            next: 1,
            more: false,
          }),
      });
    };
    const api = createLocalApi({ store, network, newId: () => 'neu', firstSync });
    return { api, state };
  }

  it('meldet nicht „keine Routine“, sondern wartet den Abgleich ab', async () => {
    const { api, state } = fresh();
    const routines = (await api('GET', '/routines')) as RoutineSummary[];
    expect(routines.map((entry) => entry.name)).toEqual(['Beine']);
    await api('GET', '/routines');
    expect(state.syncs).toBe(1);
  });

  it('fragt das Netz, wenn der Abgleich nicht gelingt, und gibt nie leer zurück', async () => {
    const { api, state } = fresh();
    state.online = false;
    for (const path of ['/routines', '/workouts', '/workouts/active']) {
      expect(await api('GET', path)).toBe(NOT_LOCAL);
    }
    state.online = true;
    expect(await api('GET', '/routines')).toHaveLength(1);
  });
});
