/**
 * Eine Speicher-Warteschlange je Workout, über Bildschirmwechsel hinweg. Im Web
 * liegt der noch nicht gespeicherte Entwurf in localStorage, bis die API ihn
 * bestätigt hat. Auf iOS und Android schreibt die API lokal (offline/), dort
 * braucht es keine zweite Sicherung.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { Platform } from 'react-native';
import { api } from '../lib/api.ts';
import { metricsByType } from '../lib/master-data.ts';
import { type Draft, toInput } from './draft.ts';
import { type Backup, createSaveQueue, type SaveQueue } from './save-queue.ts';

const PREFIX = 'gt.workout-entwurf.';

/** null, wenn es keinen Speicher gibt (nativ, gesperrt im Browser). */
function browserStorage() {
  try {
    return Platform.OS === 'web' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

const backupFor = (id: string): Backup<Draft> => ({
  read: () => {
    try {
      const text = browserStorage()?.getItem(PREFIX + id);
      return text === null || text === undefined ? null : (JSON.parse(text) as Draft);
    } catch {
      return null;
    }
  },
  write: (draft) => {
    try {
      browserStorage()?.setItem(PREFIX + id, JSON.stringify(draft));
    } catch {
      // Speicher voll oder gesperrt: Der Entwurf lebt dann nur im Arbeitsspeicher.
    }
  },
  remove: () => {
    browserStorage()?.removeItem(PREFIX + id);
  },
});

/** Das Workout ist schon beendet; ein PUT würde es wieder öffnen. */
export class AlreadyFinished extends Error {}

export interface Saver extends SaveQueue<Draft> {
  /** Die Antwort aufs Beenden fehlt: vor dem nächsten PUT nachsehen. */
  finishUnclear: boolean;
  /** Läuft ein „Fertig“, erfüllt sich das mit seinem Ende, ob beendet oder nicht. */
  finishing: Promise<void>;
  /** Vor dem Beenden rufen; das Ergebnis meldet das Ende. */
  beginFinish(): () => void;
}

const savers = new Map<string, Saver>();

export function saverFor(id: string): Saver {
  const known = savers.get(id);
  if (known !== undefined) return known;
  const queue = createSaveQueue<Draft>(async (draft) => {
    if (saver.finishUnclear) {
      const detail = await api<WorkoutDetail>('GET', `/workouts/${id}`);
      if (detail.endedAt !== null) throw new AlreadyFinished();
      saver.finishUnclear = false;
    }
    await api('PUT', `/workouts/${id}`, toInput(draft, await metricsByType()));
  }, backupFor(id));
  const forget = queue.forget;
  const saver: Saver = Object.assign(queue, {
    finishUnclear: false,
    finishing: Promise.resolve(),
    beginFinish: () => {
      let release = () => {};
      saver.finishing = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
    forget: () => {
      forget();
      savers.delete(id);
    },
  });
  savers.set(id, saver);
  return saver;
}

/** Beim Abmelden und Löschen des Kontos: keine Trainingsdaten im Browser lassen. */
export function clearDrafts(): void {
  for (const saver of savers.values()) saver.forget();
  const storage = browserStorage();
  if (storage === null) return;
  for (const key of Object.keys(storage)) {
    if (key.startsWith(PREFIX)) storage.removeItem(key);
  }
}
