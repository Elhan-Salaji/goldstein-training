import { sql } from 'drizzle-orm';
import { boolean, jsonb, pgPolicy, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { isSignedIn } from '../rls.ts';

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
};

/**
 * Funktionen ein- und ausschalten ohne Deploy (ADR 0012). Lesen dürfen alle
 * angemeldeten Nutzer, schreiben nur Admins.
 */
export const featureFlag = pgTable(
  'feature_flag',
  {
    key: text().primaryKey(),
    enabled: boolean().notNull().default(false),
    rules: jsonb().notNull().default({}),
    description: text().notNull().default(''),
    updatedBy: uuid(),
    ...timestamps,
  },
  () => [
    pgPolicy('feature_flag_lesen', { for: 'select', using: isSignedIn }),
    pgPolicy('feature_flag_admin', {
      for: 'all',
      to: 'api',
      using: sql`app.has_role('admin')`,
      withCheck: sql`app.has_role('admin')`,
    }),
  ],
).enableRLS();
