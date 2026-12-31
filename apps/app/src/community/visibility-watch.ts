/**
 * Sichtbarkeit eines Workouts laden. Ein eben beendetes Workout kennt der Server
 * erst nach dem Abgleich, deshalb fragt jeder gelungene Abgleich erneut.
 */
import type { Visibility } from '@gt/contracts';

export function watchVisibility(
  load: () => Promise<Visibility>,
  onSync: (listener: (report: unknown) => void) => () => void,
  apply: (visibility: Visibility | null) => void,
): () => void {
  let found = false;
  let active = true;
  const attempt = () => {
    load()
      .then((visibility) => {
        // Nur die erste Antwort: Eine spätere überschriebe sonst die eigene Wahl.
        if (!active || found) return;
        found = true;
        apply(visibility);
      })
      .catch(() => {
        if (active && !found) apply(null);
      });
  };
  attempt();
  const stop = onSync((report) => {
    if (!found && report !== null) attempt();
  });
  return () => {
    active = false;
    stop();
  };
}
