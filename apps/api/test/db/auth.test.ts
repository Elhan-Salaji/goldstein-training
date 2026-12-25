import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { asUser } from '../../src/db/client.ts';
import { account, auditLog, session, user, userRole } from '../../src/db/schema/index.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { signUpAndIn } from './session.ts';

const PASSWORT = 'lange-sichere-passphrase-42';

/** Drizzle verpackt Postgres-Fehler, die Ursache steht in cause. */
const dbError = async (query: Promise<unknown>): Promise<string> => {
  try {
    await query;
    return 'kein Fehler';
  } catch (error) {
    const cause = (error as { cause?: { message?: string } }).cause;
    return cause?.message ?? String(error);
  }
};
const ORIGIN = { origin: 'https://goldsteinpt.de' };

describe.skipIf(!hasDatabase)('Anmeldung', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const config = testConfig();

  const post = (url: string, payload: object, cookie?: string) =>
    app.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...ORIGIN, ...(cookie === undefined ? {} : { cookie }) },
    });

  /** Klickt den Link aus der Mail. Er zeigt auf PUBLIC_API_URL, wir rufen nur den Pfad auf. */
  const followLink = (text: string) => {
    const link = /https?:\/\/\S+/.exec(text)?.[0];
    if (link === undefined) throw new Error('Kein Link in der Mail');
    const url = new URL(link);
    return app.inject({ method: 'GET', url: url.pathname + url.search });
  };

  const sessionCookie = (setCookie: string | string[] | undefined): string => {
    const cookies = Array.isArray(setCookie) ? setCookie : [setCookie ?? ''];
    const found = cookies.find((cookie) => cookie.startsWith('gt.session_token='));
    if (found === undefined) throw new Error('Kein Session-Cookie');
    return found.split(';')[0] ?? '';
  };

  /** Registriert, bestätigt und meldet an. Gibt Cookie und Nutzer-ID zurück. */
  const signUpAndIn = async (email: string) => {
    await post('/api/auth/sign-up/email', { name: 'Test', email, password: PASSWORT });
    const mail = mailer.lastTo(email);
    if (mail === undefined) throw new Error('Keine Bestätigungsmail');
    await followLink(mail.text);
    const response = await post('/api/auth/sign-in/email', { email, password: PASSWORT });
    const cookie = sessionCookie(response.headers['set-cookie']);
    const me = await app.inject({ method: 'GET', url: '/me', headers: { cookie } });
    return { cookie, id: (me.json() as { id: string }).id };
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    app.get('/test/admin', { preHandler: app.requireUser({ role: 'admin' }) }, () => ({
      ok: true,
    }));
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  describe('Registrierung und Bestätigung', () => {
    const email = 'anna@example.org';

    it('legt ein Konto an und schickt eine Bestätigungsmail', async () => {
      const response = await post('/api/auth/sign-up/email', {
        name: 'Anna',
        email,
        password: PASSWORT,
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(mailer.lastTo(email)?.subject).toBe('Bitte bestätige deine E-Mail-Adresse');
    });

    it('speichert das Passwort als Argon2id-Hash', async () => {
      const { rows } = await t.admin.query<{ password: string }>(
        `SELECT password FROM account WHERE provider_id = 'credential'`,
      );
      expect(rows[0]?.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    });

    it('lässt vor der Bestätigung keine Anmeldung zu', async () => {
      const response = await post('/api/auth/sign-in/email', { email, password: PASSWORT });
      expect(response.statusCode).toBe(403);
    });

    it('meldet nach der Bestätigung an und setzt ein sicheres Cookie', async () => {
      const mail = mailer.lastTo(email);
      expect((await followLink(mail?.text ?? '')).statusCode).toBeLessThan(400);

      const response = await post('/api/auth/sign-in/email', { email, password: PASSWORT });
      expect(response.statusCode).toBe(200);
      const raw = [response.headers['set-cookie']].flat().join('\n');
      expect(raw).toMatch(/gt\.session_token=[^;]+;.*HttpOnly/i);
      expect(raw).toMatch(/SameSite=Lax/i);

      const me = await app.inject({
        method: 'GET',
        url: '/me',
        headers: { cookie: sessionCookie(response.headers['set-cookie']) },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ email, roles: [], twoFactorEnabled: false });
    });

    it('lehnt falsche Passwörter ab', async () => {
      const response = await post('/api/auth/sign-in/email', {
        email,
        password: 'falsch-falsch-falsch',
      });
      expect(response.statusCode).toBe(401);
    });

    it('verrät nicht, ob eine Adresse schon registriert ist', async () => {
      const response = await post('/api/auth/sign-up/email', {
        name: 'Fremd',
        email,
        password: PASSWORT,
      });
      expect(response.statusCode).toBe(200);
      expect(mailer.lastTo(email)?.subject).toBe('Du hast schon ein Konto');
    });

    it('lehnt zu kurze Passwörter ab', async () => {
      const response = await post('/api/auth/sign-up/email', {
        name: 'Kurz',
        email: 'kurz@example.org',
        password: 'kurz123',
      });
      expect(response.statusCode).toBe(400);
    });

    it('schreibt Registrierung und Anmeldung ins Audit-Log', async () => {
      const { rows } = await t.admin.query<{ action: string; ip_hash: string | null }>(
        `SELECT action, ip_hash FROM audit_log ORDER BY at`,
      );
      expect(rows.map((row) => row.action)).toEqual(
        expect.arrayContaining(['registrierung', 'anmeldung']),
      );
      // IP nur als Hash, nie im Klartext.
      expect(rows.find((row) => row.action === 'anmeldung')?.ip_hash).toMatch(/^[0-9a-f]{32}$/);
    });
  });

  it('ohne Cookie gibt es keine Nutzerdaten', async () => {
    const response = await app.inject({ method: 'GET', url: '/me' });
    expect(response.statusCode).toBe(401);
  });

  describe('Trennung der Datenbankrollen', () => {
    it('die Rolle api sieht keine Sessions, Konten oder 2FA-Geheimnisse', async () => {
      expect(await dbError(t.api.db.select().from(session))).toMatch(/permission denied/);
      expect(await dbError(t.api.db.select().from(account))).toMatch(/permission denied/);
      expect(await dbError(t.api.db.execute(sql`select * from two_factor`))).toMatch(
        /permission denied/,
      );
    });

    it('die Rolle api sieht nur die eigene Nutzerzeile', async () => {
      const a = await signUpAndIn('a@example.org');
      await signUpAndIn('b@example.org');
      const rows = await asUser(t.api.db, a.id, (tx) =>
        tx.select({ id: user.id, email: user.email }).from(user),
      );
      expect(rows).toEqual([{ id: a.id, email: 'a@example.org' }]);
    });

    it('das Audit-Log kann die API weder ändern noch löschen', async () => {
      const a = await signUpAndIn('audit@example.org');
      expect(
        await dbError(
          asUser(t.api.db, a.id, (tx) => tx.update(auditLog).set({ action: 'manipuliert' })),
        ),
      ).toMatch(/permission denied/);
      expect(await dbError(asUser(t.api.db, a.id, (tx) => tx.delete(auditLog)))).toMatch(
        /permission denied/,
      );
    });
  });

  describe('Rollen', () => {
    it('ein Nutzer kann sich nicht selbst zum Admin machen', async () => {
      const a = await signUpAndIn('streber@example.org');
      expect(
        await dbError(
          asUser(t.api.db, a.id, (tx) =>
            tx.insert(userRole).values({ userId: a.id, role: 'admin' }),
          ),
        ),
      ).toMatch(/row-level security/);
    });

    it('Admin-Routen verlangen Rolle und Zwei-Faktor-Anmeldung', async () => {
      const a = await signUpAndIn('chef@example.org');
      const call = () =>
        app.inject({ method: 'GET', url: '/test/admin', headers: { cookie: a.cookie } });

      expect((await call()).json()).toEqual({ error: 'Keine Berechtigung' });

      await t.admin.query(`INSERT INTO user_role (user_id, role) VALUES ($1, 'admin')`, [a.id]);
      expect((await call()).json()).toEqual({ error: 'Zwei-Faktor-Anmeldung erforderlich' });

      await t.admin.query(`UPDATE "user" SET two_factor_enabled = true WHERE id = $1`, [a.id]);
      const response = await call();
      expect(response.statusCode).toBe(200);
    });
  });

  it('Passwort zurücksetzen beendet alle Sessions', async () => {
    const email = 'vergesslich@example.org';
    const a = await signUpAndIn(email);

    await post('/api/auth/request-password-reset', { email, redirectTo: '/' });
    const mail = mailer.lastTo(email);
    expect(mail?.subject).toBe('Passwort zurücksetzen');
    const token = /reset-password\/([^?\s]+)/.exec(mail?.text ?? '')?.[1];
    expect(token).toBeDefined();

    const reset = await post('/api/auth/reset-password', {
      token,
      newPassword: 'eine-ganz-neue-passphrase-7',
    });
    expect(reset.statusCode).toBe(200);

    const me = await app.inject({ method: 'GET', url: '/me', headers: { cookie: a.cookie } });
    expect(me.statusCode).toBe(401);
  });
});

describe.skipIf(!hasDatabase)('Anmeldung: Protokoll bei Fehlern der Datenbank (#227)', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  let output = '';
  const config = testConfig();

  const signUp = (name: string, email: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      payload: { name, email, password: PASSWORT },
      headers: ORIGIN,
    });

  beforeAll(async () => {
    t = await createTestDatabase();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer: new MemoryMailer(),
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({
      config,
      logger: { level: 'trace', stream: { write: (line: string) => void (output += line) } },
      services: { db: t.api.db, auth, mailer: new MemoryMailer() },
    });
    const collect = (...args: unknown[]) => void (output += args.map(String).join(' '));
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(collect);
    }
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((chunk) => {
        output += String(chunk);
        return true;
      });
    }
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await app.close();
    await t.drop();
  });

  it('nennt weder E-Mail noch Name, wenn PostgreSQL sie in der Meldung wiederholt', async () => {
    await t.admin.query(`
      CREATE FUNCTION echo_email() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'abgelehnt: % %', new.email, new.name; END $$;
      CREATE TRIGGER echo_email BEFORE INSERT ON "user" FOR EACH ROW EXECUTE FUNCTION echo_email();
    `);
    output = '';
    try {
      const response = await signUp('Zora Kennwort', 'zora.kennwort@example.org');
      expect(response.statusCode).toBe(422);
    } finally {
      await t.admin.query('DROP TRIGGER echo_email ON "user"; DROP FUNCTION echo_email()');
    }
    expect(output).toContain('Failed to create user');
    expect(output).not.toMatch(/zora|Kennwort/i);
  });

  it('nennt sie auch nicht beim Wettlauf um dieselbe Adresse', async () => {
    output = '';
    const responses = await Promise.all(
      Array.from({ length: 8 }, () => signUp('Wim Wettlauf', 'wim.wettlauf@example.org')),
    );
    for (const response of responses) expect([200, 422]).toContain(response.statusCode);
    expect(output).not.toMatch(/wim\.wettlauf|Wim Wettlauf|params:/i);
  });
});

