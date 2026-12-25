import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../db/client.ts';

/** So lange wartet die Bereitschaftsprüfung auf die Datenbank. */
export const READY_TIMEOUT_MS = 2000;

/** Lebenszeichen für Docker und Monitoring. Liefert keine Details über den Server. */
export function healthRoutes(app: FastifyInstance, { db }: { db?: Database | undefined }): void {
  app.get('/health', { config: { rateLimit: false } }, () => ({ status: 'ok' }));

  if (db === undefined) return;

  // Höchstens eine Abfrage gleichzeitig: Viele Aufrufe belegen den Pool nicht.
  let running: Promise<boolean> | undefined;
  const query = (): Promise<boolean> => {
    running ??= db
      .execute(sql`select 1`)
      .then(
        () => true,
        (error: unknown) => {
          app.log.warn({ err: error }, 'Datenbank nicht bereit');
          return false;
        },
      )
      .finally(() => {
        running = undefined;
      });
    return running;
  };

  app.get(
    '/health/bereit',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (_request, reply) => {
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(resolve, READY_TIMEOUT_MS, false);
      });
      const ready = await Promise.race([query(), timeout]);
      clearTimeout(timer);
      return ready ? { status: 'ok' } : reply.code(503).send({ status: 'nicht bereit' });
    },
  );
}
