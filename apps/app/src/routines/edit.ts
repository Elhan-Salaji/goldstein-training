/** Routinen als Ganzes ändern: Die API ersetzt eine Routine bei PUT komplett. */
import type { RoutineDetail, RoutineInput } from '@gt/contracts';
import { api } from '../lib/api.ts';

export function toRoutineInput(detail: RoutineDetail): RoutineInput {
  return {
    name: detail.name,
    notes: detail.notes,
    folderId: detail.folderId,
    exercises: detail.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      supersetGroup: exercise.supersetGroup,
      restSeconds: exercise.restSeconds,
      notes: exercise.notes,
      sets: exercise.sets.map((set) => ({
        setType: set.setType,
        targetMetrics: set.targetMetrics,
      })),
    })),
  };
}

/** Übung mit drei leeren Sätzen hinten an eine Routine anhängen. */
export async function appendToRoutine(
  routineId: string,
  exerciseId: string,
): Promise<RoutineDetail> {
  const detail = await api<RoutineDetail>('GET', `/routines/${routineId}`);
  const input = toRoutineInput(detail);
  input.exercises.push({
    exerciseId,
    supersetGroup: null,
    restSeconds: null,
    notes: '',
    sets: Array.from({ length: 3 }, () => ({ setType: 'normal' as const, targetMetrics: {} })),
  });
  return api<RoutineDetail>('PUT', `/routines/${routineId}`, input);
}
