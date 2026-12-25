/**
 * Schalter für Funktionen (#110): Körpermaße sind zum Start aus. Admins
 * schalten um, die API sperrt dann nur Neues, eigene Daten bleiben erreichbar.
 */
import { FEATURE_DISABLED, HEALTH_DATA_CONSENT, TRAINER_SHARING_CONSENT } from '@gt/contracts';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

interface Json {
  id?: string;
  code?: string;
  key?: string;
  enabled?: boolean;
  features?: Record<string, boolean>;
}

describe.skipIf(!hasDatabase)('Schalter für Funktionen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const users = {
    anna: { cookie: '', id: '' },
    chef: { cookie: '', id: '' },
    trainer: { cookie: '', id: '' },
  };

  const call = (
    who: keyof typeof users,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: users[who].cookie },
    });

  const grant = () =>
    call('anna', 'POST', '/consents', {
      purpose: 'health_data',
      version: HEALTH_DATA_CONSENT.version,
    });
  const weight = () =>
    call('anna', 'POST', '/body-measurements', {
      metricKey: 'body_weight_kg',
      value: 72.5,
      measuredAt: new Date().toISOString(),
    });
  const toggle = (who: keyof typeof users, enabled: boolean) =>
    call(who, 'PUT', '/admin/features/koerpermasse', { enabled });
  const features = async () => ((await call('anna', 'GET', '/me')).json() as Json).features;

  beforeAll(async () => {
    t = await createTestDatabase();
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
    for (const name of ['anna', 'chef', 'trainer'] as const) {
      Object.assign(users[name], await signUpAndIn(app, mailer, `${name}@example.org`));
    }
    await t.admin.query(
      `INSERT INTO user_role (user_id, role) VALUES ($1, 'admin'), ($2, 'trainer')`,
      [users.chef.id, users.trainer.id],
    );
    // Die 2FA-Einrichtung selbst testet auth.test.ts, hier reicht das Kennzeichen.
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = ANY($1)`, [
      [users.chef.id, users.trainer.id],
    ]);
    const link = await call('anna', 'POST', '/trainer-links', {
      trainerEmail: 'trainer@example.org',
      consentVersion: TRAINER_SHARING_CONSENT.version,
    });
    const linkId = (link.json() as Json).id ?? '';
    expect((await call('trainer', 'POST', `/trainer-links/${linkId}/accept`)).statusCode).toBe(200);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('Körpermaße sind nach der Migration aus, /me sagt es der App', async () => {
    expect(await features()).toEqual({ koerpermasse: false });
  });

  it('ohne Schalter keine neue Einwilligung, keine neuen Werte, keine Trainer-Ansicht', async () => {
    const consent = await grant();
    expect(consent.statusCode).toBe(404);
    expect((consent.json() as Json).code).toBe(FEATURE_DISABLED);
    expect((await weight()).statusCode).toBe(404);
    const trainerView = await call(
      'trainer',
      'GET',
      `/trainer/clients/${users.anna.id}/body-measurements`,
    );
    expect(trainerView.statusCode).toBe(404);
    expect((trainerView.json() as Json).code).toBe(FEATURE_DISABLED);
  });

  it('nur Admins mit 2FA sehen und schalten', async () => {
    expect((await call('anna', 'GET', '/admin/features')).statusCode).toBe(403);
    expect((await toggle('anna', true)).statusCode).toBe(403);
    expect((await toggle('trainer', true)).statusCode).toBe(403);

    const list = await call('chef', 'GET', '/admin/features');
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject([{ key: 'koerpermasse', enabled: false }]);

    expect(
      (await call('chef', 'PUT', '/admin/features/gibt-es-nicht', { enabled: true })).statusCode,
    ).toBe(400);
    expect(
      (await call('chef', 'PUT', '/admin/features/koerpermasse', { enabled: 'ja' })).statusCode,
    ).toBe(400);
  });

  it('eingeschaltet funktioniert alles, das Audit-Log hält fest, wer es war', async () => {
    const on = await toggle('chef', true);
    expect(on.statusCode).toBe(200);
    expect(on.json()).toMatchObject({ key: 'koerpermasse', enabled: true });
    expect(await features()).toEqual({ koerpermasse: true });

    expect((await grant()).statusCode).toBe(201);
    expect((await weight()).statusCode).toBe(201);
    const trainerView = await call(
      'trainer',
      'GET',
      `/trainer/clients/${users.anna.id}/body-measurements`,
    );
    expect(trainerView.statusCode).toBe(200);

    const audit = await t.admin.query(
      `SELECT actor_id, action, target_id FROM audit_log WHERE target_type = 'feature'`,
    );
    expect(audit.rows).toEqual([
      { actor_id: users.chef.id, action: 'feature.enable', target_id: 'koerpermasse' },
    ]);
  });

  it('wieder aus: eigene Werte ansehen, löschen und widerrufen geht weiter', async () => {
    expect((await toggle('chef', false)).statusCode).toBe(200);
    expect((await weight()).statusCode).toBe(404);

    const own = await call('anna', 'GET', '/body-measurements');
    expect(own.statusCode).toBe(200);
    const [first] = own.json() as Json[];
    expect(first?.id).toBeDefined();
    expect((await call('anna', 'DELETE', `/body-measurements/${first?.id ?? ''}`)).statusCode).toBe(
      204,
    );
    expect((await call('anna', 'DELETE', '/consents/health_data')).statusCode).toBe(200);
  });
});
