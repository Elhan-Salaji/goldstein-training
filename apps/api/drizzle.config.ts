import { defineConfig } from 'drizzle-kit';

// Erzeugt SQL-Migrationen aus dem Schema: pnpm --filter @gt/api db:generate
// Rollen legt scripts/db-rollen.ts an, drizzle-kit verwaltet sie nicht.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  verbose: true,
});
