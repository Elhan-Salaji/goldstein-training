/**
 * Web: kein Offline-Betrieb, die App arbeitet online (ADR 0008). Gleiche
 * Schnittstelle wie runtime.native.ts, Metro wählt die Datei je Plattform.
 * So landet SQLite (WebAssembly) nicht im Web-Bundle.
 */
import type { SyncReport } from './sync.ts';

type Listener = (report: SyncReport | null, error: unknown) => void;

export const onSync: (listener: Listener) => () => void = () => () => undefined;

export const syncNow = (): Promise<SyncReport | null> => Promise.resolve(null);
export const startOffline: (userId: string, email: string) => Promise<void> = () =>
  Promise.resolve();
export const pendingChanges = (): Promise<number> => Promise.resolve(0);
export const pauseOffline = (): void => undefined;
export const stopOffline = (): Promise<void> => Promise.resolve();
export const deleteOffline: (email: string) => Promise<void> = () => Promise.resolve();
