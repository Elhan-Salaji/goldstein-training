/**
 * Community (#96). Alle Routen nur angemeldet. Folgen, Liken, Kommentieren
 * und Melden brauchen ein eigenes Profil. Was nicht sichtbar ist, antwortet
 * mit 404, so verrät die API nicht, ob es existiert.
 * Profil und Kommentare prüft der Wortfilter (community/wortfilter.ts).
 *
 * - GET  /profile, PUT /profile                    eigenes Profil
 * - GET  /profiles/:userId/workouts                sichtbare Workouts einer Person
 * - GET  /followers                                eigene Follower
 * - GET  /profiles?q=, GET /profiles/:userId       suchen, ansehen
 * - POST|DELETE /profiles/:userId/follow           folgen, nicht mehr folgen
 * - POST|DELETE /profiles/:userId/block            blockieren, aufheben; GET /blocks
 * - GET  /follow-requests, POST …/:userId/accept|decline, DELETE /followers/:userId
 * - GET  /feed, GET /community/workouts/:id, PUT /workouts/:id/visibility
 * - PUT|DELETE /workouts/:id/like, GET|POST /workouts/:id/comments, DELETE /comments/:id
 * - POST /reports
 * - Admin: GET /admin/reports, POST /admin/reports/:id/decision, GET /admin/bans,
 *   DELETE /admin/bans/:userId
 */
import {
  commentIdParamsSchema,
  commentInputSchema,
  decisionMailParamsSchema,
  type DecisionMailResult,
  exerciseIdParamsSchema as idParamsSchema,
  feedQuerySchema,
  profileInputSchema,
  profileSearchQuerySchema,
  reportDecisionSchema,
  reportIdParamsSchema,
  reportInputSchema,
  reportListQuerySchema,
  userIdParamsSchema,
  visibilityInputSchema,
  type ReportReceipt,
  type VisibilityResult,
} from '@gt/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { asUser, type Database, type Transaction } from '../db/client.ts';
import {
  decideReport,
  createReport,
  listBans,
  listReports,
  unban,
} from '../community/moderation.ts';
import {
  acceptFollower,
  blockedPeople,
  blockUser,
  followers,
  followRequests,
  followUser,
  getProfile,
  hasProfile,
  removeFollower,
  saveProfile,
  searchProfiles,
  unblockUser,
  unfollowUser,
} from '../community/people.ts';
import {
  addComment,
  comments,
  communityWorkout,
  deleteComment,
  feed,
  filteredOfOwn,
  like,
  setVisibility,
  unlike,
  workoutsOf,
} from '../community/workouts.ts';
import {
  claimDecisionMail,
  finishDecisionMail,
  storeDecisionMails,
  unsentDecisionMails,
  type PendingMail,
} from '../community/decision-mail.ts';
import type { ReportNotifier } from '../community/report-mail.ts';
import { isOffensive } from '../community/wortfilter.ts';
import { smtpErrorFields } from '../log.ts';
import type { Mailer } from '../mail.ts';
import { fieldErrors, parseOr400, pgErrorCode, PG_FOREIGN_KEY_VIOLATION } from './validation.ts';

export interface CommunityRouteOptions {
  db: Database;
  mailer: Mailer;
  /** Antworten auf Mails der Moderation (info@goldsteinpt.de). */
  replyTo: string;
  /** Hinweis an den Betreiber bei neuen Meldungen. */
  reports: ReportNotifier;
}

const PG_UNIQUE_VIOLATION = '23505';
const NOT_FOUND = { error: 'Nicht gefunden.' };
const NEEDS_PROFILE = { error: 'Lege zuerst ein Profil mit Nutzernamen an.' };

const FILTERED = {
  username: 'Dieser Nutzername enthält ein Wort, das wir nicht zulassen. Bitte wähl einen anderen.',
  displayName: 'Dein Anzeigename enthält ein Wort, das wir nicht zulassen. Bitte ändere ihn.',
  bio: 'Dein Profiltext enthält ein Wort, das wir nicht zulassen. Bitte formulier ihn um.',
  body: 'Dein Kommentar enthält ein Wort, das wir nicht zulassen. Bitte formulier ihn um.',
};

