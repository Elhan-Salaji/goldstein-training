import type { FastifyInstance } from 'fastify';

/** Lebenszeichen für Docker und Monitoring. Liefert keine Details über den Server. */
export function healthRoutes(app: FastifyInstance): void {
  app.get('/health', { config: { rateLimit: false } }, () => ({ status: 'ok' }));
}
