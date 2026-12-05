/**
 * Funktionen, die Admins ohne Deploy ein- und ausschalten (ADR 0012, #110).
 * Die App bekommt den Stand mit /me, die API prüft ihn bei jeder Anfrage.
 */
import * as z from 'zod';

export const FEATURE_KEYS = ['koerpermasse'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  koerpermasse: 'Körpermaße',
};

/** Fehlercode, wenn eine abgeschaltete Funktion angefragt wird. */
export const FEATURE_DISABLED = 'FEATURE_DISABLED';

export const featureKeyParamsSchema = z.object({ key: z.enum(FEATURE_KEYS) });

export const featureFlagSchema = z.object({
  key: z.enum(FEATURE_KEYS),
  enabled: z.boolean(),
  description: z.string(),
  updatedAt: z.iso.datetime(),
});
export type FeatureFlag = z.infer<typeof featureFlagSchema>;

export const featureFlagInputSchema = z.object({ enabled: z.boolean() });
export type FeatureFlagInput = z.infer<typeof featureFlagInputSchema>;

/** Stand aller Funktionen für den angemeldeten Nutzer, z. B. { koerpermasse: false }. */
export const featureStateSchema = z.record(z.enum(FEATURE_KEYS), z.boolean());
export type FeatureState = z.infer<typeof featureStateSchema>;
