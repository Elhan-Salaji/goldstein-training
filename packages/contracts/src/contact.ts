/**
 * Anfrage aus den Formularen Erstgespräch (Startseite) und Paket (/mein-angebot/).
 * Die Website prüft damit vor dem Absenden, die API (ADR 0014) prüft dieselben
 * Regeln verbindlich. zod/mini, damit im Browser nur wenige KB ankommen.
 */
import * as z from 'zod/mini';

export const TRAINING_GOALS = [
  'Abnehmen',
  'Allgemeine Fitness',
  'Athletik',
  'Body Toning',
  'Muskelaufbau',
  'Schmerzreduktion',
  'Bewegungs-Schulung',
] as const;

export const CONTACT_FORMS = ['erstgespraech', 'paket'] as const;

/** Texte wie live in Avada Forms, Anrede „du“ (Abweichung 16). */
export const CONTACT_MESSAGES = {
  success: 'Vielen Dank für deine Nachricht. Sie wurde gesendet.',
  error:
    'Beim Senden deiner Nachricht ist ein Fehler aufgetreten. Bitte versuche es später erneut.',
  required: 'Bitte fülle dieses Feld aus.',
  phone: 'Bitte gib eine gültige Telefonnummer ein.',
  email: 'Bitte gib eine gültige E-Mail-Adresse ein.',
  goal: 'Bitte wähle ein Trainingsziel aus.',
  consent: 'Bitte stimme der Verarbeitung deiner Daten zu.',
} as const;

const required = (max: number) =>
  z
    .string()
    .check(
      z.trim(),
      z.minLength(1, CONTACT_MESSAGES.required),
      z.maxLength(max, CONTACT_MESSAGES.required),
    );

export const contactRequestSchema = z
  .object({
    form: z.enum(CONTACT_FORMS),
    name: required(100),
    // Ziffern, Leerzeichen und übliche Trennzeichen, mindestens 6 Ziffern.
    telefon: required(40).check(
      z.regex(/^\+?[\d\s()/-]+$/, CONTACT_MESSAGES.phone),
      z.refine((value) => value.replace(/\D/g, '').length >= 6, CONTACT_MESSAGES.phone),
    ),
    email: z.optional(
      z.union([z.literal(''), z.email(CONTACT_MESSAGES.email).check(z.maxLength(200))]),
    ),
    trainingsziel: z.optional(z.enum(TRAINING_GOALS, CONTACT_MESSAGES.goal)),
    einwilligung: z.literal(true, CONTACT_MESSAGES.consent),
  })
  .check(
    z.refine((value) => value.form !== 'paket' || value.trainingsziel !== undefined, {
      message: CONTACT_MESSAGES.goal,
      path: ['trainingsziel'],
    }),
  );

export type ContactRequest = z.infer<typeof contactRequestSchema>;
