/**
 * Kontolöschung in allen Konstellationen über die Route (#288): Sie gelingt
 * immer und ganz, von der gelöschten Person bleibt nichts, der Verlauf ihrer
 * Kunden bleibt vollständig.
 */
import { HEALTH_DATA_CONSENT, TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

interface Json {
  id: string;
  name: string;
  exercises: { exerciseId: string; name: string; exerciseType: string }[];
  records: unknown[];
}

interface Person {
  cookie: string;
  id: string;
  email: string;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const cookiesOf = (response: { headers: Record<string, unknown> }): string =>
  [response.headers['set-cookie'] ?? []]
    .flat()
    .map((value) => String(value).split(';')[0] ?? '')
    .filter((value) => !value.endsWith('='))
    .join('; ');

/** TOTP nach RFC 6238, wie ihn eine Authenticator-App rechnet. */
const totp = (secret: string): string => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '')]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};

/** Bleibt nach der Löschung mit Frist: das Protokoll, ein Jahr. */
const KEPT_WITH_DEADLINE = ['audit_log'];

describe.skipIf(!hasDatabase)('Konto löschen', { timeout: 600_000 }, () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  let counter = 0;

  beforeAll(async () => {
    t = await createTestDatabase();
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '10000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const call = (who: Person, method: Method, url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: who.cookie },
    });
  const ok = async (who: Person, method: Method, url: string, payload?: object) => {
    const response = await call(who, method, url, payload);
    expect(response.statusCode, `${method} ${url} ${response.body}`).toBeLessThan(300);
    return response;
  };

  const person = async (role?: 'trainer' | 'admin'): Promise<Person> => {
    counter += 1;
    const email = `p${String(counter)}@example.org`;
    const session = await signUpAndIn(app, mailer, email);
    if (role !== undefined) {
      await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, $2)`, [
        session.id,
        role,
      ]);
      await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [
        session.id,
      ]);
    }
    return { ...session, email };
  };

  const deleteAccount = (who: Person) =>
    call(who, 'POST', '/api/auth/delete-user', { password: TEST_PASSWORD });

  const link = async (client: Person, trainer: Person): Promise<string> => {
    const asked = await ok(client, 'POST', '/trainer-links', {
      trainerEmail: trainer.email,
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    const id = asked.json<Json>().id;
    await ok(trainer, 'POST', `/trainer-links/${id}/accept`, {});
    return id;
  };

  const ownExercise = async (who: Person, name: string): Promise<string> =>
    (
      await ok(who, 'POST', '/exercises', {
        translations: { de: { name, instructions: 'Nur für mich notiert' } },
        exerciseType: 'weight_reps',
        categoryId: null,
        primaryMuscles: [],
        secondaryMuscles: [],
        equipment: [],
      })
    ).json<Json>().id;

  const sets = [{ metrics: { weight_kg: 60, reps: 8 }, completed: true }];
  const logWorkout = async (who: Person, exerciseId: string): Promise<string> => {
    const startedAt = new Date(Date.now() - 3_600_000).toISOString();
    const id = (await ok(who, 'POST', '/workouts', { startedAt })).json<Json>().id;
    await ok(who, 'PUT', `/workouts/${id}`, {
      name: 'Training',
      startedAt,
      exercises: [{ exerciseId, sets }],
    });
    await ok(who, 'POST', `/workouts/${id}/finish`, {});
    return id;
  };

  const assign = async (trainer: Person, client: Person, exerciseId: string): Promise<string> =>
    (
      await ok(trainer, 'POST', `/trainer/clients/${client.id}/routines`, {
        name: 'Plan',
        exercises: [{ exerciseId, sets: [{ targetMetrics: { weight_kg: 60, reps: 8 } }] }],
      })
    ).json<Json>().id;

  /** Tabellen, in denen Kennung oder Adresse noch irgendwo steht. */
  const leftovers = async (who: Person): Promise<string[]> => {
    const tables = await t.admin.query<{ name: string }>(
      `SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) AS name FROM pg_tables
       WHERE schemaname NOT IN ('pg_catalog', 'information_schema')`,
    );
    const found: string[] = [];
    for (const { name } of tables.rows) {
      if (KEPT_WITH_DEADLINE.some((kept) => name.endsWith(`.${kept}`))) continue;
      const hit = await t.admin.query(
        `SELECT 1 FROM ${name} r WHERE to_jsonb(r)::text LIKE $1 OR to_jsonb(r)::text LIKE $2 LIMIT 1`,
        [`%${who.id}%`, `%${who.email}%`],
      );
      if (hit.rowCount !== 0) found.push(name);
    }
    return found;
  };

  const expectGone = async (who: Person) => {
    const response = await deleteAccount(who);
    expect(response.statusCode, response.body).toBe(200);
    expect(await leftovers(who)).toEqual([]);
    const signIn = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      payload: { email: who.email, password: TEST_PASSWORD },
      headers: ORIGIN,
    });
    expect(signIn.statusCode).toBe(401);
    expect((await call(who, 'GET', '/me')).statusCode).toBe(401);
  };

  /** Trainer, dessen eigene Übung beim Kunden in Routine, Verlauf und Rekorden liegt. */
  const coached = async () => {
    const trainer = await person('trainer');
    const client = await person();
    const linkId = await link(client, trainer);
    const used = await ownExercise(trainer, 'Trainerzug');
    const unused = await ownExercise(trainer, 'Nur beim Trainer');
    const routineId = await assign(trainer, client, used);
    const workoutId = await logWorkout(client, used);
    await ok(trainer, 'POST', `/trainer/clients/${client.id}/workouts/${workoutId}/feedback`, {
      body: 'Notiz über den Kunden',
    });
    await logWorkout(trainer, used);
    return { trainer, client, linkId, used, unused, routineId, workoutId };
  };

  const expectHistoryIntact = async (seen: Awaited<ReturnType<typeof coached>>) => {
    const { client, used, routineId, workoutId } = seen;
    const named = [{ exerciseId: used, name: 'Trainerzug', exerciseType: 'weight_reps' }];
    const workout = (await ok(client, 'GET', `/workouts/${workoutId}`)).json<Json>();
    expect(workout.exercises).toMatchObject(named);
    const plan = (await ok(client, 'GET', `/routines/${routineId}`)).json<Json>();
    expect(plan.exercises).toMatchObject(named);
    const stats = (await ok(client, 'GET', `/stats/exercises/${used}`)).json<Json>();
    expect(stats.name).toBe('Trainerzug');
    expect(stats.records.length).toBeGreaterThan(0);
    const next = (await ok(client, 'POST', '/workouts', { routineId })).json<Json>();
    expect(next.exercises).toMatchObject(named);
    await ok(client, 'PUT', `/workouts/${workoutId}`, {
      name: 'Training',
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      endedAt: new Date(Date.now() - 1_800_000).toISOString(),
      exercises: [{ exerciseId: used, sets }],
    });
    await ok(client, 'DELETE', `/workouts/${next.id}`);
    const json = await ok(client, 'GET', '/account/export');
    expect(json.json<{ data: { referenced_exercise: unknown[] } }>().data).toMatchObject({
      referenced_exercise: [
        { exercise_id: used, name: 'Trainerzug', exercise_type: 'weight_reps' },
      ],
    });
    const csv = await ok(client, 'GET', '/account/export/workouts.csv');
    expect(csv.body).toContain('Trainerzug');
  };

  it('Trainer mit aktiver Betreuung und eigener Übung beim Kunden', async () => {
    const seen = await coached();
    await expectGone(seen.trainer);
    await expectHistoryIntact(seen);
    const rest = await t.admin.query<{ id: string }>(
      'SELECT id FROM exercise WHERE id = ANY ($1::uuid[])',
      [[seen.used, seen.unused]],
    );
    expect(rest.rows.map((row) => row.id)).toEqual([seen.used]);
    const texts = await t.admin.query<{ name: string; instructions: string }>(
      'SELECT name, instructions FROM exercise_translation WHERE exercise_id = $1',
      [seen.used],
    );
    expect(texts.rows).toEqual([{ name: 'Trainerzug', instructions: '' }]);
  });

  it('die zurückbehaltene Übung sieht sonst niemand, auch kein Admin', async () => {
    const seen = await coached();
    await expectGone(seen.trainer);
    const admin = await person('admin');
    const other = await person();
    for (const who of [seen.client, admin, other]) {
      expect((await call(who, 'GET', `/exercises/${seen.used}`)).statusCode).toBe(404);
      expect((await ok(who, 'GET', '/exercises?q=Trainerzug')).body).not.toContain(seen.used);
      // Nur wer sie in eigenen Daten hat, bekommt Name und Typ per ID.
      const byId = (await ok(who, 'GET', `/exercises?ids=${seen.used}`)).body;
      expect(byId.includes(seen.used)).toBe(who === seen.client);
      const client = await t.api.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.user_id', $1, true)", [who.id]);
        for (const [table, column] of [
          ['exercise', 'id'],
          ['exercise_translation', 'exercise_id'],
        ]) {
          const rows = await client.query(
            `SELECT 1 FROM ${table ?? ''} WHERE ${column ?? ''} = $1`,
            [seen.used],
          );
          expect(rows.rowCount, table).toBe(0);
        }
        const changed = await client.query(`UPDATE exercise SET status = 'active' WHERE id = $1`, [
          seen.used,
        ]);
        expect(changed.rowCount).toBe(0);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    }
    const patched = await call(admin, 'PATCH', `/admin/exercises/${seen.used}`, {
      status: 'active',
    });
    expect(patched.statusCode).toBe(404);
    expect((await call(other, 'GET', `/stats/exercises/${seen.used}`)).statusCode).toBe(404);
  });

  it('die verwaiste Zeile lässt sich auch als Eigentümer nicht wiederbeleben', async () => {
    const seen = await coached();
    await expectGone(seen.trainer);
    for (const change of [`status = 'active'`, 'deleted_at = NULL', `source = 'admin'`]) {
      await expect(
        t.admin.query(`UPDATE exercise SET ${change} WHERE id = $1`, [seen.used]),
        change,
      ).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('mit Zwei-Faktor und vertrautem Gerät bleibt kein Einmal-Token zurück', async () => {
    const who = await person();
    const enabled = await ok(who, 'POST', '/api/auth/two-factor/enable', {
      password: TEST_PASSWORD,
    });
    const secret = new URL(enabled.json<{ totpURI: string }>().totpURI).searchParams.get('secret');
    await ok(who, 'POST', '/api/auth/two-factor/verify-totp', { code: totp(secret ?? '') });
    const signIn = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      payload: { email: who.email, password: TEST_PASSWORD },
      headers: ORIGIN,
    });
    const verified = await app.inject({
      method: 'POST',
      url: '/api/auth/two-factor/verify-totp',
      payload: { code: totp(secret ?? ''), trustDevice: true },
      headers: { ...ORIGIN, cookie: cookiesOf(signIn) },
    });
    expect(verified.statusCode, verified.body).toBe(200);
    const before = await t.admin.query(
      'SELECT 1 FROM verification WHERE position($1 IN value) > 0',
      [who.id],
    );
    expect(before.rowCount).toBeGreaterThan(0);
    await expectGone({ ...who, cookie: cookiesOf(verified) });
  });

  it('Trainer nach beendeter Betreuung', async () => {
    const seen = await coached();
    await ok(seen.client, 'POST', `/trainer-links/${seen.linkId}/end`, {});
    await expectGone(seen.trainer);
    await expectHistoryIntact(seen);
  });

  it('Trainer ohne Kunden', async () => {
    const trainer = await person('trainer');
    const own = await ownExercise(trainer, 'Allein');
    await logWorkout(trainer, own);
    await expectGone(trainer);
    expect((await t.admin.query('SELECT 1 FROM exercise WHERE id = $1', [own])).rowCount).toBe(0);
  });

  it('danach lässt sich auch der Kunde löschen, die Restzeile geht mit', async () => {
    const seen = await coached();
    await expectGone(seen.trainer);
    await expectGone(seen.client);
    const rest = await t.admin.query('SELECT 1 FROM exercise WHERE id = $1', [seen.used]);
    expect(rest.rowCount).toBe(0);
  });

  it('die Adresse ist danach wieder registrierbar', async () => {
    const who = await person();
    await expectGone(who);
    const again = await signUpAndIn(app, mailer, who.email);
    expect(again.id).not.toBe(who.id);
  });

  it('Kunde mit Trainer, Einwilligungen, Körpermaßen und Community', async () => {
    const seen = await coached();
    const { client, trainer, workoutId } = seen;
    const friend = await person();
    const blocked = await person();
    for (const [who, username] of [
      [client, 'kunde.a'],
      [friend, 'freund.a'],
      [blocked, 'block.a'],
    ] as const) {
      await ok(who, 'PUT', '/profile', { username, displayName: 'Person', privacy: 'public' });
    }
    await t.admin.query(`UPDATE feature_flag SET enabled = true WHERE key = 'koerpermasse'`);
    await ok(client, 'POST', '/consents', {
      purpose: 'health_data',
      version: HEALTH_DATA_CONSENT.version,
    });
    await ok(client, 'PUT', `/workouts/${workoutId}/visibility`, { visibility: 'public' });
    await ok(friend, 'POST', `/profiles/${client.id}/follow`);
    await ok(client, 'POST', `/profiles/${friend.id}/follow`);
    await ok(client, 'POST', `/profiles/${blocked.id}/block`);
    await ok(friend, 'PUT', `/workouts/${workoutId}/like`);
    await ok(friend, 'POST', `/workouts/${workoutId}/comments`, { body: 'Stark' });
    await ok(friend, 'POST', '/reports', {
      targetType: 'workout',
      targetId: workoutId,
      reason: 'Test',
    });
    await ok(client, 'POST', '/reports', { targetType: 'user', targetId: friend.id, reason: 'x' });
    await expectGone(client);
    await expectGone(friend);
    await expectGone(blocked);
    await expectGone(trainer);
  });

  it('Admin, der gesperrt, entschieden, vergeben und fremde Übungen benutzt hat', async () => {
    const admin = await person('admin');
    const offender = await person();
    const reporter = await person();
    await ok(offender, 'PUT', '/profile', {
      username: 'sperre.a',
      displayName: 'Person',
      privacy: 'public',
    });
    await ok(reporter, 'PUT', '/profile', {
      username: 'melder.a',
      displayName: 'Person',
      privacy: 'public',
    });
    const report = await ok(reporter, 'POST', '/reports', {
      targetType: 'user',
      targetId: offender.id,
      reason: 'x',
    });
    await ok(admin, 'POST', `/admin/reports/${report.json<Json>().id}/decision`, {
      decision: 'ban',
      reason: 'Verstoß',
    });
    await t.admin.query(
      `INSERT INTO user_role (user_id, role, granted_by) VALUES ($1, 'trainer', $2)`,
      [reporter.id, admin.id],
    );
    await t.admin.query(
      `INSERT INTO feature_flag (key, enabled, updated_by) VALUES ('probe', true, $1)`,
      [admin.id],
    );
    // Admins sehen fremde eigene Übungen und können sie verwenden.
    const foreign = await ownExercise(reporter, 'Fremdübung');
    const mine = await logWorkout(admin, foreign);
    await expectGone(reporter);
    expect((await ok(admin, 'GET', `/workouts/${mine}`)).body).toContain('Fremdübung');
    await expectGone(admin);
    // Die Sperre bleibt bestehen, nur ohne Angabe, wer sie verhängt hat.
    const ban = await t.admin.query('SELECT banned_by FROM user_ban WHERE user_id = $1', [
      offender.id,
    ]);
    expect(ban.rows).toEqual([{ banned_by: null }]);
  });

  it('scheitert das Löschen, bleibt alles wie vorher', async () => {
    const seen = await coached();
    await t.admin.query(`
      CREATE FUNCTION public.probe_abbruch() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'Abbruch'; END $$;
      CREATE TRIGGER zz_probe AFTER DELETE ON "user" FOR EACH ROW EXECUTE FUNCTION public.probe_abbruch();
    `);
    try {
      expect((await deleteAccount(seen.trainer)).statusCode).toBe(500);
      await ok(seen.trainer, 'GET', '/me');
      const state = await t.admin.query(
        `SELECT (SELECT count(*) FROM "user" WHERE id = $1)::int AS users,
                (SELECT count(*) FROM account WHERE user_id = $1)::int AS accounts,
                (SELECT count(*) FROM exercise WHERE owner_id = $1)::int AS exercises`,
        [seen.trainer.id],
      );
      expect(state.rows).toEqual([{ users: 1, accounts: 1, exercises: 2 }]);
    } finally {
      await t.admin.query('DROP TRIGGER zz_probe ON "user"; DROP FUNCTION public.probe_abbruch()');
    }
    await expectGone(seen.trainer);
  });
});
