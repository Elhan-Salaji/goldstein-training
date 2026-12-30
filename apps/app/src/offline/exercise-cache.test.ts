/** Übungen, die der Nutzer selbst nicht sieht (Trainer, gelöschtes Konto, #292). */
import type { ExerciseList, ExerciseSummary, RoutineDetail, WorkoutDetail } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../lib/errors.ts';
import { cacheReferencedExercises, loadUnknownExercises } from './exercise-cache.ts';
import { createLocalApi, EXERCISE_NOT_LOADED, type Network } from './local-api.ts';
import { rejectionNotice } from './rejected.ts';
import { MemoryStore } from './store.ts';

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const PLANK = id(1);
const ROUTINE = id(500);

const plank: ExerciseSummary = {
  id: PLANK,
  name: 'Plank vom Trainer',
  exerciseType: 'duration',
  source: 'user',
  status: 'hidden',
  own: false,
  category: null,
  primaryMuscles: [],
  secondaryMuscles: [],
  equipment: [],
  thumbnail: null,
  favorite: false,
};

async function setup() {
  const store = new MemoryStore();
  const state = { online: true };
  const calls: string[] = [];
  const network: Network = <T>(method: string, path: string) => {
    calls.push(`${method} ${path}`);
    if (!state.online) return Promise.reject(new ApiError(0, 'Die API ist nicht erreichbar.'));
    const list: ExerciseList = path.includes(PLANK)
      ? { items: [plank], total: 1 }
      : { items: [], total: 0 };
    return Promise.resolve(list as T);
  };
  await store.put('routine', {
    id: ROUTINE,
    name: 'Rumpf',
    notes: '',
    folderId: null,
    assignedByTrainer: true,
    exercises: [
      {
        exerciseId: PLANK,
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        sets: [{ setType: 'normal', targetMetrics: { duration_s: 60 } }],
      },
    ],
  });
  const api = createLocalApi({ store, network, newId: () => id(900) });
  const call = <T>(method: string, path: string, body?: unknown) =>
    api(method, path, body) as Promise<T>;
  return { store, network, state, calls, call };
}

describe('Unsichtbare Übungen offline', () => {
  it('holt Name und Typ beim Öffnen und merkt sie sich für später ohne Netz', async () => {
    const { call, state } = await setup();
    const routine = await call<RoutineDetail>('GET', `/routines/${ROUTINE}`);
    expect(routine.exercises[0]).toMatchObject({
      name: 'Plank vom Trainer',
      exerciseType: 'duration',
    });
    state.online = false;
    const started = await call<WorkoutDetail>('POST', '/workouts', { routineId: ROUTINE });
    expect(started.exercises[0]?.exerciseType).toBe('duration');
  });

  it('rät den Typ nicht: ohne Netz und ohne Bestand weder Start noch Eingabemaske', async () => {
    const { call, state, store } = await setup();
    state.online = false;
    await expect(call('POST', '/workouts', { routineId: ROUTINE })).rejects.toThrow(
      EXERCISE_NOT_LOADED,
    );
    expect(await store.list('workout')).toEqual([]);
    expect(await store.outbox(0, 10)).toEqual([]);
    await expect(call('GET', `/routines/${ROUTINE}`)).rejects.toThrow(EXERCISE_NOT_LOADED);
  });

  it('zeigt sie weder in der Liste noch in der Auswahl', async () => {
    const { store, network, state, call } = await setup();
    await cacheReferencedExercises(store, network);
    state.online = false;
    expect(await call<ExerciseList>('GET', '/exercises?q=Plank')).toEqual({ items: [], total: 0 });
  });

  it('fragt in Paketen zu höchstens 100 und nur Unbekanntes', async () => {
    const { store, network, calls } = await setup();
    await loadUnknownExercises(
      store,
      network,
      Array.from({ length: 150 }, (_, n) => id(n + 1)),
    );
    const sizes = () =>
      calls.map((entry) => entry.split('ids=')[1]?.split('&')[0]?.split(',').length);
    expect(sizes()).toEqual([100, 50]);
    calls.length = 0;
    await loadUnknownExercises(store, network, [PLANK]);
    expect(calls).toEqual([]);
  });

  it('meldet abgelehnte Einheiten einmal, Konflikte gar nicht', async () => {
    const { store } = await setup();
    const seen = new Set<string>();
    const rejected = [
      { type: 'routine' as const, id: ROUTINE, status: 'invalid' as const, message: 'Falsch.' },
      { type: 'workout' as const, id: id(7), status: 'conflict' as const, message: '' },
    ];
    const notice = await rejectionNotice(store, rejected, seen);
    expect(notice).toContain('Routine „Rumpf“ (Falsch.)');
    expect(notice).toContain('bleibt auf diesem Gerät');
    expect(await rejectionNotice(store, rejected, seen)).toBeNull();
  });
});
