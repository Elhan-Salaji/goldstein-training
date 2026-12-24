import { contactRequestSchema, type ContactRequest } from '@gt/contracts';

/** Geprüfte Felder in der Reihenfolge des Formulars. */
export const CONTACT_FIELDS = [
  'name',
  'telefon',
  'email',
  'trainingsziel',
  'einwilligung',
] as const;

export type ContactField = (typeof CONTACT_FIELDS)[number];

export type CheckResult =
  | { success: true; data: ContactRequest }
  | { success: false; errors: Partial<Record<ContactField, string>> };

/** Prüft die Formulardaten mit dem Schema und sammelt je Feld die erste Meldung. */
export function checkRequest(data: FormData, form: string): CheckResult {
  const goal = data.get('trainingsziel');
  const result = contactRequestSchema.safeParse({
    form,
    name: data.get('name') ?? '',
    telefon: data.get('telefon') ?? '',
    email: data.get('email') ?? '',
    trainingsziel: typeof goal === 'string' && goal !== '' ? goal : undefined,
    einwilligung: data.get('einwilligung') === 'on',
  });
  if (result.success) return { success: true, data: result.data };

  const errors: Partial<Record<ContactField, string>> = {};
  for (const issue of result.error.issues) {
    const field = CONTACT_FIELDS.find((name) => name === issue.path[0]);
    if (field) errors[field] ??= issue.message;
  }
  return { success: false, errors };
}
