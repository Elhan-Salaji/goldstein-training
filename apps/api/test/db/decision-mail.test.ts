/** Gescheiterte Entscheidungsmails: sichtbar für Admins und erneut sendbar. */
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { asUser } from '../../src/db/client.ts';
import { decisionMail } from '../../src/db/schema/index.ts';
import { MailError, MemoryMailer, type MailMessage } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { pgErrorCode } from '../../src/routes/validation.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn } from './session.ts';

type Who = 'anna' | 'ben' | 'admin';

/** Lehnt Mails an die Adressen in down ab und braucht wie ein Server etwas Zeit. */
class FlakyMailer extends MemoryMailer {
  readonly down = new Set<string>();

  override async send(message: MailMessage): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (this.down.has(message.to)) {
      throw new MailError(Object.assign(new Error(message.to), { code: 'EENVELOPE' }));
    }
    await super.send(message);
  }
}

describe.skipIf(!hasDatabase)('Moderation: Versandstand der Entscheidungsmails', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new FlakyMailer();
  let log = '';
  const cookies: Record<Who, string> = { anna: '', ben: '', admin: '' };
  const ids: Record<Who, string> = { anna: '', ben: '', admin: '' };
  let reportId = '';

  const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    app.inject({
      method,
      url,
      ...(payload === undefined ? {} : { payload }),
      headers: { ...ORIGIN, cookie: cookies[who] },
    });
  const unsent = async () =>
    (await call('admin', 'GET', '/admin/decision-mails')).json() as object[];
  const resend = (recipient: string, id = reportId) =>
    call('admin', 'POST', `/admin/reports/${id}/mails/${recipient}/resend`);
  const to = (who: Who) => mailer.sent.filter((mail) => mail.to === `${who}@example.org`);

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
    app = await buildApp({
      config,
      logger: { level: 'error', stream: { write: (line: string) => void (log += line) } },
      services: { db: t.api.db, auth, mailer, outbox: inlineOutbox },
    });
    await app.ready();
    for (const who of Object.keys(cookies) as Who[]) {
      const session = await signUpAndIn(app, mailer, `${who}@example.org`);
      cookies[who] = session.cookie;
      ids[who] = session.id;
    }
    await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [ids.admin]);
    await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [ids.admin]);
    for (const who of ['anna', 'ben'] as const) {
      await call(who, 'PUT', '/profile', {
        username: `${who}_public`,
        displayName: who,
        bio: '',
        privacy: 'public',
      });
    }
    const filed = await call('anna', 'POST', '/reports', {
      targetType: 'user',
      targetId: ids.ben,
      reason: 'Beleidigend',
    });
    reportId = (filed.json() as { id: string }).id;
    mailer.sent.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it('Scheitert der Versand, bleibt die Entscheidung und die Mail steht als gescheitert da', async () => {
    mailer.down.add('ben@example.org');
    const decided = await call('admin', 'POST', `/admin/reports/${reportId}/decision`, {
      decision: 'ban',
      reason: 'Mehrfache Beleidigungen.',
    });
    expect(decided.statusCode).toBe(204);
    expect(await unsent()).toMatchObject([
      { reportId, recipient: 'affected', state: 'failed', targetType: 'user' },
    ]);
    expect(to('anna')).toHaveLength(1);
    expect(log).toContain('EENVELOPE');
    expect(log).toContain(reportId);
    expect(log).not.toContain('@example.org');
  });

  it('nur für Admins, Unbekanntes 404, Verschicktes 409', async () => {
    expect((await call('anna', 'GET', '/admin/decision-mails')).statusCode).toBe(403);
    const forbidden = await call(
      'anna',
      'POST',
      `/admin/reports/${reportId}/mails/affected/resend`,
    );
    expect(forbidden.statusCode).toBe(403);
    expect((await resend('affected', ids.anna)).statusCode).toBe(404);
    expect((await resend('niemand')).statusCode).toBe(400);
    expect((await resend('reporter')).statusCode).toBe(409);
  });

  it('erneut senden: erst wieder gescheitert, dann bei Doppelklick genau eine Mail', async () => {
    expect((await resend('affected')).json()).toEqual({ state: 'failed' });
    mailer.down.clear();
    const clicks = await Promise.all([resend('affected'), resend('affected')]);
    expect(clicks.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    expect(to('ben')).toHaveLength(1);
    expect(to('ben')[0]?.text).toContain('Mehrfache Beleidigungen.');
    expect(to('ben')[0]?.replyTo).toBeDefined();
    expect(await unsent()).toEqual([]);
    expect((await resend('affected')).statusCode).toBe(409);
  });

  it('ein abgebrochener Versuch wird nach Ablauf wieder sendbar', async () => {
    await t.admin.query(
      `UPDATE decision_mail SET sent_at = NULL, claimed_at = now() WHERE recipient = 'reporter'`,
    );
    expect(await unsent()).toMatchObject([{ recipient: 'reporter', state: 'sending' }]);
    expect((await resend('reporter')).statusCode).toBe(409);
    await t.admin.query(`UPDATE decision_mail SET claimed_at = now() - interval '4 minutes'`);
    expect(await unsent()).toMatchObject([{ recipient: 'reporter', state: 'failed' }]);
    expect((await resend('reporter')).json()).toEqual({ state: 'sent' });
  });

  it('Datenbank: nur Admins, Betreff und Text bleiben unveränderlich', async () => {
    expect(await asUser(t.api.db, ids.anna, (tx) => tx.select().from(decisionMail))).toEqual([]);
    const change = asUser(t.api.db, ids.admin, (tx) =>
      tx.update(decisionMail).set({ body: 'anders' }).where(eq(decisionMail.reportId, reportId)),
    );
    expect(await change.then(() => 'ok', pgErrorCode)).toBe('42501');
  });
});
