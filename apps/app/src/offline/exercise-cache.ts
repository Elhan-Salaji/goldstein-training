/**
 * Name, Typ und Muskeln der Übungen im lokalen Speicher. Gefüllt aus Listen und
 * Details sowie gezielt für alles, was in Routinen und Workouts steckt, auch
 * Übungen, die der Nutzer selbst nicht sieht (Trainer, gelöschtes Konto, #292).
 */
import type { ExerciseList, ExerciseSummary } from '@gt/contracts';
import type { OfflineStore } from './store.ts';

/** Höchstens so viele IDs nimmt GET /exercises je Anfrage. */
const CHUNK = 100;

/** Nur die Felder der Liste: Details (Anleitung, Bilder) brauchen offline zu viel Platz. */
export async function rememberExercises(
  store: OfflineStore,
  items: ExerciseSummary[],
): Promise<void> {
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
      // Ältere Antworten kennen das Feld noch nicht.
      secondaryMuscles:
        (item.secondaryMuscles as ExerciseSummary['secondaryMuscles'] | undefined) ?? [],
      equipment: item.equipment,
      thumbnail: item.thumbnail,
      favorite: item.favorite,
    };
    await store.setCached(`exercise:${item.id}`, summary);
  }
}

/** Lädt, was von diesen Übungen lokal fehlt. Ohne Netz oder bei Fehlern wirft es. */
export async function loadUnknownExercises(
  store: OfflineStore,
  network: <T>(method: string, path: string) => Promise<T>,
  ids: Iterable<string>,
): Promise<void> {
  const missing: string[] = [];
  for (const id of new Set(ids)) {
    if ((await store.getCached(`exercise:${id}`)) === null) missing.push(id);
  }
  for (let index = 0; index < missing.length; index += CHUNK) {
    const chunk = missing.slice(index, index + CHUNK);
    const list = await network<ExerciseList>(
      'GET',
      `/exercises?ids=${chunk.join(',')}&limit=${String(CHUNK)}`,
    );
    await rememberExercises(store, list.items);
  }
}

export const exerciseIdsOf = (
  docs: readonly { exercises: readonly { exerciseId: string }[] }[],
): string[] => docs.flatMap((doc) => doc.exercises.map((entry) => entry.exerciseId));

/** Nach dem Pull: alles aus Routinen und Workouts für offline vorhalten. */
export async function cacheReferencedExercises(
  store: OfflineStore,
  network: <T>(method: string, path: string) => Promise<T>,
): Promise<void> {
  await loadUnknownExercises(
    store,
    network,
    exerciseIdsOf([...(await store.list('routine')), ...(await store.list('workout'))]),
  );
}
