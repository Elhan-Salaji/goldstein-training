/**
 * Gesperrte Konten löschen sich selbst, die Sperre wirkt weiter (#295).
 */
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  fstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { cleanUp } from '../../src/maintenance.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN, signUpAndIn, TEST_PASSWORD } from './session.ts';

describe.skipIf(!hasDatabase)('Gesperrtes Konto löschen', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const config = testConfig({ RATE_LIMIT_PER_MINUTE: '1000' });
  let accounts = 0;

  const build = async (rateLimit: boolean) => {
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit,
      outbox: inlineOutbox,
    });
    return buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    app = await build(false);
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/auth${url}`, payload, headers: ORIGIN });
  const remove = (email: string, password = TEST_PASSWORD) =>
    post('/delete-banned-user', { email, password });
  const signUp = (email: string) =>
    post('/sign-up/email', { name: 'Test', email, password: TEST_PASSWORD });

  const person = async (banned = true) => {
    accounts += 1;
    const email = `sperre${String(accounts)}@example.org`;
    const { cookie, id } = await signUpAndIn(app, mailer, email);
    if (banned) {
      await t.admin.query(`INSERT INTO user_ban (user_id, reason) VALUES ($1, 'Test')`, [id]);
    }
    return { email, cookie, id };
  };

  const exists = async (id: string) =>
    (await t.admin.query('SELECT 1 FROM "user" WHERE id = $1', [id])).rowCount === 1;
  const traces = async () =>
    (
      await t.admin.query<{ email_hmac: string; days: string }>(
        `SELECT email_hmac, round(extract(epoch FROM expires_at - now()) / 86400) AS days
         FROM banned_email ORDER BY expires_at`,
      )
    ).rows;
  const users = async () =>
    Number((await t.admin.query<{ n: string }>('SELECT count(*) AS n FROM "user"')).rows[0]?.n);
  const clearTraces = () => t.admin.query('DELETE FROM banned_email');

  it('löscht mit Passwort, ohne anzumelden, und behält nur HMAC und Ablaufdatum', async () => {
    await clearTraces();
    const { email, id } = await person();
    expect((await post('/sign-in/email', { email, password: TEST_PASSWORD })).statusCode).toBe(403);

    const response = await remove(email.toUpperCase());

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await exists(id)).toBe(false);
    const kept = await traces();
    expect(kept).toEqual([{ email_hmac: expect.stringMatching(/^[0-9a-f]{64}$/), days: '365' }]);
    const columns = await t.admin.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'banned_email'
       ORDER BY column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(['email_hmac', 'expires_at']);
    expect(mailer.lastTo(email)?.subject).toBe('Dein Konto wurde gelöscht');
    expect(mailer.lastTo(email)?.text).toContain(
      'dein Konto bei Goldstein Training wurde mit deinen Trainingsdaten gelöscht. Was bleibt, steht unter https://goldsteinpt.de/konto-loeschen/.',
    );
  });

  it('behält keinen Abdruck, wenn das Löschen der Nutzerzeile scheitert', async () => {
    await clearTraces();
    const { email, id } = await person();
    await t.admin.query('REVOKE DELETE ON "user" FROM auth');
    try {
      expect((await remove(email)).statusCode).toBe(500);
    } finally {
      await t.admin.query('GRANT DELETE ON "user" TO auth');
    }
    expect(await exists(id)).toBe(true);
    expect(await traces()).toEqual([]);
  });

  it.each([
    ['falsches Passwort', (email: string) => remove(email, 'ein-falsches-passwort-123')],
    ['unbekannte Adresse', () => remove('niemand@example.org')],
  ])('antwortet gleich und löscht nichts: %s', async (_name, call) => {
    await clearTraces();
    const { email, id } = await person();
    const response = await call(email);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'INVALID_EMAIL_OR_PASSWORD' });
    expect(await exists(id)).toBe(true);
    expect(await traces()).toEqual([]);
  });

  it('löscht ein nicht gesperrtes Konto hier nicht', async () => {
    const { email, id } = await person(false);
    const response = await remove(email);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: 'NOT_BANNED' });
    expect(await exists(id)).toBe(true);
    // Die Sperre verrät sich nur mit dem richtigen Passwort.
    expect((await remove(email, 'ein-falsches-passwort-123')).statusCode).toBe(401);
  });

  it('weist unvollständige Angaben ab', async () => {
    expect((await post('/delete-banned-user', { email: 'x' })).statusCode).toBe(400);
    expect((await remove('a@example.org', 'x'.repeat(129))).statusCode).toBe(400);
  });

  it('bremst wiederholte Versuche', async () => {
    const limited = await build(true);
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const response = await limited.inject({
        method: 'POST',
        url: '/api/auth/delete-banned-user',
        payload: { email: 'niemand@example.org', password: TEST_PASSWORD },
        headers: ORIGIN,
      });
      statuses.push(response.statusCode);
    }
    await limited.close();
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
  });

  it('hinterlässt nichts, wenn das Konto nicht gesperrt war', async () => {
    await clearTraces();
    const { cookie, id } = await person(false);
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/delete-user',
      payload: { password: TEST_PASSWORD },
      headers: { ...ORIGIN, cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(await exists(id)).toBe(false);
    expect(await traces()).toEqual([]);
  });

  it('legt mit einer vermerkten Adresse nichts an und antwortet wie bei einer vergebenen', async () => {
    await clearTraces();
    const gone = await person();
    await remove(gone.email);
    const taken = await person(false);
    const before = await users();
    const sent = mailer.sent.length;

    const blocked = await signUp(gone.email);
    const tagged = await signUp(gone.email.replace('@', '+neu@'));
    expect(await users()).toBe(before);
    expect(mailer.sent).toHaveLength(sent);
    const existing = await signUp(taken.email);
    const fresh = await signUp('ganz-neu@example.org');

    interface Answer {
      token: null;
      user: Record<string, unknown>;
    }
    const shape = (response: typeof blocked) => {
      const { token, user } = response.json<Answer>();
      return {
        status: response.statusCode,
        body: Object.keys(response.json<Answer>()),
        token,
        // Unsortiert: Auch die Reihenfolge darf nichts verraten.
        fields: Object.keys(user),
        // Auch die Form der ID darf nichts verraten.
        id: String(user['id']).replace(/[0-9A-Za-z]/g, 'x'),
        cookie: response.headers['set-cookie'],
      };
    };
    expect(shape(blocked)).toEqual(shape(existing));
    expect(shape(blocked)).toEqual(shape(fresh));
    expect(shape(tagged)).toEqual(shape(fresh));
  });

  it('gibt die Adresse nach Ablauf frei und räumt den Eintrag weg', async () => {
    await clearTraces();
    const { email } = await person();
    await remove(email);
    const other = await person();
    await remove(other.email);
    await t.admin.query(
      `UPDATE banned_email SET expires_at = now() - interval '1 minute'
       WHERE ctid = (SELECT ctid FROM banned_email ORDER BY expires_at LIMIT 1)`,
    );
    const before = await users();
    await signUp(email);
    expect(await users()).toBe(before + 1);

    await cleanUp(t.api.db);
    expect(await traces()).toHaveLength(1);
  });

  it('lässt die API gültige Einträge weder lesen noch ändern', async () => {
    await clearTraces();
    const { email } = await person();
    await remove(email);
    const api = t.api.pool;
    expect((await api.query('SELECT * FROM banned_email')).rowCount).toBe(0);
    expect((await api.query('DELETE FROM banned_email')).rowCount).toBe(0);
    await expect(api.query(`INSERT INTO banned_email VALUES ('x', now())`)).rejects.toThrow(
      /permission denied/,
    );
    await expect(api.query('UPDATE banned_email SET expires_at = now()')).rejects.toThrow(
      /permission denied/,
    );
    expect(await traces()).toHaveLength(1);
  });

  it('vermerkt die Adresse auch beim Löschen durch den Betreiber, sonst gar nichts', async () => {
    await clearTraces();
    const { email, id } = await person();
    const url = new URL(process.env['DATABASE_ADMIN_URL'] ?? '');
    const { rows } = await t.admin.query<{ name: string }>('SELECT current_database() AS name');
    url.pathname = `/${rows[0]?.name ?? ''}`;
    const script = (env: Record<string, string>) =>
      spawnSync(process.execPath, ['scripts/konto-loeschen.ts', email, email], {
        cwd: fileURLToPath(new URL('../..', import.meta.url)),
        env: {
          DATABASE_ADMIN_URL: url.toString(),
          MIGRATOR_PASSWORD: 'im-test-ohne-bedeutung',
          MEDIA_DIR: tmpdir(),
          ...env,
        },
        encoding: 'utf8',
        timeout: 60_000,
      });

    const without = script({});
    expect(without.status).not.toBe(0);
    expect(without.stderr).toContain('BETTER_AUTH_SECRET fehlt');
    expect(await exists(id)).toBe(true);

    expect(script({ BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET }).status).toBe(0);
    expect(await exists(id)).toBe(false);
    expect(await traces()).toHaveLength(1);
    const before = await users();
    await signUp(email);
    expect(await users()).toBe(before);
  }, 120_000);

  const operator = async (name: string, args: string[], env: Record<string, string> = {}) => {
    const url = new URL(process.env['DATABASE_ADMIN_URL'] ?? '');
    const { rows } = await t.admin.query<{ name: string }>('SELECT current_database() AS name');
    url.pathname = `/${rows[0]?.name ?? ''}`;
    return spawnSync(process.execPath, [`scripts/${name}.ts`, ...args], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      env: {
        DATABASE_ADMIN_URL: url.toString(),
        MIGRATOR_PASSWORD: 'im-test-ohne-bedeutung',
        ...env,
      },
      encoding: 'utf8',
      timeout: 60_000,
    });
  };
  const logged = async (action: string) =>
    (await t.admin.query('SELECT target_id, meta FROM audit_log WHERE action = $1', [action])).rows;

  it('löscht den Abdruck nach einer Beschwerde, protokolliert ohne Adresse', async () => {
    await clearTraces();
    const { email } = await person();
    await remove(email);
    const key = { BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET };

    expect((await operator('sperrabdruck-loeschen', [email, 'anders@b.de'], key)).status).toBe(2);
    const without = await operator('sperrabdruck-loeschen', [email, email]);
    expect(without.status).toBe(1);
    expect(without.stderr).toContain('BETTER_AUTH_SECRET fehlt');
    expect(await traces()).toHaveLength(1);

    expect((await operator('sperrabdruck-loeschen', [email, email], key)).status).toBe(0);
    expect(await traces()).toEqual([]);
    const again = await operator('sperrabdruck-loeschen', [email, email], key);
    expect(again.status).toBe(1);
    expect(again.stdout + again.stderr).not.toContain(email);
    expect(await logged('sperre.abdruck_geloescht')).toEqual([{ target_id: null, meta: {} }]);
    const before = await users();
    await signUp(email);
    expect(await users()).toBe(before + 1);
  }, 120_000);

  it('exportiert auch ein gesperrtes Konto, nur für den Besitzer lesbar', async () => {
    const { email, id } = await person();
    const folder = mkdtempSync(join(tmpdir(), 'export-'));
    const file = join(folder, 'konto.json');

    const run = await operator('konto-export', [email, email, file]);

    expect(run.status).toBe(0);
    // Rechte und Inhalt über denselben Deskriptor, sonst könnte sich die Datei dazwischen ändern.
    const handle = openSync(file, 'r');
    try {
      expect(fstatSync(handle).mode & 0o777).toBe(0o600);
      expect(JSON.parse(readFileSync(handle, 'utf8'))).toMatchObject({
        format: 'goldstein-training-export',
        account: { id, email },
      });
    } finally {
      closeSync(handle);
    }
    expect(await logged('konto.export_durch_betreiber')).toEqual([{ target_id: id, meta: {} }]);
  }, 120_000);

  it('überschreibt beim Export nichts und hinterlässt ohne Konto keine Datei', async () => {
    const { email } = await person();
    const folder = mkdtempSync(join(tmpdir(), 'export-'));
    const taken = join(folder, 'schon-da.json');
    writeFileSync(taken, 'bleibt');
    const before = (await logged('konto.export_durch_betreiber')).length;

    const over = await operator('konto-export', [email, email, taken]);
    expect(over.status).toBe(1);
    expect(over.stderr).toContain('Code EEXIST');
    expect(readFileSync(taken, 'utf8')).toBe('bleibt');

    const missing = join(folder, 'niemand.json');
    const unknown = await operator('konto-export', ['n@b.de', 'n@b.de', missing]);
    expect(unknown.status).toBe(1);
    expect(() => statSync(missing)).toThrow();
    expect(await logged('konto.export_durch_betreiber')).toHaveLength(before);
  }, 120_000);
});
