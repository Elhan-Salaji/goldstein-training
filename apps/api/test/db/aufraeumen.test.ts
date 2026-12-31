/**
 * Speicherfristen aus der Datenschutzerklärung (#110, #120): app.aufraeumen
 * löscht alte Rate-Limit-Zähler, abgelaufene Sitzungen und Codes, Audit-Einträge
 * nach einem Jahr und nie bestätigte Konten nach 7 Tagen. Frische Einträge bleiben.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { createAuth } from '../../src/auth/auth.ts';
import { createAppDatabase, createDatabase } from '../../src/db/client.ts';
import { MemoryMailer } from '../../src/mail.ts';
import { cleanUp } from '../../src/maintenance.ts';
import { inlineOutbox } from '../../src/outbox.ts';
import { testConfig } from '../config.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';
import { ORIGIN } from './session.ts';

const TAG = 86_400_000;

describe.skipIf(!hasDatabase)('Aufräumen nach den Speicherfristen', () => {
  let t: TestDatabase;

  const keys = async (table: string, column: string) =>
    (await t.admin.query<{ k: string }>(`SELECT ${column} AS k FROM ${table} ORDER BY 1`)).rows.map(
      (row) => row.k,
    );

  beforeAll(async () => {
    t = await createTestDatabase();
    const { rows } = await t.admin.query<{ id: string }>(
      `INSERT INTO "user" (name, email) VALUES ('Alt', 'alt@example.org') RETURNING id`,
    );
    const user = rows[0]?.id;
    const now = Date.now();
    await t.admin.query(
      `INSERT INTO rate_limit (key, count, last_request) VALUES ('alt', 1, $1), ('neu', 1, $2)`,
      [now - 2 * TAG, now - 60_000],
    );
    await t.admin.query(
      `INSERT INTO session (token, user_id, ip_address, expires_at) VALUES
         ('alt', $1, '203.0.113.7', now() - interval '2 days'),
         ('gerade-abgelaufen', $1, '203.0.113.8', now() - interval '1 hour'),
         ('neu', $1, '203.0.113.9', now() + interval '7 days')`,
      [user],
    );
    await t.admin.query(
      `INSERT INTO verification (identifier, value, expires_at) VALUES
         ('alt', 'x', now() - interval '2 days'), ('neu', 'y', now() + interval '1 hour')`,
    );
    // Konten: nur das alte, unbestätigte ohne Sitzung darf weg.
    const konten = await t.admin.query<{ id: string; email: string }>(
      `INSERT INTO "user" (name, email, email_verified, created_at) VALUES
         ('Nie bestätigt', 'nie@example.org', false, now() - interval '8 days'),
         ('Gerade registriert', 'neu@example.org', false, now() - interval '1 day'),
         ('Bestätigt', 'aktiv@example.org', true, now() - interval '30 days'),
         ('Mit Sitzung', 'sitzung@example.org', false, now() - interval '8 days')
       RETURNING id, email`,
    );
    const mitSitzung = konten.rows.find((row) => row.email === 'sitzung@example.org')?.id;
    await t.admin.query(
      `INSERT INTO session (token, user_id, expires_at) VALUES ('laeuft', $1, now() + interval '7 days')`,
      [mitSitzung],
    );
    await t.admin.query(
      `INSERT INTO audit_log (action, at) VALUES
         ('alt', now() - interval '13 months'), ('neu', now() - interval '11 months')`,
    );
  });

  afterAll(async () => {
    await t.drop();
  });

  it('die Rolle api löscht nur, was abgelaufen ist', async () => {
    await cleanUp(t.api.db, t.auth.db);
    expect(await keys('rate_limit', 'key')).toEqual(['neu']);
    expect(await keys('session', 'token')).toEqual(['gerade-abgelaufen', 'laeuft', 'neu']);
    expect(await keys('verification', 'identifier')).toEqual(['neu']);
    expect(await keys('audit_log', 'action')).toEqual(['neu']);
    expect(await keys('"user"', 'email')).toEqual([
      'aktiv@example.org',
      'alt@example.org',
      'neu@example.org',
      'sitzung@example.org',
    ]);
  });

  it('direkt darf die Rolle api weiterhin nichts davon löschen', async () => {
    await t.api.db.execute('DELETE FROM rate_limit').catch(() => undefined);
    expect(await keys('rate_limit', 'key')).toEqual(['neu']);
  });

  it('läuft länger als das Zeitlimit für Anfragen', async () => {
    const short = createDatabase(t.api.pool.options.connectionString ?? '', {
      options: '-c role=api',
      statement_timeout: 200,
    });
    const blocker = await t.admin.connect();
    await blocker.query('BEGIN');
    await blocker.query('LOCK TABLE audit_log');
    const release = setTimeout(() => void blocker.query('COMMIT'), 600);
    try {
      await expect(cleanUp(short.db, t.auth.db)).resolves.toBeUndefined();
      // Das eigene Limit gilt nur für diese Transaktion.
      const { rows } = await short.pool.query('SHOW statement_timeout');
      expect(rows).toEqual([{ statement_timeout: '200ms' }]);
    } finally {
      clearTimeout(release);
      await blocker.query('COMMIT');
      blocker.release();
      await short.pool.end();
    }
  });

  it('verlängertes Aufräumen sperrt keine Anmeldung aus', async () => {
    // Wie im Betrieb: fünf Auth-Verbindungen mit Zeitlimit.
    const signInDb = createAppDatabase(t.auth.pool.options.connectionString ?? '', {
      options: '-c role=auth',
      max: 5,
      statement_timeout: 2000,
    });
    const config = testConfig();
    const mailer = new MemoryMailer();
    const auth = createAuth({ config, db: signInDb.db, mailer, outbox: inlineOutbox });
    const app = await buildApp({ config, logger: false, services: { db: t.api.db, auth, mailer } });
    const signIn = () =>
      app.inject({
        method: 'POST',
        url: '/api/auth/sign-in/email',
        payload: { email: 'alt@example.org', password: 'falsches-Passwort-1' },
        headers: ORIGIN,
        remoteAddress: '192.0.2.77',
      });
    await signIn();
    const aged = await t.admin.query('UPDATE rate_limit SET last_request = last_request - $1', [
      2 * TAG,
    ]);
    expect(aged.rowCount).toBeGreaterThan(0);

    // Eine gesperrte alte Zeile im Protokoll hält das Aufräumen mitten in der Funktion an.
    await t.admin.query(
      `INSERT INTO audit_log (action, at) VALUES ('haengt', now() - interval '13 months')`,
    );
    const blocker = await t.admin.connect();
    await blocker.query('BEGIN');
    await blocker.query(`SELECT 1 FROM audit_log WHERE action = 'haengt' FOR UPDATE`);
    const cleanup = cleanUp(t.api.db, t.auth.db);
    try {
      await vi.waitFor(async () => {
        const { rows } = await t.admin.query(
          `SELECT 1 FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'
               AND query LIKE '%app.aufraeumen%'`,
        );
        expect(rows).toHaveLength(1);
      });
      const codes = await Promise.all(Array.from({ length: 20 }, async () => signIn()));
      expect(codes.map((response) => response.statusCode).filter((code) => code >= 500)).toEqual(
        [],
      );
    } finally {
      await blocker.query('COMMIT');
      blocker.release();
      await cleanup;
      await app.close();
      await signInDb.pool.end();
    }
  });

  it('löscht Zähler in mehreren Blöcken und überspringt gesperrte', async () => {
    await t.admin.query(
      `INSERT INTO rate_limit (key, count, last_request)
         SELECT 'block-' || n, 1, $1 FROM generate_series(1, 2500) AS n`,
      [Date.now() - 2 * TAG],
    );
    const blocker = await t.admin.connect();
    await blocker.query('BEGIN');
    await blocker.query(`SELECT 1 FROM rate_limit WHERE key = 'block-7' FOR UPDATE`);
    // Die Funktion selbst wartet noch auf die gesperrte Zeile, bis sie frei ist.
    const cleanup = cleanUp(t.api.db, t.auth.db);
    try {
      await vi.waitFor(async () => {
        const left = await keys('rate_limit', 'key');
        expect(left.filter((key) => key.startsWith('block-'))).toEqual(['block-7']);
      });
    } finally {
      await blocker.query('COMMIT');
      blocker.release();
      await cleanup;
    }
  });
});
