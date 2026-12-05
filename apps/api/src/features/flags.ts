/**
 * Funktionen ein- und ausschalten (ADR 0012, #110). Lesen dürfen alle
 * angemeldeten Nutzer, ändern nur Admins (RLS auf feature_flag). Fehlt ein
 * Eintrag in der Tabelle, gilt die Funktion als aus.
 */
import {
  FEATURE_DISABLED,
  FEATURE_KEYS,
  type FeatureFlag,
  type FeatureKey,
  type FeatureState,
} from '@gt/contracts';
import { eq, inArray } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { auditLog, featureFlag } from '../db/schema/index.ts';

const KEYS: readonly string[] = FEATURE_KEYS;
const isKey = (key: string): key is FeatureKey => KEYS.includes(key);

export async function featureState(tx: Transaction): Promise<FeatureState> {
  const rows = await tx
    .select({ key: featureFlag.key, enabled: featureFlag.enabled })
    .from(featureFlag)
    .where(inArray(featureFlag.key, [...FEATURE_KEYS]));
  const state = Object.fromEntries(FEATURE_KEYS.map((key) => [key, false])) as FeatureState;
  for (const row of rows) {
    if (isKey(row.key)) state[row.key] = row.enabled;
  }
  return state;
}

export async function featureEnabled(tx: Transaction, key: FeatureKey): Promise<boolean> {
  return (await featureState(tx))[key] === true;
}

export async function listFeatureFlags(tx: Transaction): Promise<FeatureFlag[]> {
  const rows = await tx
    .select()
    .from(featureFlag)
    .where(inArray(featureFlag.key, [...FEATURE_KEYS]))
    .orderBy(featureFlag.key);
  return rows.flatMap((row) =>
    isKey(row.key)
      ? [
          {
            key: row.key,
            enabled: row.enabled,
            description: row.description,
            updatedAt: row.updatedAt.toISOString(),
          },
        ]
      : [],
  );
}

/** Schaltet um und schreibt ins Audit-Log. null, wenn es den Eintrag nicht gibt. */
export async function setFeatureFlag(
  tx: Transaction,
  adminId: string,
  key: FeatureKey,
  enabled: boolean,
): Promise<FeatureFlag | null> {
  const [row] = await tx
    .update(featureFlag)
    .set({ enabled, updatedBy: adminId, updatedAt: new Date() })
    .where(eq(featureFlag.key, key))
    .returning();
  if (row === undefined) return null;
  await tx.insert(auditLog).values({
    actorId: adminId,
    action: enabled ? 'feature.enable' : 'feature.disable',
    targetType: 'feature',
    targetId: key,
  });
  return {
    key,
    enabled: row.enabled,
    description: row.description,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Antwort mit 404, wenn eine abgeschaltete Funktion angefragt wird. */
export const FEATURE_OFF = {
  error: 'Diese Funktion ist gerade nicht verfügbar.',
  code: FEATURE_DISABLED,
} as const;
