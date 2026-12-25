/**
 * Versand neben der Anfrage: Die Antwort wartet nicht auf den Mailserver. Sonst
 * verriete ihre Dauer, ob es das Konto gibt oder das Mail-Limit erreicht ist.
 */
import { smtpErrorFields } from './log.ts';

export interface Outbox {
  run(job: () => Promise<void>): Promise<void>;
  /** Wartet beim Herunterfahren auf offene Sendungen, höchstens so lange. */
  idle(timeoutMs: number): Promise<void>;
}

export function createOutbox(): Outbox {
  const pending = new Set<Promise<void>>();
  return {
    run(job) {
      const sending: Promise<void> = job()
        .catch((error: unknown) => {
          // Nur Kennungen: Meldungen können Adresse, Name oder Link wiederholen.
          const line = { level: 50, time: Date.now(), msg: 'Mail nicht versendet' };
          process.stderr.write(`${JSON.stringify({ ...line, ...smtpErrorFields(error) })}\n`);
        })
        .finally(() => pending.delete(sending));
      pending.add(sending);
      return Promise.resolve();
    },
    async idle(timeoutMs) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.allSettled([...pending]),
        new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs))),
      ]);
      clearTimeout(timer);
    },
  };
}

/** Sendet in der Anfrage selbst, für Tests, die danach die Mail lesen. */
export const inlineOutbox: Outbox = { run: (job) => job(), idle: () => Promise.resolve() };
