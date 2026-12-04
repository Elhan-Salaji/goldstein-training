/** Routinen nach Ordnern gruppieren: Ordner in ihrer Reihenfolge, dann ohne Ordner. */
import type { Folder, RoutineSummary } from '@gt/contracts';

export interface RoutineGroup {
  /** null: ohne Ordner. */
  folder: Folder | null;
  routines: RoutineSummary[];
}

export function groupRoutines(
  routines: readonly RoutineSummary[],
  folders: readonly Folder[],
): RoutineGroup[] {
  const known = new Set(folders.map((folder) => folder.id));
  const sorted = [...folders].sort(
    (a, b) => a.position - b.position || a.name.localeCompare(b.name, 'de'),
  );
  const groups: RoutineGroup[] = sorted.map((folder) => ({
    folder,
    routines: routines.filter((routine) => routine.folderId === folder.id),
  }));
  // Routinen in einem unbekannten Ordner (z. B. gerade gelöscht) stehen ohne Ordner.
  const loose = routines.filter(
    (routine) => routine.folderId === null || !known.has(routine.folderId),
  );
  if (loose.length > 0 || groups.length === 0) groups.push({ folder: null, routines: loose });
  return groups;
}
