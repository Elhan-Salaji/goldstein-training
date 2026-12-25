import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { Database } from '../db/client.ts';

/** So lange wartet die Bereitschaftsprüfung auf die Datenbank. */
export const READY_TIMEOUT_MS = 2000;

const ping = (db: Database) =>
  (db as Database & { $client: pg.Pool }).$client.query({
    text: 'select 1',
    // Beendet das Warten und verwirft die Verbindung. In PostgreSQL läuft die
    // Abfrage höchstens bis zum statement_timeout weiter.
    query_timeout: READY_TIMEOUT_MS,
  } as pg.QueryConfig);

/** Lebenszeichen für Docker und Monitoring. Liefert keine Details über den Server. */
export function healthRoutes(app: FastifyInstance, { databases }: { databases: Database[] }): void {
  app.get('/health', { config: { rateLimit: false } }, () => ({ status: 'ok' }));

  if (databases.length === 0) return;

  const check = async (): Promise<boolean> => {
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(reject, READY_TIMEOUT_MS, new Error('Zeitlimit'));
    });
    try {
      await Promise.race([Promise.all(databases.map(ping)), deadline]);
      return true;
    } catch (error) {
      app.log.warn({ err: error }, 'Datenbank nicht bereit');
      return false;
    } finally {
      clearTimeout(timer);
    }
  };

  // Höchstens eine Prüfung gleichzeitig. Nach dem Zeitlimit beginnt eine neue.
  let running: Promise<boolean> | undefined;

  app.get(
    '/health/bereit',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (_request, reply) => {
      running ??= check().finally(() => {
        running = undefined;
      });
      return (await running) ? { status: 'ok' } : reply.code(503).send({ status: 'nicht bereit' });
    },
  );
}