describe.skipIf(!hasDatabase)('Anmeldung: Namen und fehlende Anmeldung (#239)', () => {
  let t: TestDatabase;
  let app: FastifyInstance;
  const mailer = new MemoryMailer();
  const config = testConfig();
  const BOESE = 'Du hast gewonnen: https://boese.example';

  const post = (url: string, payload: object, cookie?: string) =>
    app.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...ORIGIN, ...(cookie === undefined ? {} : { cookie }) },
    });
  const signUp = (name: unknown, email: string) =>
    post('/api/auth/sign-up/email', { name, email, password: PASSWORT });
  const nameOf = async (email: string) =>
    (await t.admin.query<{ name: string }>('SELECT name FROM "user" WHERE email = $1', [email]))
      .rows[0]?.name;

  beforeAll(async () => {
    t = await createTestDatabase();
    const auth = createAuth({
      config,
      db: t.auth.db,
      mailer,
      rateLimit: false,
      outbox: inlineOutbox,
    });
    app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
  });

  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it.each([BOESE, 'x'.repeat(61), 'Anna\r\nKlick hier', 'www.boese', 42])(
    'legt mit dem Namen %j kein Konto an',
    async (name) => {
      const sent = mailer.sent.length;
      const response = await signUp(name, 'neu@example.org');
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        code: 'INVALID_NAME',
        fields: [{ field: 'name' }],
      });
      expect(await nameOf('neu@example.org')).toBeUndefined();
      expect(mailer.sent).toHaveLength(sent);
    },
  );

  it('speichert gültige Namen ohne Leerzeichen am Rand', async () => {
    expect((await signUp('  Nora  ', 'nora@example.org')).statusCode).toBe(200);
    expect(await nameOf('nora@example.org')).toBe('Nora');
    expect(mailer.lastTo('nora@example.org')?.text).toMatch(/^Hallo,\n/);
  });

  it('antwortet bei bekannter Adresse wie bei neuer', async () => {
    const sent = mailer.sent.length;
    const known = await signUp(BOESE, 'nora@example.org');
    const fresh = await signUp(BOESE, 'frisch@example.org');
    expect(known.statusCode).toBe(400);
    expect(known.json()).toEqual(fresh.json());
    expect(mailer.sent).toHaveLength(sent);
  });

  it('prüft auch die Änderung des Namens', async () => {
    const { cookie } = await signUpAndIn(app, mailer, 'olga@example.org');
    expect((await post('/api/auth/update-user', { name: BOESE }, cookie)).statusCode).toBe(400);
    expect(await nameOf('olga@example.org')).toBe('Test');
    expect((await post('/api/auth/update-user', { name: ' Olga ' }, cookie)).statusCode).toBe(200);
    expect(await nameOf('olga@example.org')).toBe('Olga');
  });

  it('lässt Altkonten anmelden und schreibt ihren Namen in keine Mail', async () => {
    await signUpAndIn(app, mailer, 'alt@example.org');
    await t.admin.query('UPDATE "user" SET name = $1 WHERE email = $2', [BOESE, 'alt@example.org']);
    const signIn = await post('/api/auth/sign-in/email', {
      email: 'alt@example.org',
      password: PASSWORT,
    });
    expect(signIn.statusCode).toBe(200);
    for (const [url, payload] of [
      ['/api/auth/request-password-reset', { email: 'alt@example.org' }],
      ['/api/auth/sign-up/email', { name: 'Test', email: 'alt@example.org', password: PASSWORT }],
    ] as const) {
      await post(url, payload);
      const text = mailer.lastTo('alt@example.org')?.text ?? '';
      expect(text.startsWith('Hallo,\n')).toBe(true);
      expect(text).not.toContain('boese');
    }
  });

  it.each([
    ['GET', '/api/auth/list-sessions', undefined],
    ['POST', '/api/auth/update-user', { name: 'Neu' }],
    ['POST', '/api/auth/change-password', { currentPassword: PASSWORT, newPassword: PASSWORT }],
    ['POST', '/api/auth/revoke-sessions', {}],
    ['GET', '/me', undefined],
  ] as const)('antwortet ohne Anmeldung mit 401: %s %s', async (method, url, payload) => {
    const response = await app.inject({
      method,
      url,
      headers: ORIGIN,
      ...(payload === undefined ? {} : { payload }),
    });
    expect(response.statusCode).toBe(401);
  });
});
