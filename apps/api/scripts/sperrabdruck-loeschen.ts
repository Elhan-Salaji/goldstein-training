/**
 * Löscht den Abdruck einer gesperrten und gelöschten Adresse (#295), damit sie
 * sich wieder registrieren kann. Nur nach erfolgreicher Beschwerde oder
 * Widerspruch, Ablauf in docs/runbooks/konto-anfragen.md.
 *
 *   node scripts/sperrabdruck-loeschen.ts <email> <email>
 *
 * Die Adresse steht zweimal da, als Schutz gegen Tippfehler. Braucht
 * DATABASE_ADMIN_URL, MIGRATOR_PASSWORD und BETTER_AUTH_SECRET.
 */
import { removeBannedEmail } from '../src/account/banned-email.ts';
import { operatorDatabase, reason, required } from '../src/account/operator.ts';
import { auditLog } from '../src/db/schema/index.ts';

const [email, repeated] = process.argv.slice(2).map((value) => value.trim().toLowerCase());
if (email === undefined || email === '' || email !== repeated) {
  process.stderr.write(
    'Aufruf: sperrabdruck-loeschen <email> <email> (zweimal dieselbe Adresse)\n',
  );
  process.exit(2);
}

try {
  const secret = required('BETTER_AUTH_SECRET');
  const { db, pool } = operatorDatabase();
  try {
    const removed = await db.transaction(async (tx) => {
      const found = await removeBannedEmail(tx, secret, email);
      // Weder Adresse noch HMAC: Das Protokoll soll auf niemanden zeigen.
      if (found) {
        await tx
          .insert(auditLog)
          .values({ action: 'sperre.abdruck_geloescht', targetType: 'banned_email' });
      }
      return found;
    });
    if (removed) {
      process.stdout.write('Abdruck gelöscht.\n');
    } else {
      process.stderr.write('Kein Abdruck zu dieser Adresse. Nichts geändert.\n');
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
} catch (error) {
  process.stderr.write(`Fehlgeschlagen: ${reason(error)}.\n`);
  process.exitCode = 1;
}