const userId = (request: FastifyRequest): string => {
  if (request.currentUser === null) throw new Error('requireUser fehlt vor der Route');
  return request.currentUser.id;
};

export function communityRoutes(
  app: FastifyInstance,
  { db, mailer, replyTo, reports }: CommunityRouteOptions,
): void {
  const signedIn = { preHandler: app.requireUser() };
  const admin = { preHandler: app.requireUser({ role: 'admin' }) };
  const limited = (max: number, timeWindow: string) => ({
    ...signedIn,
    config: { rateLimit: { max, timeWindow } },
  });

  /** Nur mit eigenem Profil: null heißt, es fehlt (403 NEEDS_PROFILE). */
  const withProfile = async <T>(
    request: FastifyRequest,
    work: (tx: Transaction, me: string) => Promise<T>,
  ): Promise<{ value: T } | null> => {
    const me = userId(request);
    return asUser(db, me, async (tx) =>
      (await hasProfile(tx, me)) ? { value: await work(tx, me) } : null,
    );
  };

  // --- Profil -----------------------------------------------------------------

  app.get('/profile', signedIn, async (request) => {
    const me = userId(request);
    // null: noch kein Profil, die App bietet dann das Anlegen an.
    return asUser(db, me, (tx) => getProfile(tx, me, me));
  });

  app.put('/profile', limited(20, '1 hour'), async (request, reply) => {
    const input = parseOr400(profileInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const rejected = (['username', 'displayName', 'bio'] as const)
      .filter((field) => isOffensive(input[field]))
      .map((field) => ({ field, message: FILTERED[field] }));
    if (rejected.length > 0) return fieldErrors(reply, rejected);
    const me = userId(request);
    try {
      return await asUser(db, me, async (tx) => {
        await saveProfile(tx, me, input);
        return getProfile(tx, me, me);
      });
    } catch (error) {
      if (pgErrorCode(error) !== PG_UNIQUE_VIOLATION) throw error;
      return fieldErrors(reply, [
        { field: 'username', message: 'Dieser Nutzername ist schon vergeben.' },
      ]);
    }
  });

  app.get('/profiles', signedIn, async (request, reply) => {
    const query = parseOr400(profileSearchQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => searchProfiles(tx, me, query.q));
  });

  app.get('/profiles/:userId', signedIn, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) => getProfile(tx, me, params.userId));
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.get('/profiles/:userId/workouts', signedIn, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    const query = params && parseOr400(feedQuerySchema, request.query, reply);
    if (params === undefined || query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => workoutsOf(tx, me, params.userId, query));
  });

  // --- Folgen -----------------------------------------------------------------

  app.get('/followers', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => followers(tx, me));
  });

  app.post('/profiles/:userId/follow', limited(60, '1 hour'), async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const result = await withProfile(request, (tx, me) => followUser(tx, me, params.userId));
    if (result === null) return reply.code(403).send(NEEDS_PROFILE);
    return 'missing' in result.value ? reply.code(404).send(NOT_FOUND) : result.value;
  });

  app.delete('/profiles/:userId/follow', signedIn, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    await asUser(db, me, (tx) => unfollowUser(tx, me, params.userId));
    return reply.code(204).send();
  });

  app.get('/follow-requests', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => followRequests(tx, me));
  });

  app.post('/follow-requests/:userId/accept', signedIn, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const accepted = await asUser(db, me, (tx) => acceptFollower(tx, me, params.userId));
    return accepted ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });

  for (const path of ['/follow-requests/:userId/decline', '/followers/:userId']) {
    app.route({
      method: path.startsWith('/followers') ? 'DELETE' : 'POST',
      url: path,
      ...signedIn,
      handler: async (request, reply) => {
        const params = parseOr400(userIdParamsSchema, request.params, reply);
        if (params === undefined) return reply;
        const me = userId(request);
        await asUser(db, me, (tx) => removeFollower(tx, me, params.userId));
        return reply.code(204).send();
      },
    });
  }

  // --- Blockieren ---------------------------------------------------------------

  app.post('/profiles/:userId/block', limited(30, '1 hour'), async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    if (params.userId === me) return reply.code(400).send({ error: 'Das bist du selbst.' });
    try {
      await asUser(db, me, (tx) => blockUser(tx, me, params.userId));
    } catch (error) {
      if (pgErrorCode(error) === PG_FOREIGN_KEY_VIOLATION) return reply.code(404).send(NOT_FOUND);
      throw error;
    }
    return reply.code(204).send();
  });

  app.delete('/profiles/:userId/block', signedIn, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    await asUser(db, me, (tx) => unblockUser(tx, me, params.userId));
    return reply.code(204).send();
  });

  app.get('/blocks', signedIn, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => blockedPeople(tx));
  });

  // --- Feed und Workouts --------------------------------------------------------

  app.get('/feed', signedIn, async (request, reply) => {
    const query = parseOr400(feedQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => feed(tx, me, query));
  });

  app.get('/community/workouts/:id', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const found = await asUser(db, me, (tx) => communityWorkout(tx, me, params.id));
    return found ?? reply.code(404).send(NOT_FOUND);
  });

  app.put('/workouts/:id/visibility', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(visibilityInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      // Für andere sichtbar nur mit Profil, sonst stünde kein Name daneben.
      if (input.visibility !== 'private' && !(await hasProfile(tx, me))) return 'profile';
      if (!(await setVisibility(tx, me, params.id, input.visibility))) return 'missing';
      // Der Autor erfährt beim Teilen, was andere nur als *** sehen (Art. 17 DSA).
      return { filtered: await filteredOfOwn(tx, me, params.id) };
    });
    if (result === 'profile') return reply.code(403).send(NEEDS_PROFILE);
    if (result === 'missing') return reply.code(404).send(NOT_FOUND);
    const answer: VisibilityResult = { visibility: input.visibility, ...result };
    if (answer.filtered === undefined) delete answer.filtered;
    return answer;
  });

  // --- Likes und Kommentare -----------------------------------------------------

  app.put('/workouts/:id/like', limited(120, '1 minute'), async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const result = await withProfile(request, (tx, me) => like(tx, me, params.id));
    if (result === null) return reply.code(403).send(NEEDS_PROFILE);
    return result.value ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });

  app.delete('/workouts/:id/like', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    await asUser(db, me, (tx) => unlike(tx, me, params.id));
    return reply.code(204).send();
  });

  app.get('/workouts/:id/comments', signedIn, async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const list = await asUser(db, me, (tx) => comments(tx, me, params.id));
    return list ?? reply.code(404).send(NOT_FOUND);
  });

  app.post('/workouts/:id/comments', limited(20, '1 minute'), async (request, reply) => {
    const params = parseOr400(idParamsSchema, request.params, reply);
    const input = params && parseOr400(commentInputSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const result = await withProfile(request, (tx, me) =>
      addComment(tx, me, params.id, input.body),
    );
    if (result === null) return reply.code(403).send(NEEDS_PROFILE);
    if (result.value === null) return reply.code(404).send(NOT_FOUND);
    if (result.value === 'rejected') {
      // Auch als error: Die App zeigt beim Kommentar nur diese Meldung.
      return fieldErrors(reply, [{ field: 'body', message: FILTERED.body }], FILTERED.body);
    }
    return reply.code(201).send(result.value);
  });

  app.delete('/comments/:id', signedIn, async (request, reply) => {
    const params = parseOr400(commentIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const deleted = await asUser(db, me, (tx) => deleteComment(tx, params.id));
    return deleted ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });

  // --- Melden -------------------------------------------------------------------

  app.post('/reports', limited(10, '1 hour'), async (request, reply) => {
    const input = parseOr400(reportInputSchema, request.body, reply);
    if (input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, (tx) => createReport(tx, me, input));
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('own' in result) return reply.code(400).send({ error: 'Eigenes lässt sich nicht melden.' });
    if ('tooLong' in result) {
      const message =
        result.tooLong > 0
          ? `Zur offenen Meldung passen noch höchstens ${String(result.tooLong)} Zeichen.`
          : 'Zur offenen Meldung passt keine weitere Begründung. Schreib uns an info@goldsteinpt.de.';
      return fieldErrors(reply, [{ field: 'details', message }]);
    }
    // Erst nach dem Speichern, die Meldung bleibt auch ohne Mail bestehen.
    if (result.fresh || result.upgraded) {
      const { targetType, reason } = input;
      // Bei einer Hochstufung zählt, wann der schwerere Vorwurf kam.
      const createdAt = result.fresh ? result.createdAt : new Date();
      await reports.notify({ targetType, reason, createdAt });
    }
    const receipt: ReportReceipt = {
      id: result.id,
      receivedAt: result.createdAt.toISOString(),
      ...(result.supplemented ? { supplemented: true } : {}),
    };
    return reply.code(201).send(receipt);
  });

  // --- Moderation (Admin) ---------------------------------------------------------

  /** Sendet und hält den Stand fest. Ins Log nur Kennungen, nie Adressen. */
  const deliver = async (request: FastifyRequest, me: string, mail: PendingMail) => {
    const sent = await mailer.send(mail.message).then(
      () => true,
      (error: unknown) => {
        const { reportId, recipient } = mail;
        request.log.error(
          { ...smtpErrorFields(error), reportId, recipient },
          'Mail zur Moderation nicht zugestellt',
        );
        return false;
      },
    );
    await asUser(db, me, (tx) => finishDecisionMail(tx, mail, sent));
    return sent;
  };

  app.get('/admin/reports', admin, async (request, reply) => {
    const query = parseOr400(reportListQuerySchema, request.query, reply);
    if (query === undefined) return reply;
    const me = userId(request);
    return asUser(db, me, (tx) => listReports(tx, query.status));
  });

  app.post('/admin/reports/:id/decision', admin, async (request, reply) => {
    const params = parseOr400(reportIdParamsSchema, request.params, reply);
    const input = params && parseOr400(reportDecisionSchema, request.body, reply);
    if (params === undefined || input === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, async (tx) => {
      const decided = await decideReport(tx, me, params.id, input.decision, input.reason ?? '');
      if (!('done' in decided)) return decided;
      // Entscheidung und Mails zusammen speichern, sonst ginge eine Mail spurlos verloren.
      return { mails: await storeDecisionMails(tx, params.id, decided.facts, replyTo) };
    });
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('notAllowed' in result) return reply.code(409).send({ error: result.notAllowed });
    // Erst nach dem Speichern. Scheitert eine Mail, bleibt die Entscheidung bestehen.
    for (const mail of result.mails) await deliver(request, me, mail);
    return reply.code(204).send();
  });

  app.get('/admin/decision-mails', admin, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => unsentDecisionMails(tx));
  });

  app.post('/admin/reports/:id/mails/:recipient/resend', admin, async (request, reply) => {
    const params = parseOr400(decisionMailParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const result = await asUser(db, me, (tx) =>
      claimDecisionMail(tx, me, params.id, params.recipient, replyTo),
    );
    if ('missing' in result) return reply.code(404).send(NOT_FOUND);
    if ('notAllowed' in result) return reply.code(409).send({ error: result.notAllowed });
    const answer: DecisionMailResult = {
      state: (await deliver(request, me, result.mail)) ? 'sent' : 'failed',
    };
    return answer;
  });

  app.get('/admin/bans', admin, async (request) => {
    const me = userId(request);
    return asUser(db, me, (tx) => listBans(tx));
  });

  app.delete('/admin/bans/:userId', admin, async (request, reply) => {
    const params = parseOr400(userIdParamsSchema, request.params, reply);
    if (params === undefined) return reply;
    const me = userId(request);
    const removed = await asUser(db, me, (tx) => unban(tx, me, params.userId));
    return removed ? reply.code(204).send() : reply.code(404).send(NOT_FOUND);
  });
}
