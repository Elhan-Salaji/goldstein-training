/**
 * Einwilligungen und Körpermaße (#59). Körpermaße sind Gesundheitsdaten:
 * Schreiben erlaubt die Datenbank nur mit aktiver Einwilligung health_data
 * (RLS, app.has_consent). Beim Widerruf werden alle Körpermaße endgültig
 * gelöscht, nicht nur markiert: Ohne Einwilligung gibt es keine Grundlage,
 * sie aufzubewahren.
 */
import type { BodyMeasurement, BodyMeasurementInput, Consent, ConsentPurpose } from '@gt/contracts';
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { bodyMeasurement, consent } from '../db/schema/index.ts';

export async function activeConsents(tx: Transaction, userId: string): Promise<Consent[]> {
  const rows = await tx
    .select({ purpose: consent.purpose, version: consent.version, grantedAt: consent.grantedAt })
    .from(consent)
    .where(and(eq(consent.userId, userId), isNull(consent.revokedAt)))
    .orderBy(desc(consent.grantedAt));
  // Pro Zweck die neueste.
  const seen = new Set<string>();
  return rows
    .filter((row) => !seen.has(row.purpose) && seen.add(row.purpose))
    .map((row) => ({ ...row, grantedAt: row.grantedAt.toISOString() }));
}

/** Erteilt die Einwilligung. Gibt es schon eine aktive in dieser Version, bleibt sie. */
export async function grantConsent(
  tx: Transaction,
  userId: string,
  purpose: ConsentPurpose,
  version: string,
): Promise<Consent> {
  const current = (await activeConsents(tx, userId)).find((entry) => entry.purpose === purpose);
  if (current?.version === version) return current;
  if (current !== undefined) await revokeRows(tx, userId, purpose);
  const [row] = await tx.insert(consent).values({ userId, purpose, version }).returning({
    purpose: consent.purpose,
    version: consent.version,
    grantedAt: consent.grantedAt,
  });
  if (row === undefined) throw new Error('Einwilligung nicht gespeichert');
  return { ...row, grantedAt: row.grantedAt.toISOString() };
}

async function revokeRows(tx: Transaction, userId: string, purpose: ConsentPurpose) {
  return tx
    .update(consent)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(consent.userId, userId), eq(consent.purpose, purpose), isNull(consent.revokedAt)))
    .returning({ id: consent.id });
}

/**
 * Widerruft die Einwilligung. Bei health_data werden alle Körpermaße
 * gelöscht. Gibt die Zahl der gelöschten Werte zurück, null ohne Einwilligung.
 */
export async function revokeConsent(
  tx: Transaction,
  userId: string,
  purpose: ConsentPurpose,
): Promise<{ deletedMeasurements: number } | null> {
  const revoked = await revokeRows(tx, userId, purpose);
  if (revoked.length === 0) return null;
  if (purpose !== 'health_data') return { deletedMeasurements: 0 };
  const deleted = await tx
    .delete(bodyMeasurement)
    .where(eq(bodyMeasurement.userId, userId))
    .returning({ id: bodyMeasurement.id });
  return { deletedMeasurements: deleted.length };
}

const toApi = (row: typeof bodyMeasurement.$inferSelect): BodyMeasurement => ({
  id: row.id,
  metricKey: row.metricKey as BodyMeasurement['metricKey'],
  value: row.value,
  measuredAt: row.measuredAt.toISOString(),
});

export async function listMeasurements(
  tx: Transaction,
  userId: string,
  query: { metric?: string | undefined; from?: string | undefined; limit: number },
): Promise<BodyMeasurement[]> {
  const rows = await tx
    .select()
    .from(bodyMeasurement)
    .where(
      and(
        eq(bodyMeasurement.userId, userId),
        isNull(bodyMeasurement.deletedAt),
        query.metric === undefined ? undefined : eq(bodyMeasurement.metricKey, query.metric),
        query.from === undefined
          ? undefined
          : gte(bodyMeasurement.measuredAt, new Date(query.from)),
      ),
    )
    .orderBy(desc(bodyMeasurement.measuredAt))
    .limit(query.limit);
  return rows.map(toApi);
}

export async function hasHealthConsent(tx: Transaction, userId: string): Promise<boolean> {
  return (await activeConsents(tx, userId)).some((entry) => entry.purpose === 'health_data');
}

/** null ohne Einwilligung (die Datenbank würde ohnehin ablehnen). */
export async function addMeasurement(
  tx: Transaction,
  userId: string,
  input: BodyMeasurementInput,
): Promise<BodyMeasurement | null> {
  if (!(await hasHealthConsent(tx, userId))) return null;
  const [row] = await tx
    .insert(bodyMeasurement)
    .values({
      userId,
      metricKey: input.metricKey,
      value: input.value,
      measuredAt: new Date(input.measuredAt),
    })
    .returning();
  if (row === undefined) throw new Error('Wert nicht gespeichert');
  return toApi(row);
}

/** Endgültig löschen, Gesundheitsdaten bleiben nicht als „gelöscht markiert“ liegen. */
export async function deleteMeasurement(
  tx: Transaction,
  userId: string,
  id: string,
): Promise<boolean> {
  const rows = await tx
    .delete(bodyMeasurement)
    .where(and(eq(bodyMeasurement.id, id), eq(bodyMeasurement.userId, userId)))
    .returning({ id: bodyMeasurement.id });
  return rows.length > 0;
}
