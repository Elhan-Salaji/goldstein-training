/**
 * Körpermaße und Einwilligungen (#59). Körperdaten sind Gesundheitsdaten
 * (Art. 9 DSGVO): Speichern nur mit ausdrücklicher Einwilligung, Widerruf
 * jederzeit, nie im Feed.
 */
import * as z from 'zod';

export const BODY_METRICS = [
  'body_weight_kg',
  'body_fat_pct',
  'waist_cm',
  'chest_cm',
  'hip_cm',
  'arm_cm',
  'thigh_cm',
] as const;
export type BodyMetric = (typeof BODY_METRICS)[number];

/** Grenzen gegen Tippfehler. Die Datenbank prüft zusätzlich grob (0 bis 1000). */
export const BODY_METRIC_LIMITS: Record<BodyMetric, { min: number; max: number; label: string }> = {
  body_weight_kg: { min: 20, max: 400, label: 'Körpergewicht (kg)' },
  body_fat_pct: { min: 2, max: 70, label: 'Körperfett (%)' },
  waist_cm: { min: 30, max: 250, label: 'Taille (cm)' },
  chest_cm: { min: 40, max: 250, label: 'Brust (cm)' },
  hip_cm: { min: 40, max: 250, label: 'Hüfte (cm)' },
  arm_cm: { min: 10, max: 100, label: 'Oberarm (cm)' },
  thigh_cm: { min: 20, max: 150, label: 'Oberschenkel (cm)' },
};

export const CONSENT_PURPOSES = ['terms', 'privacy', 'health_data', 'trainer_sharing'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

/**
 * Text der Einwilligung für Körperdaten. Ändert sich der Text, steigt die
 * Version, und die App fragt neu. Endfassung prüft ein Anwalt.
 */
export const HEALTH_DATA_CONSENT = {
  version: '2026-12-03',
  text:
    'Ich willige ein, dass Goldstein Training meine Körpermaße (z. B. Gewicht, Körperfett, Umfänge) ' +
    'speichert, um mir meinen Verlauf zu zeigen. Diese Daten sind Gesundheitsdaten. Sie erscheinen nie ' +
    'im Feed. Ein Trainer sieht sie nur, wenn ich ihn ausdrücklich freigebe. Ich kann die Einwilligung ' +
    'jederzeit widerrufen. Dann werden alle gespeicherten Körpermaße sofort gelöscht.',
} as const;

export const consentInputSchema = z.strictObject({
  purpose: z.enum(['health_data']),
  /** Muss die aktuelle Version sein, damit niemand einem alten Text zustimmt. */
  version: z.literal(HEALTH_DATA_CONSENT.version),
});

export const consentPurposeParamsSchema = z.strictObject({ purpose: z.enum(CONSENT_PURPOSES) });

export const consentSchema = z.object({
  purpose: z.enum(CONSENT_PURPOSES),
  version: z.string(),
  grantedAt: z.iso.datetime({ offset: true }),
});
export type Consent = z.infer<typeof consentSchema>;

export const bodyMeasurementInputSchema = z
  .strictObject({
    metricKey: z.enum(BODY_METRICS),
    value: z.number(),
    measuredAt: z.iso.datetime({ offset: true }),
  })
  .superRefine((input, context) => {
    const { min, max } = BODY_METRIC_LIMITS[input.metricKey];
    if (input.value < min || input.value > max) {
      context.addIssue({
        code: 'custom',
        path: ['value'],
        message: `Bitte gib einen Wert zwischen ${String(min)} und ${String(max)} ein.`,
      });
    }
  });
export type BodyMeasurementInput = z.infer<typeof bodyMeasurementInputSchema>;

export const bodyMeasurementQuerySchema = z.strictObject({
  metric: z.enum(BODY_METRICS).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(365),
});

export const bodyMeasurementSchema = z.object({
  id: z.uuid(),
  metricKey: z.enum(BODY_METRICS),
  value: z.number(),
  measuredAt: z.iso.datetime({ offset: true }),
});
export type BodyMeasurement = z.infer<typeof bodyMeasurementSchema>;
