/**
 * Hinweis auf Einheiten, die der Server nicht annimmt (`invalid`). Sie bleiben
 * in der Outbox und damit auf dem Gerät. Konflikte lösen sich oft selbst und
 * werden nicht gemeldet.
 */
import type { OfflineStore } from './store.ts';
import type { Rejected } from './sync.ts';

/**
 * Text für die neu abgelehnten Einheiten, sonst null. `seen` merkt sich, was
 * seit dem App-Start schon gemeldet ist, damit nicht jede Minute ein Hinweis kommt.
 */
export async function rejectionNotice(
  store: OfflineStore,
  rejected: readonly Rejected[],
  seen: Set<string>,
): Promise<string | null> {
  const lines: string[] = [];
  for (const entry of rejected) {
    const key = `${entry.type}:${entry.id}`;
    if (entry.status !== 'invalid' || entry.type === 'folder' || seen.has(key)) continue;
    seen.add(key);
    const doc = await store.get(entry.type, entry.id);
    if (doc === null) continue;
    const kind = entry.type === 'routine' ? 'Routine' : 'Workout';
    const reason = entry.message === '' ? '' : ` (${entry.message})`;
    lines.push(`${kind} „${doc.name}“${reason}`);
  }
  if (lines.length === 0) return null;
  return `${lines.join('\n')}\n\nDer Server nimmt das so nicht an. Es bleibt auf diesem Gerät gespeichert und fehlt in der Web-App. Ein laufendes Workout kannst du öffnen und die Werte neu eintragen.`;
}
