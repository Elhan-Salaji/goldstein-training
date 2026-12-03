import { milestoneCreateSchema } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  emptyMilestoneForm,
  fromMilestone,
  suggestKey,
  toCreatePayload,
  toUpdatePayload,
} from './milestone-form.ts';

const BENCH = '0193a0a0-0000-7000-8000-000000000001';

describe('Meilenstein-Formular', () => {
  it('Schlüssel aus dem Namen', () => {
    expect(suggestKey('Erster Klimmzug!')).toBe('erster-klimmzug');
    expect(suggestKey('100 kg Bankdrücken')).toBe('100-kg-bankdruecken');
    expect(suggestKey('  Größe  ')).toBe('groesse');
  });

  it('Anlegen: Übungsregel mit Komma-Schwelle ist gültig', () => {
    const payload = toCreatePayload({
      ...emptyMilestoneForm,
      key: 'bank-82-5',
      name: 'Bank 82,5',
      metric: 'exercise_max_weight',
      threshold: '82,5',
      exerciseId: BENCH,
    });
    expect(payload.rule).toEqual({
      metric: 'exercise_max_weight',
      exerciseId: BENCH,
      threshold: 82.5,
    });
    expect(milestoneCreateSchema.safeParse(payload).success).toBe(true);
  });

  it('Anlegen ohne Übung bei Übungsregel scheitert an der Prüfung', () => {
    const payload = toCreatePayload({
      ...emptyMilestoneForm,
      key: 'x',
      name: 'X',
      metric: 'exercise_max_reps',
      threshold: '1',
    });
    expect(milestoneCreateSchema.safeParse(payload).success).toBe(false);
  });

  it('Bearbeiten schickt nur Änderungen', () => {
    const original = fromMilestone({
      id: BENCH,
      key: 'hundert',
      name: '100 Workouts',
      description: '',
      rule: { metric: 'workout_count', threshold: 100 },
      active: true,
      exerciseName: null,
    });
    expect(toUpdatePayload(original, original)).toEqual({});
    expect(toUpdatePayload({ ...original, active: false }, original)).toEqual({ active: false });
    expect(toUpdatePayload({ ...original, threshold: '150' }, original)).toEqual({
      rule: { metric: 'workout_count', threshold: 150 },
    });
  });
});
