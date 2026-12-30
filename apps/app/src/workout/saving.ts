/**
 * Eine Speicher-Warteschlange je Workout, über Bildschirmwechsel hinweg. Im Web
 * liegt der noch nicht gespeicherte Entwurf zusätzlich in localStorage
 * (stored-draft.ts), bis die API ihn bestätigt hat. Auf iOS und Android schreibt
 * die API lokal (offline/), dort braucht es keine zweite Sicherung.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { api, ApiError } from '../lib/api.ts';
import { metricsByType } from '../lib/master-data.ts';
import { type Draft, type MetricsByType, toInput } from './draft.ts';
import { createSaveQueue, type SaveQueue } from './save-queue.ts';
import { judge, signature, type Verdict, version } from './server-state.ts';
import {
  draftIds,
  draftOwner,
  type Known,
  readDraft,
  readKnown,
  removeAllDrafts,
  removeDraft,
  setDraftOwner,
  writeDraft,
  writeKnown,
} from './stored-draft.ts';

export { dropExpiredDrafts } from './stored-draft.ts';

/** Das Workout ist beendet; ein PUT würde es wieder öffnen. */
export class AlreadyFinished extends Error {
  /** `lost`: Der Entwurf enthält etwas, das beim Server fehlt. */
  constructor(readonly lost: boolean) {
    super('Dieses Workout ist schon beendet.');
  }
}

/** Anderswo neuer gespeichert; der Entwurf würde das überschreiben. */
export class ChangedElsewhere extends Error {}

export interface Saver extends SaveQueue<Draft> {
  /**
   * Ein Senden oder Beenden ist gescheitert: Vor dem nächsten PUT nachsehen,
   * was inzwischen beim Server steht.
   */
  doubtful: boolean;
  /** Läuft ein „Fertig“, erfüllt sich das mit seinem Ende, ob beendet oder nicht. */
  finishing: Promise<void>;
  /** Vor dem Beenden rufen; das Ergebnis meldet das Ende. */
  beginFinish(): () => void;
  /** Darf der wartende Entwurf auf diesen Serverstand? */
  check(draft: Draft, detail: WorkoutDetail, types: MetricsByType): Verdict;
  /** Ab jetzt baut alles auf diesem Serverstand auf. */
  accept(detail: WorkoutDetail): void;
}

const savers = new Map<string, Saver>();

export function saverFor(id: string): Saver {
  const existing = savers.get(id);
  if (existing !== undefined) return existing;
  const memory: Known = { base: null, sent: null };
  const known = (): Known => {
    const stored = readKnown(id);
    return { base: memory.base ?? stored.base, sent: memory.sent ?? stored.sent };
  };
  const load = () => api<WorkoutDetail>('GET', `/workouts/${id}`);

  const queue = createSaveQueue<Draft>(
    async (draft) => {
      const types = await metricsByType();
      const input = toInput(draft, types);
      if (saver.doubtful) {
        const detail = await load();
        const verdict = judge(detail, input, known());
        if (detail.endedAt !== null) throw new AlreadyFinished(verdict === 'finished');
        if (verdict === 'changed') throw new ChangedElsewhere();
        // Auch wenn der Server den Inhalt schon hat, wird gesendet: „Fertig“ braucht ein PUT, das durchgeht.
        saver.accept(detail);
      }
      // Vor dem Senden merken: Auch ein Neuladen während des PUT erkennt den Stand wieder.
      memory.sent = signature(input);
      writeKnown(id, memory);
      try {
        const detail = await api<WorkoutDetail | undefined>('PUT', `/workouts/${id}`, input);
        if (detail !== undefined) saver.accept(detail);
      } catch (error) {
        saver.doubtful = true;
        // Die API öffnet ein beendetes Workout nicht wieder (409, #291).
        if (error instanceof ApiError && error.status === 409) {
          const detail = await load().catch(() => null);
          throw new AlreadyFinished(detail === null || signature(detail) !== signature(input));
        }
        throw error;
      }
    },
    {
      read: () => readDraft(id),
      write: (draft) => {
        writeDraft(id, draft, memory);
      },
      remove: () => {
        removeDraft(id);
      },
    },
  );
  const forget = queue.forget;
  const saver: Saver = Object.assign(queue, {
    doubtful: false,
    finishing: Promise.resolve(),
    beginFinish: () => {
      let release = () => {};
      saver.finishing = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
    check: (draft: Draft, detail: WorkoutDetail, types: MetricsByType) =>
      judge(detail, toInput(draft, types), known()),
    accept: (detail: WorkoutDetail) => {
      saver.doubtful = false;
      memory.base = version(detail);
      writeKnown(id, memory);
    },
    forget: () => {
      forget();
      savers.delete(id);
    },
  });
  savers.set(id, saver);
  return saver;
}

/** Nach der Anmeldung: Entwürfe gehören ab jetzt diesem Konto. */
export function claimDrafts(userId: string): void {
  if (draftOwner() !== null && draftOwner() !== userId) {
    // Nichts vom vorigen Konto mehr senden. Seine Sicherungen löscht der Speicher.
    for (const saver of savers.values()) void saver.close();
    savers.clear();
  }
  setDraftOwner(userId);
}

export type SendResult =
  /** Nichts wartet mehr. */
  | 'sent'
  /** Etwas ließ sich nicht speichern oder wird nicht mehr übernommen. */
  | 'unsent'
  /** Die Sitzung ist abgelaufen, gespeichert werden kann nichts mehr. */
  | 'signed-out';

/** Vor dem Abmelden: alles Wartende noch speichern, auch Entwürfe von vor dem Neuladen. */
export async function sendDrafts(): Promise<SendResult> {
  let result: SendResult = 'sent';
  for (const id of new Set([...draftIds(), ...savers.keys()])) {
    const saver = saverFor(id);
    await saver.finishing;
    const draft = saver.unsent();
    if (draft === null) continue;
    saver.doubtful = true;
    saver.reopen();
    saver.set(draft);
    try {
      await saver.flush();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      if (status === 401) return 'signed-out';
      // Beendet, und der Server hat alles: Da ist nichts mehr zu verlieren.
      if (error instanceof AlreadyFinished && !error.lost) saver.forget();
      // Sonst bleibt der Entwurf, bis jemand dem Verlust zustimmt.
      else result = 'unsent';
    }
  }
  return result;
}

/** Beim Abmelden und Löschen des Kontos: keine Trainingsdaten im Browser lassen. */
export function clearDrafts(): void {
  for (const saver of savers.values()) saver.forget();
  removeAllDrafts();
}
