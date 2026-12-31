/**
 * Workouts (#57). Nur für angemeldete Nutzer, jeder sieht und ändert nur
 * seine eigenen.
 *
 * - GET/POST        /workouts           Verlauf (abgeschlossene) / starten
 * - GET             /workouts/active    laufendes Workout oder null
 * - GET             /workouts/calendar  Trainingstage eines Monats
 * - GET/PUT/DELETE  /workouts/:id       PUT ersetzt das ganze Workout; ein
 *                                       beendetes öffnet er nicht wieder (409)
 * - POST            /workouts/:id/finish
 */
import {
  calendarQuerySchema,
  exerciseIdParamsSchema as idParamsSchema,
  previousSetsQuerySchema,
  workoutFinishSchema,
  workoutInputSchema,
  workoutListQuerySchema,
  workoutStartSchema,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database } from '../db/client.ts';
import {
  activeWorkoutId,
  ALREADY_FINISHED,
  calendar,
  checkWorkout,
  deleteWorkout,
  finishWorkout,
  getPreviousSets,
  getWorkout,
  listWorkouts,
  replaceWorkout,
  startWorkout,
} from '../training/workouts.ts';
import type { StoredRecord } from '../training/records.ts';
import { fieldErrors, parseOr400, pgErrorCode } from './validation.ts';

const NOT_FOUND = { error: 'Workout nicht gefunden' };
const PG_UNIQUE_VIOLATION = '23505';

export interface WorkoutRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

const publicRecord = ({ exerciseId, type, value, setId }: StoredRecord) => ({
  exerciseId,
  type,
  value,
  setId,
});

export function workoutRoutes(app: FastifyInstance, { db }: WorkoutRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };

  app.get('/workouts', signedIn, async (request, reply) => {
    const query = parseOr400(workoutListQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => listWorkouts(tx, me, query));
  });

  app.get('/workouts/active', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, async (tx) => {
      const id = await activeWorkoutId(tx, me);
      return { workout: id === null ? null : await getWorkout(tx, me, id) };
    });
  });

  app.get('/workouts/calendar', signedIn, async (request, reply) => {
    const query = parseOr400(calendarQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => calendar(tx, me, query.month));
  });

  app.post('/workouts', signedIn, async (request, reply) => {
    const input = parseOr400(workoutStartSchema, request.body ?? {}, reply);
    if (input === undefined) return reply;
    if (input.startedAt !== undefined && Date.parse(input.startedAt) > Date.now() + 5 * 60_000) {
      return fieldErrors(reply, [
        { field: 'startedAt', message: 'Der Start liegt in der Zukunft.' },
      ]);
    }
    const me = userId(request);
    try {
      const result = await asUser(db, me, async (tx) => {
        const started = await startWorkout(tx, me, input);
        if ('created' in started || 'existing' in started) {
          const id = 'created' in started ? started.created : started.existing;
          return { ...started, workout: await getWorkout(tx, me, id) };
        }
        return started;
      });
      if ('active' in result) {
        return reply
          .code(409)
          .send({ error: 'Es läuft schon ein Workout.', activeWorkoutId: result.active });
      }
      if ('routineMissing' in result) {
        return fieldErrors(reply, [{ field: 'routineId', message: 'Routine nicht gefunden.' }]);
      }
      return reply.code('created' in result ? 201 : 200).send(result.workout);
    } catch (error) {
      // Die vorgegebene ID gehört schon einem anderen Datensatz.
      if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
        return reply.code(409).send({ error: 'Diese ID ist schon vergeben.' });
      }
      throw error;
    }
  });

  app.get('/workouts/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) => getWorkout(tx, me, params.id));
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/workouts/:id/previous-sets', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const query = params && parseOr400(previousSetsQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) =>
      getPreviousSets(tx, me, params.id, query.exerciseId),
    );
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.put('/workouts/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(workoutInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const errors = await checkWorkout(tx, input);
      if (errors.length > 0) return { errors };
      const changed = await replaceWorkout(tx, me, params.id, input);
      if (changed === null) return { missing: true };
      if (changed === 'finished') return { finished: true };
      return { workout: await getWorkout(tx, me, params.id) };
    });
    if ('errors' in result) return fieldErrors(reply, result.errors);
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('finished' in result) return reply.code(409).send({ error: ALREADY_FINISHED });
    return result.workout;
  });

  app.post('/workouts/:id/finish', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(workoutFinishSchema, request.body ?? {}, reply);
    if (params === undefined || input === undefined) return reply;
    if (input.endedAt !== undefined && Date.parse(input.endedAt) > Date.now() + 5 * 60_000) {
      return fieldErrors(reply, [{ field: 'endedAt', message: 'Das Ende liegt in der Zukunft.' }]);
    }
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const finished = await finishWorkout(tx, me, params.id, input.endedAt);
      if (!('done' in finished)) return finished;
      return { ...finished, workout: await getWorkout(tx, me, params.id) };
    });
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('noSets' in result) {
      return reply.code(409).send({ error: 'Hake mindestens einen Satz ab.' });
    }
    if ('tooEarly' in result) {
      return fieldErrors(reply, [{ field: 'endedAt', message: 'Das Ende liegt vor dem Start.' }]);
    }
    return {
      workout: result.workout,
      newRecords: result.newRecords.map(publicRecord),
      newMilestones: result.newMilestones,
    };
  });

  app.delete('/workouts/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const deleted = await asUser(db, me, (tx) => deleteWorkout(tx, me, params.id));
    return deleted ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });
}
