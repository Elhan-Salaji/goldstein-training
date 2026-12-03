/**
 * Liefert Mediendateien aus (ADR 0013).
 *
 * - GET /media/:id/:variant   variant: full (bis 1200 px) oder thumb (bis 320 px)
 *
 * Abrufbar ist nur, was öffentlich ist (Bilder gemeinsamer Übungen). Die
 * Abfrage läuft ohne Nutzer, RLS lässt dann nur visibility = 'public' durch.
 * Private Medien kommen mit den Profilbildern (Phase 3).
 */
import type { FastifyInstance } from 'fastify';
import * as z from 'zod';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { media } from '../db/schema/index.ts';
import { MEDIA_VARIANTS, type MediaStorage } from '../media/storage.ts';
import { parseOr400 } from './validation.ts';

const paramsSchema = z.strictObject({ id: z.uuid(), variant: z.enum(MEDIA_VARIANTS) });

export interface MediaRouteOptions {
  /** Verbindung als Rolle api. */
  db: Database;
  storage: MediaStorage;
}

export function mediaRoutes(app: FastifyInstance, { db, storage }: MediaRouteOptions): void {
  app.get(
    '/media/:id/:variant',
    // Eine Liste lädt viele Vorschaubilder auf einmal.
    { config: { rateLimit: { max: 1000, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const params = parseOr400(paramsSchema, request.params, reply);
      if (params === undefined) return reply;
      const [row] = await db
        .select({ id: media.id, mime: media.mime })
        .from(media)
        .where(eq(media.id, params.id));
      const data = row === undefined ? null : await storage.read(row.id, params.variant);
      if (row === undefined || data === null) {
        return reply.code(404).send({ error: 'Nicht gefunden' });
      }
      // IDs ändern sich nie, eine neue Fassung bekommt eine neue ID.
      return reply
        .type(row.mime)
        .header('cache-control', 'public, max-age=31536000, immutable')
        .send(data);
    },
  );
}
