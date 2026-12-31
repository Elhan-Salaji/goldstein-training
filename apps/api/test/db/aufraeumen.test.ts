/**
 * Speicherfristen aus der Datenschutzerklärung (#110, #120): app.aufraeumen
 * löscht alte Rate-Limit-Zähler, abgelaufene Sitzungen und Codes, Audit-Einträge
 * nach einem Jahr und nie bestätigte Konten nach 7 Tagen. Frische Einträge bleiben.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanUp } from '../../src/maintenance.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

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
    await cleanUp(t.api.db);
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

  it(
    'große Mengen geht es in Blöcken an, mit Obergrenze je Lauf',
    { timeout: 120_000 },
    async () => {
      await t.admin.query(
        `INSERT INTO "user" (name, email, email_verified, created_at)
       SELECT 'F', 'flut' || n || '@example.org', false, now() - interval '8 days'
       FROM generate_series(1, 1200) n`,
      );
      await t.admin.query(
        `INSERT INTO verification (identifier, value, expires_at)
       SELECT 'flut' || n, 'x', now() - interval '2 days' FROM generate_series(1, 1200) n`,
      );
      const left = async () =>
        (
          await t.admin.query<{ konten: number; codes: number }>(
            `SELECT (SELECT count(*) FROM "user" WHERE email LIKE 'flut%')::int AS konten,
                  (SELECT count(*) FROM verification WHERE identifier LIKE 'flut%')::int AS codes`,
          )
        ).rows[0];

      // Ein Block: höchstens 500 Konten, also auch höchstens 500 Sync-Sperren.
      await cleanUp(t.api.db, 1);
      expect(await left()).toEqual({ konten: 700, codes: 700 });

      const client = await t.admin.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT app.aufraeumen()');
        const locks = await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_locks
         WHERE locktype = 'advisory' AND pid = pg_backend_pid()`,
        );
        expect(locks.rows[0]?.n).toBe(500);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }

      await cleanUp(t.api.db);
      expect(await left()).toEqual({ konten: 0, codes: 0 });
    },
  );

  it('direkt darf die Rolle api weiterhin nichts davon löschen', async () => {
    await t.api.db.execute('DELETE FROM rate_limit').catch(() => undefined);
    expect(await keys('rate_limit', 'key')).toEqual(['neu']);
  });
});
