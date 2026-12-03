/**
 * Vergibt oder entzieht eine Rolle. Rollen ändert nur, wer Zugriff auf die
 * Datenbank hat, nie die API selbst (Bedrohungsmodell: Elevation of Privilege).
 *
 *   pnpm --filter @gt/api role grant  furkan@example.org admin
 *   pnpm --filter @gt/api role revoke furkan@example.org trainer
 *
 * Braucht DATABASE_ADMIN_URL und MIGRATOR_PASSWORD wie db:setup. Jede Änderung
 * steht im Audit-Log. Admins und Trainer müssen danach 2FA einrichten, sonst
 * lehnt die API ihre Rolle ab.
 */
import { and, eq } from 'drizzle-orm';
import { createDatabase } from '../src/db/client.ts';
import { auditLog, user, userRole } from '../src/db/schema/index.ts';

const ROLES = ['admin', 'trainer'] as const;
type Role = (typeof ROLES)[number];

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} fehlt`);
  return value;
};

const [action, email, role] = process.argv.slice(2);
if (
  (action !== 'grant' && action !== 'revoke') ||
  email === undefined ||
  !ROLES.includes(role as Role)
) {
  process.stderr.write('Aufruf: role grant|revoke <email> admin|trainer\n');
  process.exit(2);
}

const migratorUrl = new URL(required('DATABASE_ADMIN_URL'));
migratorUrl.username = 'migrator';
migratorUrl.password = required('MIGRATOR_PASSWORD');
const { db, pool } = createDatabase(migratorUrl.toString(), { max: 1 });

try {
  const [found] = await db
    .select({ id: user.id, verified: user.emailVerified })
    .from(user)
    .where(eq(user.email, email.toLowerCase()));
  if (found === undefined) throw new Error(`Kein Konto mit ${email}`);
  if (!found.verified) throw new Error('E-Mail-Adresse ist noch nicht bestätigt');

  await db.transaction(async (tx) => {
    if (action === 'grant') {
      await tx
        .insert(userRole)
        .values({ userId: found.id, role: role as Role })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(userRole)
        .where(and(eq(userRole.userId, found.id), eq(userRole.role, role as Role)));
    }
    await tx.insert(auditLog).values({
      action: action === 'grant' ? 'rolle_vergeben' : 'rolle_entzogen',
      targetType: 'user',
      targetId: found.id,
      meta: { role, via: 'skript' },
    });
  });
  process.stdout.write(`${role}: ${action === 'grant' ? 'vergeben' : 'entzogen'}.\n`);
} finally {
  await pool.end();
}
