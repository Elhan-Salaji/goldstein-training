/**
 * Ein Sync-Lauf (ADR 0008): erst die Outbox schicken, dann alles seit dem
 * letzten Stand holen. Abgelehnte Änderungen bleiben in der Outbox und werden
 * gemeldet: Ein Konflikt (z. B. läuft schon ein Workout) löst sich oft von
 * selbst, eine ungültige Einheit erst nach einer Änderung. So geht nichts
 * verloren, was auf dem Gerät eingetragen wurde.
 */
import type { SyncChange, SyncPull, SyncPushResult, SyncType } from '@gt/contracts';
import type { DocByType, OfflineStore } from './store.ts';

export interface SyncTransport {
  push(changes: SyncChange[]): Promise<SyncPushResult>;
  pull(since: number, limit: number): Promise<SyncPull>;
}

export interface Rejected {
  type: SyncType;
  id: string;
  status: 'invalid' | 'conflict';
  message: string;
}

export interface SyncReport {
  pushed: number;
  rejected: Rejected[];
  received: number;
  removed: number;
}

const BATCH = 100;
const PAGE = 100;

/** Merker im Speicher: 'laufend' ab dem ersten Pull, 'fertig', sobald einer ganz durch ist. */
const FIRST_SYNC = 'first-sync';

/**
 * Ob der Speicher den Stand des Servers vollständig kennt. Vorher sähe „leer“
 * aus wie „nichts vorhanden“. Speicher ohne Merker, aber mit Cursor, stammen
 * aus früheren Fassungen und sind abgeglichen.
 */
export async function hasSynced(store: OfflineStore): Promise<boolean> {
  const state = await store.getCached<string>(FIRST_SYNC);
  return state === null ? (await store.getCursor()) > 0 : state === 'fertig';
}

export async function syncOnce(store: OfflineStore, transport: SyncTransport): Promise<SyncReport> {
  const report: SyncReport = { pushed: 0, rejected: [], received: 0, removed: 0 };

  // Push: jeden Eintrag höchstens einmal pro Lauf, auch wenn er abgelehnt wird.
  let after = 0;
  for (;;) {
    const entries = await store.outbox(after, BATCH);
    if (entries.length === 0) break;
    const { results } = await transport.push(entries.map((entry) => entry.change));
    for (const [index, entry] of entries.entries()) {
      const result = results[index];
      if (result === undefined) continue;
      if (result.status === 'ok') {
        await store.acknowledge(entry);
        report.pushed += 1;
      } else if (result.status === 'deleted') {
        // Löschen gewinnt: Auch eine lokale Änderung an einer gelöschten Einheit fällt weg.
        await store.acknowledge(entry);
        await store.remove(entry.change.type, entry.change.id);
        report.pushed += 1;
      } else {
        report.rejected.push({
          type: entry.change.type,
          id: entry.change.id,
          status: result.status,
          message: result.error ?? result.fields?.map((field) => field.message).join(' ') ?? '',
        });
      }
    }
    after = entries.at(-1)?.seq ?? after;
  }

  // Pull: Einheiten mit offener lokaler Änderung behalten ihre Fassung, bis sie übertragen ist.
  let since = await store.getCursor();
  if (since === 0 && !(await hasSynced(store))) await store.setCached(FIRST_SYNC, 'laufend');
  for (;;) {
    const page = await transport.pull(since, PAGE);
    const apply = async <T extends SyncType>(type: T, docs: DocByType[T][]) => {
      for (const doc of docs) {
        if (await store.pending(type, doc.id)) continue;
        await store.put(type, doc);
        report.received += 1;
      }
    };
    await apply('folder', page.folders);
    await apply('routine', page.routines);
    await apply('workout', page.workouts);
    for (const gone of page.deleted) {
      if ((await store.get(gone.type, gone.id)) !== null) report.removed += 1;
      await store.remove(gone.type, gone.id);
    }
    since = page.next;
    await store.setCursor(since);
    if (!page.more) break;
  }
  await store.setCached(FIRST_SYNC, 'fertig');
  return report;
}
