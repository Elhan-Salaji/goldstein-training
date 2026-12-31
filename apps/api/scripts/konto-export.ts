/**
 * Datenexport eines Kontos auf Anfrage (Art. 15 und 20 DSGVO), etwa wenn es
 * gesperrt ist. Dieselben Daten wie „Export“ in der App. Ablauf samt Übergabe in
 * docs/runbooks/konto-anfragen.md.
 *
 *   node scripts/konto-export.ts <email> <email> <datei>
 *
 * Die Datei darf noch nicht bestehen und ist nur für ihren Besitzer lesbar.
 * Braucht DATABASE_ADMIN_URL und MIGRATOR_PASSWORD.
 */
import { open, rm } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { exportJson } from '../src/account/export.ts';
import { operatorDatabase, reason } from '../src/account/operator.ts';
import { asUser } from '../src/db/client.ts';
import { auditLog, user } from '../src/db/schema/index.ts';

const [first, second, target] = process.argv.slice(2);
const email = first?.trim().toLowerCase();
if (!email || email !== second?.trim().toLowerCase() || !target) {
  process.stderr.write('Aufruf: konto-export <email> <email> <datei> (zweimal dieselbe Adresse)\n');
  process.exit(2);
}

try {
  // Zuerst die Datei: „wx“ überschreibt nichts.
  const file = await open(target, 'wx', 0o600);
  let written = false;
  try {
    const { db, pool } = operatorDatabase();
    try {
      const [found] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
      if (found === undefined) {
        process.stderr.write('Kein Konto zu dieser Adresse.\n');
        process.exitCode = 1;
      } else {
        const data = await asUser(db, found.id, async (tx) => {
          const exported = await exportJson(tx, found.id);
          await tx.insert(auditLog).values({
            action: 'konto.export_durch_betreiber',
            targetType: 'user',
            targetId: found.id,
          });
          return exported;
        });
        await file.writeFile(JSON.stringify(data, null, 2));
        written = true;
        process.stdout.write('Export geschrieben.\n');
      }
    } finally {
      await pool.end();
    }
  } finally {
    await file.close();
    // Nur die eben selbst angelegte Datei.
    if (!written) await rm(target);
  }
} catch (error) {
  process.stderr.write(`Fehlgeschlagen: ${reason(error)}.\n`);
  process.exitCode = 1;
}
