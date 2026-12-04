import { describe, expect, it } from 'vitest';
import { formatWhen } from '../lib/format.ts';
import { exerciseLine, formatTopRecord, initials } from './format.ts';

describe('Community-Texte', () => {
  it('Initialen', () => {
    expect(initials('Lena Krüger')).toBe('LK');
    expect(initials('anna')).toBe('AN');
    expect(initials('  Tim  von  Berg ')).toBe('TB');
    expect(initials('')).toBe('?');
  });

  it('Rekord der Karte mit Satz, sonst Art und Wert', () => {
    const base = { exerciseId: 'x', exerciseName: 'Bankdrücken LH', value: 82.5 };
    expect(formatTopRecord({ ...base, type: 'heaviest_weight', weightKg: 82.5, reps: 5 })).toBe(
      'Bankdrücken LH: 82,5 kg × 5',
    );
    expect(
      formatTopRecord({
        ...base,
        type: 'best_workout_volume',
        value: 7840,
        weightKg: null,
        reps: null,
      }),
    ).toBe('Bankdrücken LH: Bestes Workout-Volumen 7.840 kg');
  });

  it('Übungszeile mit Rest', () => {
    expect(exerciseLine(['A', 'B', 'C', 'D'], 5)).toBe('A · B · C · +2 weitere');
    expect(exerciseLine(['A'], 1)).toBe('A');
  });

  it('Zeitpunkt: heute, gestern, sonst Datum (Berlin)', () => {
    const now = new Date('2026-12-04T20:00:00Z');
    expect(formatWhen('2026-12-04T06:40:00Z', now)).toBe('heute, 7:40');
    expect(formatWhen('2026-12-03T17:10:00Z', now)).toBe('gestern, 18:10');
    expect(formatWhen('2026-12-01T10:00:00Z', now)).toMatch(/1\. Dez/);
  });
});
