/**
 * Trainer und Kunden (#93).
 *
 * Kunde (angemeldet):
 * - GET  /trainer-links                 eigene Verbindungen (als Kunde und als Trainer)
 * - POST /trainer-links                 Trainer per E-Mail anfragen, Freigabe erteilen
 * - POST /trainer-links/:id/end         beenden (Kunde widerruft damit die Freigabe)
 * - GET  /workouts/:id/feedback         Feedback zu einem Workout
 *
 * Trainer (Rolle trainer, Zwei-Faktor):
 * - POST /trainer-links/:id/accept|decline
 * - GET  /trainer/clients/:clientId/workouts[/:workoutId], /stats, /routines[/:routineId],
 *        /body-measurements
 * - POST /trainer/clients/:clientId/routines             Routine zuweisen
 * - PUT  /trainer/clients/:clientId/routines/:routineId  zugewiesene Routine ändern
 * - POST /trainer/clients/:clientId/workouts/:workoutId/feedback
 *
 * Für fremde oder beendete Kunden antworten die Trainer-Routen mit 404, so
 * verrät die API nicht, ob es den Kunden gibt.
 */
import {
  bodyMeasurementQuerySchema,
  clientParamsSchema,
  clientRoutineParamsSchema,
  clientWorkoutParamsSchema,
  exerciseIdParamsSchema as idParamsSchema,
  feedbackInputSchema,
  linkIdParamsSchema,
  monthStatsQuerySchema,
  routineInputSchema,
  statRangeQuerySchema,
  trainerRequestSchema,
  workoutListQuerySchema,
} from '@gt/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { asUser, type Database, type Transaction } from '../db/client.ts';
import { listMeasurements } from '../body/body.ts';
import { FEATURE_OFF, featureEnabled } from '../features/flags.ts';
import {
  addFeedback,
  audit,
  decide,
  endLink,
  isActiveClient,
  listFeedback,
  listLinks,
  requestTrainer,
  type ChangeResult,
} from '../trainer/links.ts';
import {
  assignRoutine,
  checkRoutine,
  getRoutine,
  listRoutines,
  replaceRoutine,
} from '../training/routines.ts';
import { monthStats, overviewStats } from '../training/stats.ts';
import { getWorkout, listWorkouts } from '../training/workouts.ts';
import { fieldErrors, parseOr400 } from './validation.ts';

export interface TrainerRouteOptions {
  db: Database;
}

const NOT_FOUND = { error: 'Nicht gefunden.' };

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

function sendChange(reply: FastifyReply, result: ChangeResult) {
  if ('missing' in result) return reply.code(404).send(NOT_FOUND);
  if ('notAllowed' in result) {
    return reply.code(409).send({ error: 'Das geht in diesem Zustand nicht.' });
  }
  return result.link;
}

