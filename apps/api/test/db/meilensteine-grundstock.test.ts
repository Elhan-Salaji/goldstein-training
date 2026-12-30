/**
 * Grundstock an Meilensteinen aus Migration 0032 (#123): Ein neuer Server hat
 * gültige, aktive Meilensteine, und das erste Workout löst einen aus.
 */
import { milestoneRuleSchema } from '@gt/contracts';
import { parseRule } from '@gt/domain';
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

describe.skipIf(!hasDatabase)('Grundstock an Meilensteinen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let cookie = '';
  let bench = '';
  const mailer = new MemoryMailer();

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie },
    });

  beforeAll(async () => {
    t = await createTestDatabase();
    await importMasterData(t.migrator.db, [
      { id: 4, name: 'Pectoralis major', is_front: true },
      { id: 5, name: 'Triceps brachii', is_front: false },
    ]);
    const item = transformExercise(bankdruecken, licenses);
    if (item === null) throw new Error('Fixture ungültig');
    await importExercises(t.migrator.db, [item]);
    bench = (await t.admin.query<{ id: string }>('SELECT id FROM exercise')).rows[0]?.id ?? '';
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
    cookie = (await signUpAndIn(app, mailer, 'anna@example.org')).cookie;
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('alle Regeln sind gültig, ohne Übungsbezug und aktiv', async () => {
    const { rows } = await t.admin.query<{ key: string; rule: unknown; active: boolean }>(
      'SELECT key, rule, active FROM milestone_definition ORDER BY key',
    );
    expect(rows.length).toBe(13);
    for (const row of rows) {
      expect(row.active, row.key).toBe(true);
      expect(milestoneRuleSchema.safeParse(row.rule).success, row.key).toBe(true);
      expect(parseRule(row.rule), row.key).not.toBeNull();
      expect(JSON.stringify(row.rule)).not.toContain('exerciseId');
    }
  });

  it('Nutzer sehen sie mit Fortschritt, das erste Workout löst „Erstes Workout“ aus', async () => {
    // Ohne Fortschritt: gleiche Art zusammen, kleinstes Ziel zuerst.
    const list = (await call('GET', '/milestones')).json() as { key: string }[];
    expect(list.map((entry) => entry.key)).toEqual([
      'erstes-workout',
      'workouts-10',
      'workouts-25',
      'workouts-50',
      'workouts-100',
      'workouts-250',
      'serie-4-wochen',
      'serie-12-wochen',
      'serie-26-wochen',
      'serie-52-wochen',
      'volumen-10-t',
      'volumen-100-t',
      'volumen-1000-t',
    ]);

    const started = (await call('POST', '/workouts', {})).json() as {
      id: string;
      startedAt: string;
    };
    await call('PUT', `/workouts/${started.id}`, {
      name: 'Erstes Training',
      startedAt: started.startedAt,
      exercises: [
        { exerciseId: bench, sets: [{ metrics: { weight_kg: 40, reps: 10 }, completed: true }] },
      ],
    });
    const finished = (await call('POST', `/workouts/${started.id}/finish`, {})).json() as {
      newMilestones: { key: string }[];
    };
    expect(finished.newMilestones.map((entry) => entry.key)).toEqual(['erstes-workout']);
  });
});
