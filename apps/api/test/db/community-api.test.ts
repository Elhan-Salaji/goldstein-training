import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { asUser } from '../../src/db/client.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

type Who = 'anna' | 'ben' | 'cara' | 'dora' | 'admin';
type Json = Record<string, unknown> & {
  id?: string;
  error?: string;
  visibility?: string;
  fields?: { field: string; message: string }[];
};

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe.skipIf(!hasDatabase)('Community-API', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  let log = '';
  const cookies: Record<Who, string> = { anna: '', ben: '', cara: '', dora: '', admin: '' };
  const ids: Record<Who, string> = { anna: '', ben: '', cara: '', dora: '', admin: '' };
  const workouts = { annaPublic: '', benFollowers: '', benPrivate: '' };

  const call = (
    who: Who,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ): Promise<LightMyRequestResponse> =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });
  const json = async (response: Promise<LightMyRequestResponse>) => (await response).json() as Json;

  const profileOf = (who: Who, privacy: string) =>
    call(who, 'PUT', '/profile', {
      username: `${who}_${privacy}`,
      displayName: who[0]?.toUpperCase() + who.slice(1),
      privacy,
    });

  /** Abgeschlossenes Workout mit einem Satz, optional mit Notiz. */
  const finishedWorkout = async (who: Who, name: string, notes = '') => {
    const started = await json(call(who, 'POST', '/workouts', { startedAt: hoursAgo(3) }));
    const id = started.id ?? '';
    await call(who, 'PUT', `/workouts/${id}`, {
      name,
      notes,
      startedAt: hoursAgo(3),
      exercises: [
        {
          exerciseId: bench,
          notes: 'Schulter links',
          sets: [{ metrics: { weight_kg: 70, reps: 8 }, completed: true }],
        },
      ],
    });
    await call(who, 'POST', `/workouts/${id}/finish`, {});
    return id;
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    await importExercises(t.migrator.db, [item]);
    bench = (await t.admin.query<{ id: string }>(`SELECT id FROM exercise`)).rows[0]?.id ?? '';

    const config = testConfig();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: { level: 'error', stream: { write: (line: string) => void (log += line) } },
      services: { db: t.api.db, auth, mailer },
    });
    await app.ready();
    for (const who of Object.keys(cookies) as Who[]) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
    }
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [ids.admin]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [ids.admin]);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe('Profil', () => {
    it('erst ohne Profil, dann mit eindeutigem Nutzernamen', async () => {
      expect((await call('anna', 'GET', '/profile')).json()).toBeNull();
      const invalid = await call('anna', 'PUT', '/profile', {
        username: 'a b',
        displayName: 'Anna',
        privacy: 'public',
      });
      expect(invalid.statusCode).toBe(400);
      expect((await profileOf('anna', 'public')).statusCode).toBe(200);
      const taken = await call('cara', 'PUT', '/profile', {
        username: 'ANNA_PUBLIC',
        displayName: 'Cara',
        privacy: 'public',
      });
      expect(taken.statusCode).toBe(400);
      expect((taken.json() as Json).fields?.[0]?.field).toBe('username');
      expect((await profileOf('ben', 'followers')).statusCode).toBe(200);
      expect((await profileOf('admin', 'private')).statusCode).toBe(200);
    });

    it('Suche findet nach Name, nicht sich selbst', async () => {
      const found = (await call('ben', 'GET', '/profiles?q=ann')).json() as { userId: string }[];
      expect(found.map((entry) => entry.userId)).toEqual([ids.anna]);
      const self = (await call('anna', 'GET', '/profiles?q=anna')).json() as unknown[];
      expect(self).toEqual([]);
    });

    it('neue Workouts übernehmen die Sichtbarkeit des Profils, ohne Profil privat', async () => {
      workouts.annaPublic = await finishedWorkout('anna', 'Push', 'Knie zwickt seit Montag');
      workouts.benFollowers = await finishedWorkout('ben', 'Pull');
      workouts.benPrivate = await finishedWorkout('ben', 'Geheim');
      await call('ben', 'PUT', `/workouts/${workouts.benPrivate}/visibility`, {
        visibility: 'private',
      });
      const visibility = async (who: Who, id: string) =>
        (await json(call(who, 'GET', `/community/workouts/${id}`))).visibility;
      expect(await visibility('anna', workouts.annaPublic)).toBe('public');
      expect(await visibility('ben', workouts.benFollowers)).toBe('followers');
      expect(await visibility('ben', workouts.benPrivate)).toBe('private');
      // Ohne Profil nichts für andere freigeben.
      const doraWorkout = await finishedWorkout('dora', 'Ohne Profil');
      expect(await visibility('dora', doraWorkout)).toBe('private');
      const denied = await call('dora', 'PUT', `/workouts/${doraWorkout}/visibility`, {
        visibility: 'public',
      });
      expect(denied.statusCode).toBe(403);
    });
  });

  describe('Folgen und Feed', () => {
    it('ohne eigenes Profil kein Folgen', async () => {
      expect((await call('cara', 'POST', `/profiles/${ids.anna}/follow`)).statusCode).toBe(403);
      expect((await profileOf('cara', 'private')).statusCode).toBe(200);
    });

    it('öffentlich sofort, sonst Anfrage bis zum Annehmen', async () => {
      expect(await json(call('cara', 'POST', `/profiles/${ids.anna}/follow`))).toEqual({
        status: 'accepted',
      });
      expect(await json(call('cara', 'POST', `/profiles/${ids.ben}/follow`))).toEqual({
        status: 'pending',
      });
      const requests = (await call('ben', 'GET', '/follow-requests')).json() as {
        userId: string;
      }[];
      expect(requests.map((entry) => entry.userId)).toEqual([ids.cara]);
      // Bis zum Annehmen sieht Cara nur Annas Workout.
      const before = (await call('cara', 'GET', '/feed')).json() as { id: string }[];
      expect(before.map((entry) => entry.id)).toEqual([workouts.annaPublic]);
      expect((await call('ben', 'POST', `/follow-requests/${ids.cara}/accept`)).statusCode).toBe(
        204,
      );
      const profile = await json(call('cara', 'GET', `/profiles/${ids.ben}`));
      expect(profile).toMatchObject({ followers: 1, relation: { following: 'accepted' } });
    });

    it('Feed zeigt Gefolgte nach Sichtbarkeit, private nie', async () => {
      const feed = (await call('cara', 'GET', '/feed')).json() as {
        id: string;
        author: { username: string };
        recordCount: number;
      }[];
      expect(feed.map((entry) => entry.id).sort()).toEqual(
        [workouts.annaPublic, workouts.benFollowers].sort(),
      );
      expect(feed.find((entry) => entry.id === workouts.annaPublic)?.author.username).toBe(
        'anna_public',
      );
      // Rekorde eines sichtbaren Workouts sind sichtbar.
      expect(feed.find((entry) => entry.id === workouts.annaPublic)?.recordCount).toBeGreaterThan(
        0,
      );
      expect(
        (await call('cara', 'GET', `/community/workouts/${workouts.benPrivate}`)).statusCode,
      ).toBe(404);
      // Dora folgt niemandem: Bens Follower-Workout bleibt verborgen.
      expect(
        (await call('dora', 'GET', `/community/workouts/${workouts.benFollowers}`)).statusCode,
      ).toBe(404);
    });

    it('Profil zeigt nur sichtbare Workouts, Feed den wichtigsten Rekord, Follower-Liste', async () => {
      // Cara folgt Ben: Follower-Workout sichtbar, privates nicht.
      expect(await json(call('cara', 'GET', `/profiles/${ids.ben}`))).toMatchObject({
        workouts: 1,
      });
      expect(await json(call('ben', 'GET', `/profiles/${ids.ben}`))).toMatchObject({ workouts: 2 });
      const list = (await call('cara', 'GET', `/profiles/${ids.ben}/workouts`)).json() as {
        id: string;
      }[];
      expect(list.map((entry) => entry.id)).toEqual([workouts.benFollowers]);
      // Dora folgt Ben nicht.
      expect((await call('dora', 'GET', `/profiles/${ids.ben}/workouts`)).json()).toEqual([]);
      const feed = (await call('cara', 'GET', '/feed')).json() as {
        id: string;
        topRecord: { type: string; exerciseName: string; weightKg: number; reps: number } | null;
      }[];
      expect(feed.find((entry) => entry.id === workouts.annaPublic)?.topRecord).toMatchObject({
        type: 'heaviest_weight',
        exerciseName: 'Bankdrücken LH',
        weightKg: 70,
        reps: 8,
      });
      expect((await call('ben', 'GET', '/followers')).json()).toEqual([
        { userId: ids.cara, username: 'cara_private', displayName: 'Cara' },
      ]);
    });

    it('eigene Übungen anderer: Name im Workout, aber nicht in Suche und Detail', async () => {
      const own = await json(
        call('anna', 'POST', '/exercises', {
          translations: { de: { name: 'Annas Spezialzug' } },
          exerciseType: 'weight_reps',
        }),
      );
      const started = await json(call('anna', 'POST', '/workouts', { startedAt: hoursAgo(1) }));
      await call('anna', 'PUT', `/workouts/${started.id ?? ''}`, {
        name: 'Spezial',
        startedAt: hoursAgo(1),
        exercises: [
          {
            exerciseId: own.id,
            sets: [{ metrics: { weight_kg: 20, reps: 10 }, completed: true }],
          },
        ],
      });
      await call('anna', 'POST', `/workouts/${started.id ?? ''}/finish`, {});
      const detail = await json(call('cara', 'GET', `/community/workouts/${started.id ?? ''}`));
      expect(detail).toMatchObject({
        exerciseNames: ['Annas Spezialzug'],
        exercises: [{ name: 'Annas Spezialzug', exerciseType: 'weight_reps', thumbnail: null }],
        topRecord: { exerciseName: 'Annas Spezialzug' },
      });
      expect((await call('cara', 'GET', `/exercises/${own.id ?? ''}`)).statusCode).toBe(404);
      expect(await json(call('cara', 'GET', '/exercises?q=Spezialzug'))).toMatchObject({
        total: 0,
      });
      // Wer das Workout nicht sieht, bekommt auch den Namen nicht.
      await call('anna', 'PUT', `/workouts/${started.id ?? ''}/visibility`, {
        visibility: 'private',
      });
      const hidden = await asUser(t.api.db, ids.cara, (tx) =>
        tx.execute(sql`select * from app.shared_exercise_labels(array[${own.id ?? ''}]::uuid[])`),
      );
      expect(hidden.rows).toEqual([]);
      await call('anna', 'DELETE', `/workouts/${started.id ?? ''}`);
    });

    it('Notizen stehen nie in der Community', async () => {
      const response = await call('cara', 'GET', `/community/workouts/${workouts.annaPublic}`);
      expect(response.statusCode).toBe(200);
      expect(response.body).not.toContain('Knie zwickt');
      expect(response.body).not.toContain('Schulter links');
      expect(response.body).not.toContain('previousSets');
      const feed = await call('cara', 'GET', '/feed');
      expect(feed.body).not.toContain('Knie zwickt');
    });
  });

  describe('Likes und Kommentare', () => {
    let comment: string;

    it('Like und Kommentar bei sichtbaren Workouts', async () => {
      expect((await call('cara', 'PUT', `/workouts/${workouts.annaPublic}/like`)).statusCode).toBe(
        204,
      );
      // Doppelt ist dasselbe.
      expect((await call('cara', 'PUT', `/workouts/${workouts.annaPublic}/like`)).statusCode).toBe(
        204,
      );
      const created = await call('cara', 'POST', `/workouts/${workouts.annaPublic}/comments`, {
        body: 'Stark!',
      });
      expect(created.statusCode).toBe(201);
      comment = (created.json() as Json).id ?? '';
      expect(
        await json(call('anna', 'GET', `/community/workouts/${workouts.annaPublic}`)),
      ).toMatchObject({ likes: 1, likedByMe: false, comments: 1 });
      const list = (await call('anna', 'GET', `/workouts/${workouts.annaPublic}/comments`)).json();
      expect(list).toMatchObject([
        { body: 'Stark!', author: { username: 'cara_private' }, canDelete: true, hidden: false },
      ]);
    });

    it('nichts bei unsichtbaren Workouts (IDOR)', async () => {
      await profileOf('dora', 'public');
      for (const [method, url, payload] of [
        ['PUT', `/workouts/${workouts.benPrivate}/like`, undefined],
        ['POST', `/workouts/${workouts.benPrivate}/comments`, { body: 'Hallo' }],
        ['GET', `/workouts/${workouts.benPrivate}/comments`, undefined],
        ['GET', `/workouts/${workouts.benFollowers}/comments`, undefined],
        ['DELETE', `/comments/${comment}`, undefined],
      ] as const) {
        expect((await call('dora', method, url, payload)).statusCode, url).toBe(404);
      }
      // Ändern geht nur am eigenen Workout.
      expect(
        (
          await call('dora', 'PUT', `/workouts/${workouts.annaPublic}/visibility`, {
            visibility: 'private',
          })
        ).statusCode,
      ).toBe(404);
    });
  });

  describe('Blockieren', () => {
    it('beendet Follows und blendet alles aus, Liste mit Namen', async () => {
      expect((await call('anna', 'POST', `/profiles/${ids.cara}/block`)).statusCode).toBe(204);
      expect((await call('cara', 'GET', `/profiles/${ids.anna}`)).statusCode).toBe(404);
      expect(
        (await call('cara', 'GET', `/community/workouts/${workouts.annaPublic}`)).statusCode,
      ).toBe(404);
      const feed = (await call('cara', 'GET', '/feed')).json() as { id: string }[];
      expect(feed.map((entry) => entry.id)).not.toContain(workouts.annaPublic);
      // Caras Kommentar und Like unter Annas Workout sind weg.
      expect(
        (await call('anna', 'GET', `/workouts/${workouts.annaPublic}/comments`)).json(),
      ).toEqual([]);
      expect((await call('anna', 'GET', '/blocks')).json()).toEqual([
        { userId: ids.cara, username: 'cara_private', displayName: 'Cara' },
      ]);
      expect(
        await json(call('anna', 'GET', `/community/workouts/${workouts.annaPublic}`)),
      ).toMatchObject({ likes: 0, comments: 0 });
      expect((await call('anna', 'DELETE', `/profiles/${ids.cara}/block`)).statusCode).toBe(204);
      // Das Folgen ist weg und kommt nicht von selbst zurück.
      expect(await json(call('cara', 'GET', `/profiles/${ids.anna}`))).toMatchObject({
        relation: { following: 'none' },
      });
    });

    it('unbekannte Nutzer und sich selbst nicht', async () => {
      expect(
        (await call('anna', 'POST', `/profiles/01938a6e-0000-7000-8000-0000000000ff/block`))
          .statusCode,
      ).toBe(404);
      expect((await call('anna', 'POST', `/profiles/${ids.anna}/block`)).statusCode).toBe(400);
    });
  });

  describe('Melden, Moderation und Sperren', () => {
    let doraComment: string;
    let commentReport: string;

    it('melden, was man sieht, nicht Eigenes', async () => {
      doraComment =
        (
          await json(
            call('dora', 'POST', `/workouts/${workouts.annaPublic}/comments`, { body: 'Spam!!' }),
          )
        ).id ?? '';
      const first = await call('anna', 'POST', '/reports', {
        targetType: 'comment',
        targetId: doraComment,
        reason: 'Werbung',
      });
      expect(first.statusCode).toBe(201);
      commentReport = (first.json() as Json).id ?? '';
      const again = await json(
        call('anna', 'POST', '/reports', {
          targetType: 'comment',
          targetId: doraComment,
          reason: 'Werbung',
        }),
      );
      expect(again.id).toBe(commentReport);
      expect(
        (
          await call('anna', 'POST', '/reports', {
            targetType: 'workout',
            targetId: workouts.annaPublic,
            reason: 'Test',
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await call('dora', 'POST', '/reports', {
            targetType: 'workout',
            targetId: workouts.benPrivate,
            reason: 'Test',
          })
        ).statusCode,
      ).toBe(404);
    });

    it('nur Admins moderieren', async () => {
      expect((await call('anna', 'GET', '/admin/reports')).statusCode).toBe(403);
      const open = (await call('admin', 'GET', '/admin/reports')).json() as {
        id: string;
        preview: string;
        targetUser: { userId: string } | null;
      }[];
      expect(open).toEqual([
        expect.objectContaining({
          id: commentReport,
          preview: 'Spam!!',
          targetUser: expect.objectContaining({ userId: ids.dora }),
        }),
      ]);
    });

    it('Ausblenden und Sperren brauchen eine Begründung (#115)', async () => {
      const missing = await call('admin', 'POST', `/admin/reports/${commentReport}/decision`, {
        decision: 'hide',
      });
      expect(missing.statusCode).toBe(400);
      expect((missing.json() as Json).fields?.map((field) => field.field)).toEqual(['reason']);
    });

    it('Admins sehen nur die Konten, die an einer Meldung beteiligt sind (#115)', async () => {
      const visible = await asUser(t.api.db, ids.admin, (tx) =>
        tx.execute<{ id: string }>(sql`SELECT id FROM "user"`),
      );
      expect(visible.rows.map((row) => row.id).sort()).toEqual(
        [ids.admin, ids.anna, ids.dora].sort(),
      );
    });

    it('Kommentar ausblenden: nur der Autor sieht ihn noch', async () => {
      const before = mailer.sent.length;
      const decided = await call('admin', 'POST', `/admin/reports/${commentReport}/decision`, {
        decision: 'hide',
        reason: 'Werbung für fremde Angebote',
      });
      expect(decided.statusCode).toBe(204);
      // Begründung an Dora, Ergebnis an Anna, die gemeldet hat (DSA Art. 16 und 17).
      const mails = mailer.sent.slice(before);
      expect(mails.map((mail) => mail.to).sort()).toEqual(['anna@example.org', 'dora@example.org']);
      expect(mailer.lastTo('dora@example.org')?.text).toContain(
        'Begründung: Werbung für fremde Angebote',
      );
      expect(mailer.lastTo('dora@example.org')?.text).toContain('„Spam!!“');
      expect(mailer.lastTo('dora@example.org')?.text).toContain('Anlass: eine Meldung vom');
      expect(mailer.lastTo('anna@example.org')?.subject).toBe('Deine Meldung wurde geprüft');
      const forCara = (
        await call('cara', 'GET', `/workouts/${workouts.annaPublic}/comments`)
      ).json() as { id: string }[];
      expect(forCara.map((entry) => entry.id)).not.toContain(doraComment);
      const forDora = (
        await call('dora', 'GET', `/workouts/${workouts.annaPublic}/comments`)
      ).json() as { id: string; hidden: boolean }[];
      expect(forDora.find((entry) => entry.id === doraComment)?.hidden).toBe(true);
      // Auch die Eigentümerin des Workouts sieht ihn nicht mehr.
      const forAnna = (
        await call('anna', 'GET', `/workouts/${workouts.annaPublic}/comments`)
      ).json() as { id: string }[];
      expect(forAnna.map((entry) => entry.id)).not.toContain(doraComment);
      // Ein zweites Mal geht nicht.
      expect(
        (
          await call('admin', 'POST', `/admin/reports/${commentReport}/decision`, {
            decision: 'dismiss',
          })
        ).statusCode,
      ).toBe(409);
    });

    it('Sperren beendet Sitzungen und verhindert die Anmeldung, Aufheben erlaubt sie wieder', async () => {
      const reported = await json(
        call('anna', 'POST', '/reports', {
          targetType: 'user',
          targetId: ids.dora,
          reason: 'Wiederholt Spam',
        }),
      );
      const banned = await call('admin', 'POST', `/admin/reports/${reported.id ?? ''}/decision`, {
        decision: 'ban',
        reason: 'Wiederholt Spam',
      });
      expect(banned.statusCode).toBe(204);
      expect(mailer.lastTo('dora@example.org')?.subject).toBe('Dein Konto wurde gesperrt');
      expect((await call('dora', 'GET', '/me')).statusCode).toBe(401);
      const signIn = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        payload: { email: 'dora@example.org', password: TEST_PASSWORD },
        headers: ORIGIN,
      });
      expect(signIn.statusCode).toBe(403);
      expect((signIn.json() as { code?: string }).code).toBe('BANNED_USER');
      expect((await call('admin', 'GET', '/admin/bans')).json()).toMatchObject([
        { user: { userId: ids.dora }, reason: 'Wiederholt Spam' },
      ]);

      expect((await call('admin', 'DELETE', `/admin/bans/${ids.dora}`)).statusCode).toBe(204);
      const again = await app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        payload: { email: 'dora@example.org', password: TEST_PASSWORD },
        headers: ORIGIN,
      });
      expect(again.statusCode).toBe(200);

      const audit = await t.admin.query<{ action: string }>(
        `SELECT action FROM audit_log
         WHERE actor_id = $1 AND action NOT IN ('registrierung', 'anmeldung') ORDER BY id`,
        [ids.admin],
      );
      expect(audit.rows.map((row) => row.action)).toEqual([
        'comment.hide',
        'report.hide',
        'user.ban',
        'report.ban',
        'user.unban',
      ]);
    });

    it('loggt bei gescheiterter Mail zur Moderation keine Adresse', async () => {
      const comment = await json(
        call('ben', 'POST', `/workouts/${workouts.annaPublic}/comments`, { body: 'Nochmal' }),
      );
      const report = await json(
        call('anna', 'POST', '/reports', {
          targetType: 'comment',
          targetId: comment.id,
          reason: 'Werbung',
        }),
      );
      const send = vi.spyOn(mailer, 'send').mockRejectedValue(
        Object.assign(new Error('550 <ben@example.org> abgelehnt'), {
          code: 'EENVELOPE',
          response: '550 <ben@example.org>',
        }),
      );
      const decided = await call('admin', 'POST', `/admin/reports/${report.id ?? ''}/decision`, {
        decision: 'dismiss',
        reason: 'Kein Verstoß',
      });
      send.mockRestore();
      expect(decided.statusCode).toBe(204);
      expect(log).toContain('Mail zur Moderation nicht zugestellt');
      expect(log).toContain('EENVELOPE');
      expect(log).not.toContain('@example.org');
    });
  });

  it('Kommentare haben ein Rate-Limit', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 25; index += 1) {
      statuses.push(
        (
          await call('ben', 'POST', `/workouts/${workouts.benFollowers}/comments`, {
            body: `Nummer ${String(index)}`,
          })
        ).statusCode,
      );
    }
    expect(statuses).toContain(429);
  });
});
