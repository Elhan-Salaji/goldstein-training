/**
 * Einwilligungen und Körpermaße (#59). Jeder sieht und ändert nur seine
 * eigenen. Werte und Einwilligungen tauchen nie im Log auf (Fastify loggt
 * keine Bodies).
 *
 * - GET               /consents                 aktive Einwilligungen
 * - POST              /consents                 erteilen (health_data, aktuelle Version)
 * - DELETE            /consents/:purpose        widerrufen; health_data löscht alle Körpermaße
 * - GET/POST          /body-measurements
 * - DELETE            /body-measurements/:id
 *
 * Ist der Schalter "koerpermasse" aus (#110), lehnt die API neue Einwilligungen
 * für Gesundheitsdaten und neue Werte mit 404 ab. Ansehen, Löschen und Widerruf
 * bleiben immer möglich, damit niemand an seinen Daten vorbeikommt.
 */
import {
  bodyMeasurementInputSchema,
  bodyMeasurementQuerySchema,
  consentInputSchema,
  consentPurposeParamsSchema,
  exerciseIdParamsSchema as idParamsSchema,
  HEALTH_DATA_CONSENT,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  activeConsents,
  addMeasurement,
  deleteMeasurement,
  grantConsent,
  listMeasurements,
  revokeConsent,
} from '../body/body.ts';
import { asUser, type Database } from '../db/client.ts';
import { FEATURE_OFF, featureEnabled } from '../features/flags.ts';
import { parseOr400 } from './validation.ts';

export interface BodyRouteOptions {
  db: Database;
}

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

const NO_CONSENT = {
  error: 'Für Körpermaße brauchen wir deine Einwilligung.',
  consent: HEALTH_DATA_CONSENT,
};

export function bodyRoutes(app: FastifyInstance, { db }: BodyRouteOptions): void {
  const signedIn = { preHandler: app.requireUser() };

  app.get('/consents', signedIn, (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => activeConsents(tx, me));
  });

  app.post('/consents', signedIn, async (request, reply) => {
    const input = parseOr400(consentInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    // Bisher gibt es nur die Einwilligung health_data, sie gehört zu den Körpermaßen.
    if (!(await asUser(db, me, (tx) => featureEnabled(tx, 'koerpermasse')))) {
      return reply.code(404).send(FEATURE_OFF);
    }
    return reply
      .code(201)
      .send(await asUser(db, me, (tx) => grantConsent(tx, me, input.purpose, input.version)));
  });

  app.delete('/consents/:purpose', signedIn, async (request, reply) => {
    const params = parseOr400(consentPurposeParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, (tx) => revokeConsent(tx, me, params.purpose));
    return result ?? reply.code(404).send({ error: 'Keine aktive Einwilligung' });
  });

  app.get('/body-measurements', signedIn, async (request, reply) => {
    const query = parseOr400(bodyMeasurementQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => listMeasurements(tx, me, query));
  });

  app.post('/body-measurements', signedIn, async (request, reply) => {
    const input = parseOr400(bodyMeasurementInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    if (!(await asUser(db, me, (tx) => featureEnabled(tx, 'koerpermasse')))) {
      return reply.code(404).send(FEATURE_OFF);
    }
    const saved = await asUser(db, me, (tx) => addMeasurement(tx, me, input));
    return saved === null ? reply.code(403).send(NO_CONSENT) : reply.code(201).send(saved);
  });

  app.delete('/body-measurements/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const deleted = await asUser(db, me, (tx) => deleteMeasurement(tx, me, params.id));
    return deleted
      ? reply.code(204).send()
      : reply.code(404).send({ error: 'Wert nicht gefunden' });
  });
}
