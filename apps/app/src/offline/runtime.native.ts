/**
 * Offline-Betrieb auf iOS und Android (ADR 0008): öffnet die SQLite-Datenbank
 * des angemeldeten Nutzers, hängt die lokale API vor das Netz und
 * synchronisiert beim Start, im Vordergrund, jede Minute und kurz nach
 * jeder Änderung. Im Web passiert hier nichts.
 */
import type { ExerciseList, MasterData, SyncChange, SyncPull, SyncPushResult } from '@gt/contracts';
import { uuidv7 } from '@gt/domain';
import * as Crypto from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
import { AppState, type NativeEventSubscription, Platform } from 'react-native';
import { network, setLocalHandler } from '../lib/api.ts';
import { createLocalApi, NOT_LOCAL } from './local-api.ts';
import { SqliteStore } from './sqlite-store.ts';
import type { OfflineStore } from './store.ts';
import { syncOnce, type SyncReport } from './sync.ts';

const SYNC_DELAY_MS = 1500;
const SYNC_INTERVAL_MS = 60_000;

interface Running {
  store: SqliteStore;
  stop: () => void;
}

let running: Running | null = null;
let syncing: Promise<SyncReport | null> | null = null;
const listeners = new Set<(report: SyncReport | null, error: unknown) => void>();

/** Benachrichtigung nach jedem Sync, z. B. für einen Hinweis „nicht synchronisiert“. */
export function onSync(listener: (report: SyncReport | null, error: unknown) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const transport = {
  push: (changes: SyncChange[]) => network<SyncPushResult>('POST', '/sync/push', { changes }),
  pull: (since: number, limit: number) =>
    network<SyncPull>('GET', `/sync/pull?since=${String(since)}&limit=${String(limit)}`),
};

/** Namen, Typen und Bilder der Übungen aus Routinen und Workouts für offline vorhalten. */
async function fetchMissingExercises(store: OfflineStore): Promise<void> {
  const ids = new Set<string>();
  for (const doc of [...(await store.list('routine')), ...(await store.list('workout'))]) {
    for (const entry of doc.exercises) ids.add(entry.exerciseId);
  }
  const missing: string[] = [];
  for (const id of ids) {
    if ((await store.getCached(`exercise:${id}`)) === null) missing.push(id);
  }
  for (let index = 0; index < missing.length; index += 100) {
    const chunk = missing.slice(index, index + 100);
    const list = await network<ExerciseList>('GET', `/exercises?ids=${chunk.join(',')}&limit=100`);
    for (const item of list.items) await store.setCached(`exercise:${item.id}`, item);
  }
}

export function syncNow(): Promise<SyncReport | null> {
  const current = running;
  if (current === null) return Promise.resolve(null);
  // Nie zwei Läufe gleichzeitig.
  syncing ??= (async () => {
    try {
      const report = await syncOnce(current.store, transport);
      await fetchMissingExercises(current.store);
      // Messgrößen je Übungstyp braucht das Workout-Logging auch ohne Netz.
      await current.store.setCached(
        'master-data',
        await network<MasterData>('GET', '/master-data'),
      );
      for (const listener of listeners) listener(report, null);
      return report;
    } catch (error) {
      for (const listener of listeners) listener(null, error);
      return null;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

export async function startOffline(userId: string, email: string): Promise<void> {
  if (Platform.OS === 'web' || running !== null) return;
  const db = await openDatabaseAsync('goldstein.db');
  const store = await SqliteStore.open(db, userId);
  await store.setOwnerEmail(email);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), SYNC_DELAY_MS);
  };
  const local = createLocalApi({
    store,
    network,
    newId: () => uuidv7((length) => Crypto.getRandomBytes(length)),
    onChange: later,
  });
  setLocalHandler(local, NOT_LOCAL);
  const interval = setInterval(() => void syncNow(), SYNC_INTERVAL_MS);
  const subscription: NativeEventSubscription = AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncNow();
  });
  running = {
    store,
    stop: () => {
      if (timer !== null) clearTimeout(timer);
      clearInterval(interval);
      subscription.remove();
    },
  };
  void syncNow();
}

/** Noch nicht übertragene Änderungen (0 im Web). */
export async function pendingChanges(): Promise<number> {
  if (running === null) return 0;
  return (await running.store.outbox(0, 1000)).length;
}

/**
 * Sitzung abgelaufen oder widerrufen: Sync beenden, die lokalen Daten aber
 * behalten (#184). Meldet sich derselbe Nutzer wieder an, überträgt die App
 * die noch offenen Änderungen. Bei einem anderen Konto leert
 * SqliteStore.open den Speicher.
 */
export function pauseOffline(): void {
  const current = running;
  running = null;
  setLocalHandler(null);
  current?.stop();
}

/** Beim Abmelden: Sync beenden und die lokalen Daten löschen. */
export async function stopOffline(): Promise<void> {
  const current = running;
  pauseOffline();
  await current?.store.clear();
}

/**
 * Das Konto zu dieser Adresse ist gelöscht, ohne dass jemand angemeldet war:
 * seine lokalen Daten entfernen.
 */
export async function deleteOffline(email: string): Promise<void> {
  pauseOffline();
  // Ein laufender Sync schriebe sonst nach dem Leeren weiter.
  await syncing;
  await SqliteStore.clearFor(await openDatabaseAsync('goldstein.db'), email);
}
