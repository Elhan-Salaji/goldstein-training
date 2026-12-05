import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser } from '../../src/db/client.ts';
import { featureFlag } from '../../src/db/schema/index.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

const NUTZER_A = '01938a6e-0000-7000-8000-00000000000a';

describe.skipIf(!hasDatabase)('Rollen und Row Level Security', () => {
  let t: TestDatabase;

  beforeAll(async () => {
    t = await createTestDatabase();
    await t.admin.query(`INSERT INTO feature_flag (key, enabled) VALUES ('test', true)`);
  });

  afterAll(() => t.drop());

  it('die Rolle api darf RLS nicht umgehen und besitzt nichts', async () => {
    const { rows } = await t.admin.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'api'`,
    );
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);

    const owned = await t.admin.query(
      `SELECT c.relname FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = 'api'`,
    );
    expect(owned.rows).toEqual([]);
  });

  it('jede Tabelle im Schema public hat RLS aktiv', async () => {
    const { rows } = await t.admin.query<{ relname: string }>(`
      SELECT c.relname FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity`);
    expect(rows.map((row) => row.relname)).toEqual([]);
  });

  it('ohne angemeldeten Nutzer sieht die API keine Zeile', async () => {
    const rows = await t.api.db.select().from(featureFlag);
    expect(rows).toEqual([]);
  });

  it('mit angemeldetem Nutzer sieht die API die Feature-Flags', async () => {
    const rows = await asUser(t.api.db, NUTZER_A, (tx) => tx.select().from(featureFlag));
    // koerpermasse kommt aus der Migration 0028 (#110).
    expect(rows.map((row) => row.key).sort()).toEqual(['koerpermasse', 'test']);
  });

  it('die API kann Feature-Flags nicht schreiben', async () => {
    await expect(
      asUser(t.api.db, NUTZER_A, (tx) => tx.insert(featureFlag).values({ key: 'boese' })),
    ).rejects.toThrow();
    await expect(
      asUser(t.api.db, NUTZER_A, (tx) =>
        tx.update(featureFlag).set({ enabled: false }).returning(),
      ),
    ).resolves.toEqual([]);
  });

  it('die Nutzer-ID gilt nur in ihrer Transaktion', async () => {
    await asUser(t.api.db, NUTZER_A, async () => undefined);
    const result = await t.api.db.execute<{ id: string | null }>(
      sql`select app.current_user_id() as id`,
    );
    expect(result.rows[0]?.id).toBeNull();
  });

  it('lehnt Nutzer-IDs ab, die keine UUID sind', async () => {
    await expect(
      asUser(t.api.db, "x', true); drop table feature_flag; --", async () => undefined),
    ).rejects.toThrow('Ungültige Nutzer-ID');
  });

  it('die API sieht die Migrationstabelle nicht', async () => {
    await expect(
      t.api.db.execute(sql`select * from drizzle.__drizzle_migrations`),
    ).rejects.toThrow();
  });
});
