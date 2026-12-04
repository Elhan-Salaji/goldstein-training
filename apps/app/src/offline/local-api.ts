/**
 * Lokale API der Handy-App (ADR 0008, #84). Beantwortet die Trainings-Routen
 * aus dem lokalen Speicher und legt Änderungen in die Outbox, damit Routinen,
 * Workout-Logging und Verlauf ohne Netz funktionieren. Statistiken, Übungen
 * und Stammdaten kommen zuerst aus dem Netz und ohne Netz aus dem
 * Zwischenspeicher.
 *
 * Die Antworten haben dieselbe Form wie die der API, die Screens merken
 * keinen Unterschied.
 */
import type {
  ExerciseDetail,
  ExerciseList,
  ExerciseStats,
  ExerciseSummary,
  MasterData,
  RoutineInput,
  StatRange,
  SyncChange,
  WorkoutInput,
  WorkoutStart,
} from '@gt/contracts';
import { recordHistory, type LoggedSet } from '@gt/domain';
import { berlinDay } from '../lib/format.ts';
import { ApiError } from '../lib/errors.ts';
import type { OfflineStore, RoutineDoc, WorkoutDoc } from './store.ts';
import {
  activeWorkout,
  calendarOf,
  type ExerciseInfo,
  listWorkouts,
  overviewOffline,
  routineDetail,
  routineSummary,
  sortRoutines,
  workoutDetail,
} from './views.ts';

export type Network = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export interface LocalApiOptions {
  store: OfflineStore;
  network: Network;
  newId: () => string;
  now?: () => Date;
  /** Nach jeder lokalen Änderung, z. B. um zu synchronisieren. */
  onChange?: () => void;
}

/** Keine Antwort aus dem lokalen Speicher: Die Anfrage geht ans Netz. */
export const NOT_LOCAL = Symbol('nicht lokal');

const NOT_FOUND = new ApiError(404, 'Nicht gefunden.');
const offline = (error: unknown) => error instanceof ApiError && error.status === 0;

const workoutChange = (doc: WorkoutDoc): SyncChange => ({
  type: 'workout',
  op: 'put',
  id: doc.id,
  routineId: doc.routineId,
  data: {
    name: doc.name,
    notes: doc.notes,
    startedAt: doc.startedAt,
    endedAt: doc.endedAt,
    exercises: doc.exercises,
  },
});

const routineChange = (doc: RoutineDoc): SyncChange => ({
  type: 'routine',
  op: 'put',
  id: doc.id,
  data: { name: doc.name, notes: doc.notes, folderId: doc.folderId, exercises: doc.exercises },
});