export function trainerRoutes(app: FastifyInstance, { db }: TrainerRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };
  const trainer = { preHandler: app.requireUser({ role: 'trainer' }) };

  /** Trainer-Routen: erst prüfen, ob der Kunde aktiv verbunden ist. */
  const forClient = async <T>(
    request: FastifyRequest,
    clientId: string,
    work: (tx: Transaction, me: string) => Promise<T>,
  ): Promise<T | null> => {
    const me = userId(request);
    return asUser(db, me, async (tx) =>
      (await isActiveClient(tx, clientId)) ? work(tx, me) : null,
    );
  };

  // --- Kunde ------------------------------------------------------------------

  app.get('/trainer-links', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listLinks(tx, me));
  });

  app.post(
    '/trainer-links',
    { ...signedIn, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const input = parseOr400(trainerRequestSchema, request.body, reply);
      if (input === undefined) return reply;
      const me = userId(request);
      const result = await asUser(db, me, (tx) => requestTrainer(tx, me, input.trainerEmail));
      if ('notFound' in result) {
        return fieldErrors(reply, [
          { field: 'trainerEmail', message: 'Unter dieser Adresse gibt es keinen Trainer.' },
        ]);
      }
      if ('self' in result) {
        return fieldErrors(reply, [
          { field: 'trainerEmail', message: 'Du kannst dich nicht selbst anfragen.' },
        ]);
      }
      if ('exists' in result) {
        return reply.code(409).send({ error: 'Bei diesem Trainer gibt es schon eine Anfrage.' });
      }
      return reply.code(201).send(result.link);
    },
  );

  app.post('/trainer-links/:id/end', signedIn, async (request, reply) => {
    const params = parseOr400(linkIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    return sendChange(reply, await asUser(db, me, (tx) => endLink(tx, me, params.id)));
  });

  app.get('/workouts/:id/feedback', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => listFeedback(tx, params.id));
  });

  // --- Trainer ----------------------------------------------------------------

  for (const [path, status] of [
    ['accept', 'active'],
    ['decline', 'declined'],
  ] as const) {
    app.post(`/trainer-links/:id/${path}`, trainer, async (request, reply) => {
      const params = parseOr400(linkIdParamsSchema, request.params, reply);
      if (params === undefined) return reply;
      const me = userId(request);
      return sendChange(reply, await asUser(db, me, (tx) => decide(tx, me, params.id, status)));
    });
  }

  app.get('/trainer/clients/:clientId/workouts', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    const query = params && parseOr400(workoutListQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const list = await forClient(request, params.clientId, (tx) =>
      listWorkouts(tx, params.clientId, query),
    );
    return list ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/workouts/:workoutId', trainer, async (request, reply) => {
    const params = parseOr400(clientWorkoutParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const found = await forClient(request, params.clientId, (tx) =>
      getWorkout(tx, params.clientId, params.workoutId),
    );
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/stats', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    const query = params && parseOr400(statRangeQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const stats = await forClient(request, params.clientId, (tx) =>
      overviewStats(tx, query.range, params.clientId),
    );
    return stats ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/stats/month', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    const query = params && parseOr400(monthStatsQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const stats = await forClient(request, params.clientId, (tx) =>
      monthStats(tx, params.clientId, query.month),
    );
    return stats ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/routines', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const list = await forClient(request, params.clientId, (tx) =>
      listRoutines(tx, params.clientId),
    );
    return list ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/routines/:routineId', trainer, async (request, reply) => {
    const params = parseOr400(clientRoutineParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const found = await forClient(request, params.clientId, (tx) =>
      getRoutine(tx, params.clientId, params.routineId),
    );
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/trainer/clients/:clientId/body-measurements', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    const query = params && parseOr400(bodyMeasurementQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    // Abgeschaltete Körpermaße sieht auch der Trainer nicht (#110).
    if (!(await asUser(db, userId(request), (tx) => featureEnabled(tx, 'koerpermasse')))) {
      return reply.code(404).send(FEATURE_OFF);
    }
    const list = await forClient(request, params.clientId, (tx) =>
      listMeasurements(tx, params.clientId, query),
    );
    return list ?? reply.code(404).send(NOT_FOUND);
  });

  app.post('/trainer/clients/:clientId/routines', trainer, async (request, reply) => {
    const params = parseOr400(clientParamsSchema, request.params, reply);
    const input = params && parseOr400(routineInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    // Ordner des Kunden sieht der Trainer nicht, zugewiesene Routinen liegen ohne Ordner.
    const routineInput = { ...input, folderId: null };
    const result = await forClient(request, params.clientId, async (tx, me) => {
      const errors = await checkRoutine(tx, params.clientId, routineInput);
      if (errors.length > 0) return { errors };
      const id = await assignRoutine(tx, me, params.clientId, routineInput);
      if (id === null) return { gone: true as const };
      await audit(tx, me, 'trainer_link.assign_routine', id, { clientId: params.clientId });
      return { routine: await getRoutine(tx, params.clientId, id) };
    });
    if (result === null || 'gone' in result) return reply.code(404).send(NOT_FOUND);
    if ('errors' in result) return fieldErrors(reply, result.errors);
    return reply.code(201).send(result.routine);
  });

  app.put('/trainer/clients/:clientId/routines/:routineId', trainer, async (request, reply) => {
    const params = parseOr400(clientRoutineParamsSchema, request.params, reply);
    const input = params && parseOr400(routineInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const result = await forClient(request, params.clientId, async (tx, me) => {
      const current = await getRoutine(tx, params.clientId, params.routineId);
      if (current === null || !current.assignedByTrainer) return { missing: true as const };
      // Der Ordner bleibt, wie der Kunde ihn gewählt hat.
      const routineInput = { ...input, folderId: current.folderId };
      const errors = await checkRoutine(
        tx,
        params.clientId,
        { ...routineInput, folderId: null },
        params.routineId,
      );
      if (errors.length > 0) return { errors };
      // RLS lässt nur Routinen zu, die dieser Trainer zugewiesen hat.
      const changed = await replaceRoutine(tx, params.clientId, params.routineId, routineInput);
      if (!changed) return { missing: true as const };
      await audit(tx, me, 'trainer_link.update_routine', params.routineId, {
        clientId: params.clientId,
      });
      return { routine: await getRoutine(tx, params.clientId, params.routineId) };
    });
    if (result === null || 'missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('errors' in result) return fieldErrors(reply, result.errors);
    return result.routine;
  });

  app.post(
    '/trainer/clients/:clientId/workouts/:workoutId/feedback',
    trainer,
    async (request, reply) => {
      const params = parseOr400(clientWorkoutParamsSchema, request.params, reply);
      const input = params && parseOr400(feedbackInputSchema, request.body, reply);
      if (params === undefined || input === undefined) return reply;
      const result = await forClient(request, params.clientId, async (tx, me) => {
        const found = await getWorkout(tx, params.clientId, params.workoutId);
        if (found === null) return null;
        await addFeedback(tx, me, params.clientId, params.workoutId, input.body);
        return listFeedback(tx, params.workoutId);
      });
      return result === null ? reply.code(404).send(NOT_FOUND) : reply.code(201).send(result);
    },
  );
}
