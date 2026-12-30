import { describe, expect, it } from 'vitest';
import { TRAINER_SHARING_CONSENT, trainerRequestSchema } from './trainer.ts';

describe('Freigabe für den Trainer', () => {
  it('nennt alles, was der Trainer sieht, und ab wann', () => {
    for (const part of [
      'Workouts samt Notizen',
      'Routinen',
      'Rekorde',
      'Statistiken',
      'Körpermaße',
      'sobald er zugesagt hat',
    ]) {
      expect(TRAINER_SHARING_CONSENT.text).toContain(part);
    }
  });

  it('der alten Version lässt sich nicht mehr zustimmen', () => {
    const request = { trainerEmail: 'trainer@example.org', consentVersion: '2026-12-04' };
    expect(trainerRequestSchema.safeParse(request).success).toBe(false);
    const current = { ...request, consentVersion: TRAINER_SHARING_CONSENT.version };
    expect(trainerRequestSchema.safeParse(current).success).toBe(true);
  });
});
