/**
 * Ergebnis von POST /workouts/:id/finish für die Zusammenfassung. Neue
 * Meilensteine liefert nur diese Antwort, deshalb merkt sich die App sie
 * bis zum Seitenwechsel.
 */
import type { WorkoutFinishResult } from '@gt/contracts';

const results = new Map<string, WorkoutFinishResult>();

export const rememberFinish = (result: WorkoutFinishResult): void => {
  results.set(result.workout.id, result);
};

export const finishedResult = (id: string): WorkoutFinishResult | undefined => results.get(id);
