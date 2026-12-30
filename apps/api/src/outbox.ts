/**
 * Versand neben der Anfrage: Die Antwort wartet nicht auf den Mailserver. Sonst
 * verriete ihre Dauer, ob es das Konto gibt oder das Mail-Limit erreicht ist.
 */
import { smtpErrorFields } from './log.ts';

export interface Outbox {
  /** false, wenn die Schlange voll ist und die Sendung nie startet. */
  run(job: () => Promise<void>): Promise<boolean>;
  /** Wartet beim Herunterfahren auf offene Sendungen, höchstens so lange. */
  idle(timeoutMs: number): Promise<void>;
}

export interface OutboxLimits {
  /** Sendungen gleichzeitig, also offene Verbindungen zum Mailserver. */
  concurrency?: number;
  /** Wartende Sendungen. Was darüber hinausgeht, wird verworfen. */
  capacity?: number;
}

/** Nur Kennungen: Meldungen können Adresse, Name oder Link wiederholen. */
function report(msg: string, fields: object = {}): void {
  process.stderr.write(`${JSON.stringify({ level: 50, time: Date.now(), msg, ...fields })}\n`);
}

export function createOutbox({ concurrency = 4, capacity = 200 }: OutboxLimits = {}): Outbox {
  const waiting: (() => Promise<void>)[] = [];
  const drained: (() => void)[] = [];
  let active = 0;

  const start = (job: () => Promise<void>): void => {
    active += 1;
    void job()
      .catch((error: unknown) => {
        report('Mail nicht versendet', smtpErrorFields(error));
      })
      .finally(() => {
        active -= 1;
        const next = waiting.shift();
        if (next !== undefined) start(next);
        else if (active === 0) for (const done of drained.splice(0)) done();
      });
  };

  return {
    run(job) {
      if (active < concurrency) start(job);
      else if (waiting.length < capacity) waiting.push(job);
      else {
        // Vor dem Start verworfen, also auch nicht gegen das Mail-Limit gezählt.
        report('Mail verworfen, Warteschlange voll');
        return Promise.resolve(false);
      }
      return Promise.resolve(true);
    },
    async idle(timeoutMs) {
      if (active === 0) return;
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        new Promise<void>((resolve) => drained.push(resolve)),
        new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs))),
      ]);
      clearTimeout(timer);
    },
  };
}

/** Sendet in der Anfrage selbst, für Tests, die danach die Mail lesen. */
export const inlineOutbox: Outbox = {
  run: async (job) => {
    await job();
    return true;
  },
  idle: () => Promise.resolve(),
};
