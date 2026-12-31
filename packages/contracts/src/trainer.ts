/**
 * Trainer und Kunden (#93). Der Kunde fragt an und gibt dabei seine Daten
 * frei (Einwilligung trainer_sharing), der Trainer nimmt an oder lehnt ab,
 * beide können beenden.
 */
import * as z from 'zod';

const id = z.uuid();
const timestamp = z.iso.datetime({ offset: true });

/**
 * Text der Freigabe für den Trainer. Ändert sich der Text, steigt die
 * Version. Die Einwilligung in Gesundheitsdaten steht ausdrücklich da, auch
 * für Angaben in Notizen (Art. 9 Abs. 2 lit. a DSGVO). Endfassung prüft ein
 * Anwalt.
 */
export const TRAINER_SHARING_CONSENT = {
  version: '2026-12-30',
  text:
    'Ich gebe dem gewählten Trainer Einblick in meine Workouts samt Notizen, Routinen, Rekorde und ' +
    'Statistiken, sobald er zugesagt hat. Ich willige ausdrücklich ein, dass er dabei auch ' +
    'Gesundheitsdaten sieht: Angaben zu meiner Gesundheit in Notizen und, falls erfasst, meine ' +
    'Körpermaße. Der Trainer kann mir Routinen zuweisen und Feedback zu Workouts geben. Ich kann ' +
    'die Freigabe jederzeit unter „Mein Trainer“ beenden. Danach sieht der Trainer nichts mehr ' +
    'von mir. Zugewiesene Routinen und sein Feedback bleiben bei mir.',
} as const;

export const LINK_STATUS = ['requested', 'active', 'declined', 'ended'] as const;
export type LinkStatus = (typeof LINK_STATUS)[number];

export const trainerRequestSchema = z.strictObject({
  trainerEmail: z.email('Bitte gib eine gültige E-Mail-Adresse ein.').max(254),
  /** Muss die aktuelle Version sein, damit niemand einem alten Text zustimmt. */
  consentVersion: z.literal(
    TRAINER_SHARING_CONSENT.version,
    'Diese App-Version ist veraltet. Bitte aktualisiere die App und stimme der Freigabe erneut zu.',
  ),
});
export type TrainerRequest = z.infer<typeof trainerRequestSchema>;

export const linkIdParamsSchema = z.strictObject({ id });
export const clientParamsSchema = z.strictObject({ clientId: id });
export const clientWorkoutParamsSchema = z.strictObject({ clientId: id, workoutId: id });
export const clientRoutineParamsSchema = z.strictObject({ clientId: id, routineId: id });

export const feedbackInputSchema = z.strictObject({
  body: z.string().trim().min(1, 'Bitte schreib etwas.').max(4000),
});

const person = z.object({ id, name: z.string(), email: z.string() });

export const trainerLinkSchema = z.object({
  id,
  status: z.enum(LINK_STATUS),
  /** Aus Sicht des Anfragenden: Bin ich Trainer oder Kunde? */
  role: z.enum(['trainer', 'client']),
  /** Das Gegenüber. Name und E-Mail nur, solange die Anfrage offen oder aktiv ist. */
  partner: person.nullable(),
  requestedAt: timestamp,
  decidedAt: timestamp.nullable(),
  endedAt: timestamp.nullable(),
});
export type TrainerLink = z.infer<typeof trainerLinkSchema>;

export const feedbackSchema = z.object({
  id,
  workoutId: id,
  trainerName: z.string(),
  body: z.string(),
  createdAt: timestamp,
});
export type Feedback = z.infer<typeof feedbackSchema>;
