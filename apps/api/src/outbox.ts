/**
 * Versand neben der Anfrage: Die Antwort wartet nicht auf den Mailserver. Sonst
 * verriete ihre Dauer, ob es das Konto gibt oder das Mail-Limit erreicht ist.
 */
import { smtpErrorFields } from './log.ts';

export interface SendOptions {
  /**
   * Vorrang, etwa beim Zurücksetzen des Passworts: eigene Warteschlange, die
   * keine Flut anderer Mails füllt, und sie kommt zuerst dran.
   */
  priority?: boolean;
}

export interface Outbox {
  /** false, wenn die Schlange voll ist und die Sendung nie startet. */
  run(job: () => Promise<void>, options?: SendOptions): Promise<boolean>;
  /** Wartet beim Herunterfahren auf offene Sendungen, höchstens so lange. */
  idle(timeoutMs: number): Promise<void>;
}

export interface OutboxLimits {
  /** Sendungen gleichzeitig, also offene Verbindungen zum Mailserver. */
  concurrency?: number;
  /** Zusätzliche Verbindungen nur für Vorrang, damit er nie auf andere wartet. */
  reserved?: number;
  /** Wartende Sendungen ohne Vorrang. Was darüber hinausgeht, wird verworfen. */
  capacity?: number;
  /** Wartende Sendungen mit Vorrang. */
  priorityCapacity?: number;
}

/** Nur Kennungen: Meldungen können Adresse, Name oder Link wiederholen. */
function report(msg: string, fields: object = {}): void {
  process.stderr.write(`${JSON.stringify({ level: 50, time: Date.now(), msg, ...fields })}\n`);
}

export function createOutbox({
  concurrency = 4,
  reserved = 1,
  capacity = 200,
  priorityCapacity = 200,
}: OutboxLimits = {}): Outbox {
  const queue = (name: 'sonstige' | 'vorrang', slots: number, size: number) => ({
    name,
    /** So viele Sendungen dürfen laufen, damit hier eine neue starten darf. */
    slots,
    size,
    waiting: [] as Waiting[],
    /** Seit dem Start verworfen, für den Alarm. */
    dropped: 0,
  });
  const normal = queue('sonstige', concurrency, capacity);
  const priority = queue('vorrang', concurrency + reserved, priorityCapacity);
  const drained: (() => void)[] = [];
  let active = 0;

  type Waiting = { job: () => Promise<void>; warteschlange: string };

  const start = ({ job, warteschlange }: Waiting): void => {
    active += 1;
    void job()
      .catch((error: unknown) => {
        // warteschlange liest der Wächter aus dem Log (#324).
        report('Mail nicht versendet', { ...smtpErrorFields(error), warteschlange });
      })
      .finally(() => {
        active -= 1;
        const from = [priority, normal].find(
          (entry) => entry.waiting.length > 0 && active < entry.slots,
        );
        const next = from?.waiting.shift();
        if (next !== undefined) start(next);
        else if (active === 0) for (const done of drained.splice(0)) done();
      });
  };

  return {
    run(job, options) {
      const target = options?.priority === true ? priority : normal;
      const entry = { job, warteschlange: target.name };
      if (active < target.slots) start(entry);
      else if (target.waiting.length < target.size) target.waiting.push(entry);
      else {
        // Vor dem Start verworfen, also auch nicht gegen das Mail-Limit gezählt.
        // Auf diesen Text hört der Alarm, er bleibt gleich.
        target.dropped += 1;
        report('Mail verworfen, Warteschlange voll', {
          warteschlange: target.name,
          verworfen: target.dropped,
        });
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
