/**
 * Beim Löschen sucht Postgres für jede gelöschte Zeile die verweisenden Zeilen
 * (#256). Ohne Index auf der verweisenden Spalte liest es jedes Mal die ganze
 * Tabelle, die Kontolöschung wächst dann quadratisch. Ein Index, der nur mit
 * user_id beginnt, reicht nicht.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

/** Davon hat ein Konto nur eine oder wenige Zeilen, ein Durchlauf je Zeile ist billig. */
const FEW_ROWS = ['"user"', 'consent', 'routine_folder'];

describe.skipIf(!hasDatabase)('Indizes für die Löschkaskade', () => {
  let t: TestDatabase;

  beforeAll(async () => {
    t = await createTestDatabase();
  });

  afterAll(async () => {
    await t.drop();
  });

  it('jeder Fremdschlüssel auf eine große Elterntabelle hat einen Index', async () => {
    const { rows } = await t.admin.query<{ missing: string }>(
      `with recursive reached(tab) as (
         select '"user"'::regclass::oid
         union
         select c.conrelid from pg_constraint c
         join reached r on c.confrelid = r.tab
         where c.contype = 'f' and c.confdeltype = 'c'
       )
       select c.conname as missing
       from pg_constraint c
       join reached r on c.confrelid = r.tab
       where c.contype = 'f'
         and c.confrelid <> all ($1::regclass[])
         and not exists (
           select 1 from pg_index i
           join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
           where i.indrelid = c.conrelid and i.indpred is null
             and i.indkey[0] = any (c.conkey)
             and a.attname not in ('user_id', 'client_id')
         )
       order by 1`,
      [FEW_ROWS],
    );
    expect(rows.map((row) => row.missing)).toEqual([]);
  });
});
