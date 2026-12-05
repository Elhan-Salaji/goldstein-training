/**
 * Speicherfristen aus der Datenschutzerklärung (#110): app.aufraeumen löscht
 * alte Rate-Limit-Zähler, abgelaufene Sitzungen und Codes sowie Audit-Einträge
 * nach einem Jahr. Frische Einträge bleiben.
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
    expect(await keys('session', 'token')).toEqual(['gerade-abgelaufen', 'neu']);
    expect(await keys('verification', 'identifier')).toEqual(['neu']);
    expect(await keys('audit_log', 'action')).toEqual(['neu']);
  });

  it('direkt darf die Rolle api weiterhin nichts davon löschen', async () => {
    await t.api.db.execute('DELETE FROM rate_limit').catch(() => undefined);
    expect(await keys('rate_limit', 'key')).toEqual(['neu']);
  });
});
