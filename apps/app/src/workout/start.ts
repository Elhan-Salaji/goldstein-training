/**
 * Workout starten. Läuft schon eins, geht es dort weiter (die API erlaubt
 * nur ein laufendes Workout pro Person).
 */
import type { WorkoutDetail } from '@gt/contracts';
import { router } from 'expo-router';
import { api, ApiError } from '../lib/api.ts';

export async function startWorkout(routineId: string | null): Promise<void> {
  let id: string;
  try {
    id = (await api<WorkoutDetail>('POST', '/workouts', { routineId })).id;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const active = await api<{ workout: WorkoutDetail | null }>('GET', '/workouts/active');
    if (active.workout === null) throw error;
    id = active.workout.id;
  }
  router.push(`/workout/${id}`);
}