export function createLocalApi({
  store,
  network,
  newId,
  now = () => new Date(),
  onChange = () => undefined,
}: LocalApiOptions) {
  const lookup = async () => {
    const cached = await store.listCached<ExerciseInfo>('exercise:');
    const byId = new Map(cached.map((entry) => [entry.id, entry]));
    return (id: string) => byId.get(id);
  };

  /** Nur die Felder der Liste: Details (Anleitung, Bilder) brauchen offline zu viel Platz. */
  const remember = async (items: ExerciseSummary[]) => {
    for (const item of items) {
      const summary: ExerciseSummary = {
        id: item.id,
        name: item.name,
        exerciseType: item.exerciseType,
        source: item.source,
        status: item.status,
        own: item.own,
        category: item.category,
        primaryMuscles: item.primaryMuscles,
        equipment: item.equipment,
        thumbnail: item.thumbnail,
      };
      await store.setCached(`exercise:${item.id}`, summary);
    }
  };

  const saveWorkout = async (doc: WorkoutDoc) => {
    await store.put('workout', doc);
    await store.enqueue(workoutChange(doc));
    onChange();
  };

  const saveRoutineDoc = async (doc: RoutineDoc) => {
    await store.put('routine', doc);
    await store.enqueue(routineChange(doc));
    onChange();
  };

  const workouts = () => store.list('workout');

  async function startWorkout(input: WorkoutStart) {
    const all = await workouts();
    if (activeWorkout(all) !== undefined) {
      throw new ApiError(409, 'Es läuft schon ein Workout.');
    }
    const routine = input.routineId === null ? null : await store.get('routine', input.routineId);
    if (input.routineId !== null && routine === null) {
      throw new ApiError(400, 'Routine nicht gefunden.', [
        { field: 'routineId', message: 'Routine nicht gefunden.' },
      ]);
    }
    const doc: WorkoutDoc = {
      id: input.id ?? newId(),
      routineId: routine?.id ?? null,
      name: input.name ?? routine?.name ?? 'Freies Training',
      notes: '',
      startedAt: input.startedAt ?? now().toISOString(),
      endedAt: null,
      // Zielwerte der Routine werden zu Vorschlägen, abgehakt ist noch nichts.
      exercises: (routine?.exercises ?? []).map((entry) => ({
        exerciseId: entry.exerciseId,
        supersetGroup: entry.supersetGroup,
        restSeconds: entry.restSeconds,
        notes: entry.notes,
        sets: entry.sets.map((set) => ({
          setType: set.setType,
          metrics: set.targetMetrics,
          completed: false,
        })),
      })),
    };
    await saveWorkout(doc);
    return workoutDetail(doc, [...all, doc], await lookup());
  }

  async function replaceWorkout(id: string, input: WorkoutInput) {
    const current = await store.get('workout', id);
    if (current === null) throw NOT_FOUND;
    const doc: WorkoutDoc = {
      ...current,
      name: input.name,
      notes: input.notes,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      exercises: input.exercises,
    };
    await saveWorkout(doc);
    return workoutDetail(doc, await workouts(), await lookup());
  }

  async function finishWorkout(id: string) {
    const current = await store.get('workout', id);
    if (current === null) throw NOT_FOUND;
    if (current.endedAt === null) {
      const anyDone = current.exercises.some((entry) => entry.sets.some((set) => set.completed));
      if (!anyDone) {
        throw new ApiError(409, 'Hake mindestens einen Satz ab, bevor du das Workout beendest.');
      }
      const doc: WorkoutDoc = { ...current, endedAt: now().toISOString() };
      await saveWorkout(doc);
    }
    const detail = workoutDetail(
      (await store.get('workout', id)) ?? current,
      await workouts(),
      await lookup(),
    );
    // Meilensteine prüft der Server beim Sync, offline gibt es keine Meldung.
    return { workout: detail, newRecords: detail.records, newMilestones: [] };
  }

  async function remove(type: 'workout' | 'routine', id: string) {
    if ((await store.get(type, id)) === null) throw NOT_FOUND;
    await store.remove(type, id);
    await store.enqueue({ type, op: 'delete', id });
    onChange();
    return undefined;
  }

  async function saveRoutine(id: string, input: RoutineInput, existing: RoutineDoc | null) {
    const doc: RoutineDoc = {
      id,
      name: input.name,
      notes: input.notes,
      folderId: input.folderId,
      assignedByTrainer: existing?.assignedByTrainer ?? false,
      exercises: input.exercises,
    };
    await saveRoutineDoc(doc);
    return routineDetail(doc, await lookup());
  }

  /** Bestwerte und letzte Einheiten einer Übung ohne Netz. */
  async function exerciseStatsOffline(exerciseId: string): Promise<ExerciseStats> {
    const find = await lookup();
    const exercise = find(exerciseId);
    const done = (await workouts())
      .filter((doc) => doc.endedAt !== null)
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
    const withExercise = done.flatMap((doc) => {
      const sets = doc.exercises
        .filter((entry) => entry.exerciseId === exerciseId)
        .flatMap((entry) => entry.sets);
      return sets.length === 0 ? [] : [{ doc, sets }];
    });
    const history = withExercise.map(({ doc, sets }) => ({
      workoutId: doc.id,
      at: new Date(doc.startedAt),
      sets: sets.map((set, index): LoggedSet => ({
        id: `${doc.id}:${String(index)}`,
        setType: set.setType,
        completed: set.completed,
        weightKg: set.metrics['weight_kg'] ?? null,
        reps: set.metrics['reps'] ?? null,
      })),
    }));
    const records = recordHistory(exercise?.exerciseType ?? 'weight_reps', history)
      .filter((entry) => entry.supersededAt === null)
      .map((entry) => ({
        type: entry.type,
        value: entry.value,
        achievedAt: entry.achievedAt.toISOString(),
        workoutId: entry.workoutId,
      }));
    return {
      exerciseId,
      name: exercise?.name ?? 'Übung',
      exerciseType: exercise?.exerciseType ?? 'weight_reps',
      records,
      series: [],
      sessions: withExercise.slice(0, 10).map(({ doc, sets }) => ({
        workoutId: doc.id,
        date: berlinDay(new Date(doc.startedAt)),
        sets: sets
          .filter((set) => set.completed)
          .map((set) => ({ setType: set.setType, metrics: set.metrics })),
      })),
    };
  }

  /** Erst das Netz, ohne Netz die lokale Antwort. */
  async function networkFirst<T>(
    method: string,
    path: string,
    fallback: () => Promise<T>,
    keep?: (value: T) => Promise<void>,
  ): Promise<T> {
    try {
      const value = await network<T>(method, path);
      if (keep !== undefined) await keep(value);
      return value;
    } catch (error) {
      if (offline(error)) return fallback();
      throw error;
    }
  }

  return async function handle(method: string, path: string, body?: unknown): Promise<unknown> {
    const url = new URL(path, 'http://lokal');
    const parts = url.pathname.split('/').filter((part) => part !== '');
    const query = url.searchParams;
    const [first, second, third] = parts;

    if (first === 'routines' && parts.length <= 2) {
      if (second === undefined) {
        if (method === 'GET') {
          const find = await lookup();
          return sortRoutines(await store.list('routine')).map((doc) => routineSummary(doc, find));
        }
        if (method === 'POST') return saveRoutine(newId(), body as RoutineInput, null);
      } else {
        const doc = await store.get('routine', second);
        if (method === 'GET') {
          if (doc === null) throw NOT_FOUND;
          return routineDetail(doc, await lookup());
        }
        if (method === 'PUT') {
          if (doc === null) throw NOT_FOUND;
          return saveRoutine(second, body as RoutineInput, doc);
        }
        if (method === 'DELETE') return remove('routine', second);
      }
    }

    if (first === 'workouts') {
      if (second === undefined) {
        if (method === 'GET') {
          return listWorkouts(await workouts(), await lookup(), {
            before: query.get('before') ?? undefined,
            limit: Math.min(50, Number(query.get('limit') ?? 20) || 20),
          });
        }
        if (method === 'POST') {
          const input = (body ?? {}) as Partial<WorkoutStart>;
          return startWorkout({ ...input, routineId: input.routineId ?? null });
        }
      } else if (second === 'active' && method === 'GET') {
        const active = activeWorkout(await workouts());
        return {
          workout:
            active === undefined ? null : workoutDetail(active, await workouts(), await lookup()),
        };
      } else if (second === 'calendar' && method === 'GET') {
        return calendarOf(await workouts(), query.get('month') ?? berlinDay(now()).slice(0, 7));
      } else if (third === 'finish' && method === 'POST') {
        return finishWorkout(second);
      } else if (third === undefined) {
        if (method === 'GET') {
          const doc = await store.get('workout', second);
          if (doc === null) throw NOT_FOUND;
          return workoutDetail(doc, await workouts(), await lookup());
        }
        if (method === 'PUT') return replaceWorkout(second, body as WorkoutInput);
        if (method === 'DELETE') return remove('workout', second);
      }
    }

    if (method !== 'GET') return NOT_LOCAL;

    if (first === 'stats' && second === 'overview') {
      const range = (query.get('range') ?? '3m') as StatRange;
      return networkFirst(method, path, async () =>
        overviewOffline(await workouts(), range, now()),
      );
    }
    if (first === 'stats' && second === 'exercises' && third !== undefined) {
      return networkFirst(method, path, () => exerciseStatsOffline(third));
    }
    if (first === 'master-data') {
      return networkFirst<MasterData>(
        method,
        path,
        async () => {
          const cached = await store.getCached<MasterData>('master-data');
          if (cached === null) throw new ApiError(0, 'Die API ist nicht erreichbar.');
          return cached;
        },
        (value) => store.setCached('master-data', value),
      );
    }
    if (first === 'exercises' && second === undefined) {
      return networkFirst<ExerciseList>(
        method,
        path,
        async () => {
          const q = (query.get('q') ?? '').toLocaleLowerCase('de');
          const items = (await store.listCached<ExerciseSummary>('exercise:'))
            .filter((entry) => entry.name.toLocaleLowerCase('de').includes(q))
            .sort((a, b) => a.name.localeCompare(b.name, 'de'));
          return { items, total: items.length };
        },
        (value) => remember(value.items),
      );
    }
    if (first === 'exercises' && second !== undefined && third === undefined) {
      return networkFirst<ExerciseDetail>(
        method,
        path,
        () => {
          throw new ApiError(0, 'Die Übungsdetails sind ohne Netz nicht verfügbar.');
        },
        (value) => remember([value]),
      );
    }
    return NOT_LOCAL;
  };
}

export type LocalApi = ReturnType<typeof createLocalApi>;
