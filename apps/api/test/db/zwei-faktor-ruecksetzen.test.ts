import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  findAccount,
  removeLateWrites,
  resetNotice,
  resetTwoFactor,
} from '../../src/account/two-factor-reset.ts';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { startSmtp } from '../smtp.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

const RECORD = { by: 'Elhan', checkedBy: 'Furkan', check: 'rueckruf' } as const;
const NEW_PASSWORD = 'ganz-neue-passphrase-nach-reset-7';

describe.skipIf(!hasDatabase)('Zwei-Faktor zurücksetzen (#309)', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let adminUrl: string;
  const mailer = new MemoryMailer();
  let accounts = 0;

  beforeAll(async () => {
    t = await createTestDatabase();
    // Die Tests zusammen brauchen mehr Anfragen, als eine Minute sonst erlaubt.
    const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000' });
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    const url = new URL(process.env['DATABASE_ADMIN_URL'] ?? '');
    const { rows } = await t.admin.query<{ name: string }>('SELECT current_database() AS name');
    url.pathname = `/${rows[0]?.name ?? ''}`;
    adminUrl = url.toString();
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const post = (url: string, payload: object, cookie = '') =>
    app.inject({
      method: 'POST',
      url: `/api/auth${url}`,
      payload,
      headers: { ...ORIGIN, cookie },
    });
  const me = async (cookie: string) =>
    (await app.inject({ method: 'GET', url: '/me', headers: { cookie } })).statusCode;
  const signIn = (email: string, password = TEST_PASSWORD) =>
    post('/sign-in/email', { email, password });

  /** Konto mit laufender Sitzung, auf Wunsch mit Zwei-Faktor und Rollen. */
  const person = async ({ twoFactor = true, roles = [] as string[] } = {}) => {
    accounts += 1;
    const email = `person${String(accounts)}@example.org`;
    const { cookie, id } = await signUpAndIn(app, mailer, email);
    if (twoFactor) {
      const enabled = await post('/two-factor/enable', { password: TEST_PASSWORD }, cookie);
      expect(enabled.statusCode).toBe(200);
      // Ohne Code freischalten: Die Einrichtung selbst prüft Better Auth.
      await t.admin.query('UPDATE "user" SET two_factor_enabled = true WHERE id = $1', [id]);
      await t.admin.query('UPDATE two_factor SET verified = true WHERE user_id = $1', [id]);
    }
    for (const role of roles) {
      await t.admin.query('INSERT INTO user_role (user_id, role) VALUES ($1, $2)', [id, role]);
    }
    return { email, cookie, id };
  };

  const state = async (id: string) => {
    const { rows } = await t.admin.query<Record<string, string>>(
      `SELECT (SELECT count(*) FROM user_role WHERE user_id = $1) AS roles,
              (SELECT count(*) FROM session WHERE user_id = $1) AS sessions,
              (SELECT count(*) FROM two_factor WHERE user_id = $1) AS secrets,
              (SELECT count(*) FROM verification WHERE value = $1::text) AS open,
              (SELECT count(*) FROM verification WHERE identifier LIKE '2fa-attempts-%') AS attempts,
              (SELECT password IS NOT NULL FROM account WHERE user_id = $1) AS password,
              (SELECT two_factor_enabled FROM "user" WHERE id = $1) AS enabled,
              (SELECT count(*) FROM audit_log
                WHERE action = 'zwei_faktor_zurueckgesetzt' AND target_id = $1::text) AS logged`,
      [id],
    );
    return rows[0];
  };

  const script = async (
    args: string[],
    env: Record<string, string> = {},
    afterReset?: () => Promise<unknown>,
  ) => {
    const child = spawn(process.execPath, ['scripts/zwei-faktor-ruecksetzen.ts', ...args], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: { DATABASE_ADMIN_URL: adminUrl, MIGRATOR_PASSWORD: 'im-test-ohne-bedeutung', ...env },
      timeout: 30_000,
    });
    let output = '';
    let during: Promise<unknown> | undefined;
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      // Während das Skript auf Nachzügler wartet.
      if (output.includes('Zurückgesetzt.')) during ??= afterReset?.();
    });
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    const [status] = (await once(child, 'close')) as [number];
    await during;
    return { status, output };
  };
  const mailEnv = (url: string) => ({
    SMTP_URL: url,
    MAIL_FROM: 'Goldstein Training <noreply@goldsteinpt.de>',
    CONTACT_TO: 'info@goldsteinpt.de',
  });
  const run = (id: string) => [
    id,
    '--ausfuehren',
    id,
    '--durch',
    'Elhan',
    '--geprueft-durch',
    'Furkan',
    '--pruefweg',
    'rueckruf',
  ];

  it('nimmt Rollen, Sitzungen, Geheimnis und offene Schritte und protokolliert ohne Adresse', async () => {
    const { email, cookie, id } = await person({ roles: ['admin', 'trainer'] });
    const pending = await signIn(email);
    expect(pending.json()).toMatchObject({ twoFactorRedirect: true });
    await post('/request-password-reset', { email });
    await t.admin.query(
      `INSERT INTO verification (identifier, value, expires_at)
       VALUES ('trust-device-abc', $1, now() + interval '30 days')`,
      [id],
    );
    expect(await state(id)).toMatchObject({ open: '3', attempts: '1' });

    await resetTwoFactor(t.migrator.db, id, RECORD);

    expect(await state(id)).toEqual({
      roles: '0',
      sessions: '0',
      secrets: '0',
      open: '0',
      attempts: '0',
      password: false,
      enabled: false,
      logged: '1',
    });
    expect(await me(cookie)).toBe(401);
    const { rows } = await t.admin.query(
      `SELECT meta, ip_hash, actor_id FROM audit_log
       WHERE action = 'zwei_faktor_zurueckgesetzt' AND target_id = $1`,
      [id],
    );
    expect(rows).toEqual([
      {
        meta: {
          via: 'skript',
          durch: 'Elhan',
          geprueft_durch: 'Furkan',
          pruefweg: 'rueckruf',
          entzogen: ['admin', 'trainer'],
        },
        ip_hash: null,
        actor_id: null,
      },
    ]);
  });

  it('lässt danach nur „Passwort vergessen“ zu, dann geht eine neue Einrichtung', async () => {
    const { email, id } = await person();
    await resetTwoFactor(t.migrator.db, id, RECORD);

    expect((await signIn(email)).statusCode).toBe(401);
    await post('/request-password-reset', { email });
    const link = new URL(/https?:\/\/\S+/.exec(mailer.lastTo(email)?.text ?? '')?.[0] ?? '');
    const token = link.pathname.split('/').at(-1);
    const changed = await post('/reset-password', { token, newPassword: NEW_PASSWORD });
    expect(changed.statusCode).toBe(200);

    const again = await signIn(email, NEW_PASSWORD);
    expect(again.statusCode).toBe(200);
    expect(again.json()).not.toHaveProperty('twoFactorRedirect');
    const cookie = [again.headers['set-cookie'] ?? []]
      .flat()
      .map((value) => value.split(';')[0])
      .join('; ');
    const enabled = await post('/two-factor/enable', { password: NEW_PASSWORD }, cookie);
    expect(enabled.statusCode).toBe(200);
    expect(enabled.json()).toHaveProperty('totpURI');
  });

  it('ändert nichts, wenn der Lauf mittendrin scheitert', async () => {
    const { email, cookie, id } = await person({ roles: ['trainer'] });
    await signIn(email);
    const before = await state(id);
    // Der letzte Schritt scheitert, alle vorigen sind dann schon gelaufen.
    await t.admin.query(`
      CREATE FUNCTION stopp() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE 'Protokoll nicht beschreibbar'; END $$;
      CREATE TRIGGER stopp BEFORE INSERT ON audit_log FOR EACH ROW
        WHEN (NEW.action = 'zwei_faktor_zurueckgesetzt') EXECUTE FUNCTION stopp();
    `);
    try {
      await expect(resetTwoFactor(t.migrator.db, id, RECORD)).rejects.toThrow();
    } finally {
      await t.admin.query('DROP TRIGGER stopp ON audit_log; DROP FUNCTION stopp()');
    }
    expect(await state(id)).toEqual(before);
    expect(await me(cookie)).toBe(200);
  });

  it('wartet auf die Sync-Sperre, bevor es Zeilen sperrt', async () => {
    const { id } = await person();
    const holder = await t.admin.connect();
    let running: Promise<string[]> | undefined;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(app.sync_lock_key($1))', [id]);
      running = resetTwoFactor(t.migrator.db, id, RECORD);
      await expect
        .poll(
          async () =>
            (
              await t.admin.query(
                `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
                   AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
              )
            ).rowCount,
          { timeout: 10_000 },
        )
        .toBe(1);
      // Die Zeile des Nutzers ist noch frei.
      await holder.query('SELECT 1 FROM "user" WHERE id = $1 FOR UPDATE NOWAIT', [id]);
    } finally {
      await holder.query('COMMIT');
      holder.release();
    }
    await running;
    expect(await state(id)).toMatchObject({ secrets: '0', logged: '1' });
  }, 30_000);

  it('geht ohne Zwei-Faktor und auch zweimal', async () => {
    const { email, id } = await person({ twoFactor: false });
    await resetTwoFactor(t.migrator.db, id, RECORD);
    await resetTwoFactor(t.migrator.db, id, RECORD);
    expect(await state(id)).toMatchObject({ password: false, enabled: false, logged: '2' });
    expect((await signIn(email)).statusCode).toBe(401);
  });

  it('erkennt den letzten Admin und findet nach Adresse oder ID', async () => {
    await t.admin.query(`DELETE FROM user_role WHERE role = 'admin'`);
    const only = await person({ roles: ['admin'] });
    const byMail = await findAccount(t.migrator.db, ` ${only.email.toUpperCase()} `);
    expect(byMail).toMatchObject({ id: only.id, roles: ['admin'], sessions: 1, lastAdmin: true });
    await person({ roles: ['admin'] });
    expect(await findAccount(t.migrator.db, only.id)).toMatchObject({ lastAdmin: false });
    expect(await findAccount(t.migrator.db, 'niemand@example.org')).toBeUndefined();
  });

  it('zeigt ohne --ausfuehren nur den Plan, ohne Geheimnisse und Adresse', async () => {
    await t.admin.query(`DELETE FROM user_role WHERE role = 'admin'`);
    const { email, id } = await person({ roles: ['admin'] });
    const before = await state(id);
    const { status, output } = await script([email]);
    expect(status).toBe(0);
    expect(output).toContain(id);
    expect(output).toMatch(/Rollen: +admin\nZwei-Faktor: +an\nSitzungen: +1\n/);
    expect(output).toContain('letzte Admin');
    expect(output).toContain('Nichts geändert');
    expect(output).not.toContain(email);
    expect(await state(id)).toEqual(before);
  }, 40_000);

  it.each([
    ['unbekannte Adresse', () => ['niemand@example.org'], 1],
    ['falsche Bestätigung', (id: string) => [...run(id).slice(0, 2), 'x', ...run(id).slice(3)], 2],
    [
      'Adresse statt Name',
      (id: string) => [...run(id).slice(0, 4), 'a@b.de', ...run(id).slice(5)],
      2,
    ],
    ['fehlender Prüfweg', (id: string) => run(id).slice(0, -2), 2],
    ['Adresse beim Ausführen', (id: string) => ['a@example.org', ...run(id).slice(1)], 2],
  ])(
    'bricht ab, ohne etwas zu ändern: %s',
    async (_name, args, expected) => {
      const { id } = await person();
      const before = await state(id);
      const { status } = await script(args(id), mailEnv('smtp://127.0.0.1:1'));
      expect(status).toBe(expected);
      expect(await state(id)).toEqual(before);
    },
    40_000,
  );

  it('ändert nichts, wenn die Mail-Einstellungen fehlen', async () => {
    const { id } = await person();
    const before = await state(id);
    const { status, output } = await script(run(id));
    expect(status).not.toBe(0);
    expect(output).toContain('CONTACT_TO fehlt');
    expect(await state(id)).toEqual(before);
  }, 40_000);

  it('führt aus und schreibt dem Nutzer, Antworten gehen an den Betreiber', async () => {
    const { id } = await person();
    const smtp = await startSmtp('accept');
    try {
      const { status, output } = await script(run(id), mailEnv(smtp.url));
      expect(output).toContain('Mail an den Nutzer verschickt');
      expect(status).toBe(0);
      expect(smtp.received.message).toContain('Reply-To: info@goldsteinpt.de');
      expect(smtp.received.message).toContain('antworte sofort');
    } finally {
      await smtp.close();
    }
    expect(await state(id)).toMatchObject({ secrets: '0', password: false, logged: '1' });
  }, 40_000);

  it('sagt es, wenn die Mail nicht ankommt, das Konto ist dann zurückgesetzt', async () => {
    const { email, id } = await person();
    const smtp = await startSmtp('reject');
    try {
      const { status, output } = await script(run(id), mailEnv(smtp.url));
      expect(status).toBe(1);
      expect(output).toContain('von Hand informieren');
      expect(output).not.toContain(email);
    } finally {
      await smtp.close();
    }
    expect(await state(id)).toMatchObject({ secrets: '0', logged: '1' });
  }, 40_000);

  /** Was eine Anfrage schreibt, die beim Zurücksetzen schon lief. */
  const writeLate = async (id: string) => {
    await t.admin.query(
      `INSERT INTO session (user_id, token, expires_at)
       VALUES ($1::uuid, 'spaet-' || $1::uuid::text, now() + interval '1 day')`,
      [id],
    );
    await t.admin.query(`UPDATE account SET password = 'spaet' WHERE user_id = $1`, [id]);
  };

  it('entfernt, was eine laufende Anfrage noch geschrieben hat', async () => {
    const { id } = await person();
    await resetTwoFactor(t.migrator.db, id, RECORD);
    expect(await removeLateWrites(t.migrator.db, id)).toEqual({ sessions: 0, password: false });
    await writeLate(id);
    expect(await removeLateWrites(t.migrator.db, id)).toEqual({ sessions: 1, password: true });
    expect(await state(id)).toMatchObject({ sessions: '0', password: false });
  });

  it('wartet nach dem Ausführen auf Nachzügler und meldet sie', async () => {
    const { id } = await person();
    const smtp = await startSmtp('accept');
    try {
      const { status, output } = await script(run(id), mailEnv(smtp.url), () => writeLate(id));
      expect(output).toContain('wieder entfernt: Sitzungen 1, Passwort ja');
      expect(status).toBe(0);
    } finally {
      await smtp.close();
    }
    expect(await state(id)).toMatchObject({ sessions: '0', password: false });
  }, 60_000);

  it('verschickt die Mail auch, wenn die Nachprüfung scheitert, und sagt es', async () => {
    const { id } = await person();
    const smtp = await startSmtp('accept');
    try {
      const { status, output } = await script(run(id), mailEnv(smtp.url), () =>
        t.admin.query(`
          CREATE FUNCTION spaeter() RETURNS trigger LANGUAGE plpgsql AS
            $$ BEGIN RAISE 'geheim@example.org'; END $$;
          CREATE TRIGGER spaeter BEFORE DELETE ON session
            FOR EACH STATEMENT EXECUTE FUNCTION spaeter();
        `),
      );
      expect(output).toContain('noch einmal ausführen');
      expect(output).toContain('Mail an den Nutzer verschickt');
      expect(output).not.toContain('geheim');
      expect(status).toBe(1);
    } finally {
      await smtp.close();
      await t.admin.query('DROP TRIGGER spaeter ON session; DROP FUNCTION spaeter()');
    }
  }, 60_000);

  it('nennt die Rechte in der Mail nur, wenn Rollen entzogen wurden', async () => {
    const { id } = await person({ roles: ['trainer'] });
    const found = await findAccount(t.migrator.db, id);
    if (found === undefined) throw new Error('Konto fehlt');
    const revoked = await resetTwoFactor(t.migrator.db, id, RECORD);
    expect(revoked).toEqual(['trainer']);
    const first =
      'die Zwei-Faktor-Anmeldung deines Kontos bei Goldstein Training wurde zurückgesetzt. Dein bisheriges Passwort gilt nicht mehr. Setze über „Passwort vergessen“ ein neues und richte Zwei-Faktor danach neu ein.';
    const rights = ' Trainer- und Adminrechte bekommst du erst danach zurück.';
    expect(resetNotice(found, 'info@example.org', revoked).text).toContain(`${first}${rights}\n`);
    expect(resetNotice(found, 'info@example.org', []).text).toContain(`${first}\n`);
  });

  it.each([
    [
      'ungültige Datenbank-Adresse',
      { DATABASE_ADMIN_URL: 'postgres://x:geheim@[kaputt' },
      'Code ERR_INVALID_URL',
    ],
    [
      'Datenbank-Adresse ohne Host',
      { DATABASE_ADMIN_URL: 'kaputt:geheim' },
      'DATABASE_ADMIN_URL ist keine postgres-Adresse',
    ],
    ['ungültige SMTP-Adresse', { SMTP_URL: 'kaputt geheim' }, 'Code ERR_INVALID_URL'],
    [
      'Datenbank nicht erreichbar',
      { DATABASE_ADMIN_URL: 'postgres://x:geheim@127.0.0.1:1/x' },
      'Code ECONNREFUSED',
    ],
  ])(
    'meldet nur Code oder kurzen Text: %s',
    async (_name, env, message) => {
      const { id } = await person();
      const { status, output } = await script(run(id), {
        ...mailEnv('smtp://127.0.0.1:1'),
        ...env,
      });
      expect(status).toBe(1);
      expect(output).toContain(message);
      expect(output).not.toMatch(/geheim|\bat |input/);
      expect(await state(id)).toMatchObject({ logged: '0' });
    },
    40_000,
  );

  it('gibt bei einem Fehler der Datenbank weder Werte noch Abfrage aus', async () => {
    const { id } = await person();
    await t.admin.query(`
      CREATE FUNCTION stopp() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE 'geheim@example.org'; END $$;
      CREATE TRIGGER stopp BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION stopp();
    `);
    try {
      const { status, output } = await script(run(id), mailEnv('smtp://127.0.0.1:1'));
      expect(status).toBe(1);
      expect(output).toContain('Code P0001');
      // Die Vorschau nennt das „Geheimnis“, deshalb auf den Wert aus der Meldung prüfen.
      expect(output).not.toMatch(/geheim@example\.org|insert into|params/i);
    } finally {
      await t.admin.query('DROP TRIGGER stopp ON audit_log; DROP FUNCTION stopp()');
    }
    expect(await state(id)).toMatchObject({ logged: '0' });
  }, 40_000);
});
