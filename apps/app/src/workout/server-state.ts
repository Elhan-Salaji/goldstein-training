/**
 * Darf ein nicht gespeicherter Entwurf noch zum Server? Das Workout trägt in
 * der Antwort keinen Zeitstempel der letzten Änderung. Als Version dienen sein
 * Inhalt und die IDs der Übungen und Sätze: Jedes Speichern vergibt neue.
 */
import type { WorkoutDetail, WorkoutInput } from '@gt/contracts';

type Content = Pick<WorkoutInput, 'name' | 'notes'> & {
  exercises: readonly (Omit<WorkoutInput['exercises'][number], 'sets'> & {
    sets: readonly WorkoutInput['exercises'][number]['sets'][number][];
  })[];
};

/** Gleiche Signatur, gleicher Inhalt, egal ob gesendet oder vom Server gelesen. */
export const signature = (content: Content): string =>
  JSON.stringify([
    content.name.trim(),
    content.notes.trim(),
    content.exercises.map((exercise) => [
      exercise.exerciseId,
      exercise.supersetGroup,
      exercise.restSeconds,
      exercise.notes.trim(),
      exercise.sets.map((set) => [
        set.setType,
        Object.entries(set.metrics).sort(([a], [b]) => a.localeCompare(b)),
        set.completed,
      ]),
    ]),
  ]);

export const version = (detail: WorkoutDetail): string =>
  JSON.stringify([
    signature(detail),
    detail.exercises.map((exercise) => [exercise.id, ...exercise.sets.map((set) => set.id)]),
  ]);

export type Verdict =
  /** Der Server steht noch da, worauf der Entwurf aufbaut: senden. */
  | 'apply'
  /** Der Server hat den Inhalt schon: nichts zu tun. */
  | 'saved'
  /** Beendet, der Entwurf kommt zu spät. */
  | 'finished'
  /** Inzwischen anderswo geändert: Der Entwurf ist älter. */
  | 'changed';

export function judge(
  detail: WorkoutDetail,
  draft: WorkoutInput,
  /** Version, auf der der Entwurf aufbaut, und Inhalt des letzten Sendeversuchs. */
  known: { base: string | null; sent: string | null },
): Verdict {
  const server = signature(detail);
  if (server === signature(draft)) return 'saved';
  if (detail.endedAt !== null) return 'finished';
  // Angekommen, aber ohne Antwort: Dann ist der Serverstand unser eigener.
  return version(detail) === known.base || server === known.sent ? 'apply' : 'changed';
}
