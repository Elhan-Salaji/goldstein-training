/**
 * Eigenes Konto (#60). Löschen läuft über Better Auth (POST /api/auth/delete-user),
 * hier liegt der Datenexport.
 *
 * - GET /account/export               alle eigenen Daten als JSON
 * - GET /account/export/workouts.csv  alle Sätze als CSV
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { exportJson, exportWorkoutsCsv } from '../account/export.ts';
import { asUser, type Database } from '../db/client.ts';

export interface AccountRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

const fileName = (extension: string) =>
  `goldstein-training-${new Date().toISOString().slice(0, 10)}.${extension}`;

export function accountRoutes(app: FastifyInstance, { db }: AccountRouteOptions): void {
  // Ein Export liest viele Tabellen, das reicht für jeden echten Bedarf.
  const options = {
    preHandler: app.requireUser(),
    config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
  };

  app.get('/account/export', options, async (request, reply) => {
    const me = userId(request);
    const data = await asUser(db, me, (tx) => exportJson(tx, me));
    return reply
      .header('content-disposition', `attachment; filename="${fileName('json')}"`)
      .header('cache-control', 'no-store')
      .send(data);
  });

  app.get('/account/export/workouts.csv', options, async (request, reply) => {
    const me = userId(request);
    const csv = await asUser(db, me, (tx) => exportWorkoutsCsv(tx, me));
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="${fileName('csv')}"`)
      .header('cache-control', 'no-store')
      .send(csv);
  });
}
