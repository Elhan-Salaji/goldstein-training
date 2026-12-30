import { MILESTONE_METRIC_LABELS, milestoneRuleSchema } from '@gt/contracts';
import { MILESTONE_METRICS, parseRule } from '@gt/domain';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { importExercises, importMasterData } from '../../src/wger/import.ts';
import { transformExercise } from '../../src/wger/transform.ts';
import { testConfig } from '../config.ts';
import { bankdruecken, licenses } from '../fixtures/wger.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

/** Schlüssel des Test-Meilensteins (als Konstante, sonst hält gitleaks ihn für ein Geheimnis). */
const SLUG = 'erstes-bankdruecken-100';

interface Json {
  id?: string;
  key?: string;
  active?: boolean;
  exerciseName?: string | null;
  fields?: { field: string }[];
}

describe('Meilenstein-Regeln: Contracts und @gt/domain passen zusammen', () => {
  it('jeder Regeltyp hat eine Beschriftung und umgekehrt', () => {
    expect(Object.keys(MILESTONE_METRIC_LABELS).sort()).toEqual([...MILESTONE_METRICS].sort());
  });

  it('was das Schema annimmt, versteht auch parseRule', () => {
    for (const rule of [
      { metric: 'workout_count', threshold: 100 },
      {
        metric: 'exercise_max_reps',
        exerciseId: '0193a0a0-0000-7000-8000-000000000001',
        threshold: 1,
      },
    ]) {
      expect(milestoneRuleSchema.safeParse(rule).success).toBe(true);
      expect(parseRule(rule)).not.toBeNull();
    }
  });
});

describe.skipIf(!hasDatabase)('Meilensteine verwalten (Admin)', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let bench: string;
  const mailer = new MemoryMailer();
  const cookies = { anna: '', chef: '' };

  const call = (
    who: keyof typeof cookies,
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });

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
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    await app.ready();
    cookies.anna = (await signUpAndIn(app, mailer, 'anna@example.org')).cookie;
    const chef = await signUpAndIn(app, mailer, 'chef@example.org');
    cookies.chef = chef.cookie;
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [chef.id]);
    // Die 2FA-Einrichtung selbst testet auth.test.ts, hier reicht das Kennzeichen.
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [chef.id]);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const klimmzug = () => ({
    key: SLUG,
    name: '100 kg Bankdrücken',
    description: 'Einmal 100 kg gedrückt',
    rule: { metric: 'exercise_max_weight', exerciseId: bench, threshold: 100 },
  });

  it('nur Admins', async () => {
    expect((await call('anna', 'GET', '/admin/milestones')).statusCode).toBe(403);
    expect((await call('anna', 'POST', '/admin/milestones', klimmzug())).statusCode).toBe(403);
  });

  let id: string;

  it('anlegen mit Übungsregel, Audit-Eintrag, Schlüssel nur einmal', async () => {
    const response = await call('chef', 'POST', '/admin/milestones', klimmzug());
    expect(response.statusCode).toBe(201);
    const body = response.json() as Json;
    expect(body).toMatchObject({ key: SLUG, exerciseName: 'Bankdrücken LH' });
    id = body.id ?? '';
    const { rowCount } = await t.admin.query(
      `SELECT 1 FROM audit_log WHERE action = 'milestone.create' AND target_id = $1`,
      [id],
    );
    expect(rowCount).toBe(1);
    const again = await call('chef', 'POST', '/admin/milestones', klimmzug());
    expect(again.statusCode).toBe(400);
    expect((again.json() as Json).fields?.[0]?.field).toBe('key');
  });

  it('prüft Regel und Übung', async () => {
    const unknownMetric = await call('chef', 'POST', '/admin/milestones', {
      ...klimmzug(),
      key: 'kaputt',
      rule: { metric: 'gibt_es_nicht', threshold: 1 },
    });
    expect(unknownMetric.statusCode).toBe(400);
    const missingExercise = await call('chef', 'POST', '/admin/milestones', {
      ...klimmzug(),
      key: 'ohne-uebung',
      rule: { metric: 'exercise_max_reps', threshold: 1 },
    });
    expect(missingExercise.statusCode).toBe(400);
    const unknownExercise = await call('chef', 'POST', '/admin/milestones', {
      ...klimmzug(),
      key: 'fremde-uebung',
      rule: {
        metric: 'exercise_max_reps',
        exerciseId: '0193a0a0-0000-7000-8000-000000000099',
        threshold: 1,
      },
    });
    expect(unknownExercise.statusCode).toBe(400);
    expect((unknownExercise.json() as Json).fields?.[0]?.field).toBe('rule.exerciseId');
    const badKey = await call('chef', 'POST', '/admin/milestones', {
      ...klimmzug(),
      key: 'Groß Schreiben',
    });
    expect(badKey.statusCode).toBe(400);
  });

  it('deaktivieren: Nutzer sehen ihn nicht mehr, der Admin schon', async () => {
    const patched = await call('chef', 'PATCH', `/admin/milestones/${id}`, { active: false });
    expect((patched.json() as Json).active).toBe(false);
    const forUser = (await call('anna', 'GET', '/milestones')).json() as Json[];
    expect(forUser.map((entry) => entry.key)).not.toContain(SLUG);
    const forAdmin = (await call('chef', 'GET', '/admin/milestones')).json() as Json[];
    expect(forAdmin.map((entry) => entry.key)).toContain(SLUG);
  });

  it('Regel ändern, Schlüssel bleibt fest', async () => {
    const changed = await call('chef', 'PATCH', `/admin/milestones/${id}`, {
      active: true,
      rule: { metric: 'workout_count', threshold: 50 },
    });
    expect(changed.statusCode).toBe(200);
    expect((changed.json() as Json).exerciseName).toBeNull();
    const keyChange = await call('chef', 'PATCH', `/admin/milestones/${id}`, { key: 'neu' });
    expect(keyChange.statusCode).toBe(400);
    const forUser = (await call('anna', 'GET', '/milestones')).json() as Json[];
    expect(forUser.map((entry) => entry.key)).toContain(SLUG);
  });
});
