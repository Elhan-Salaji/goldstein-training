import type { RoutineDetail } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { toRoutineInput } from './form.ts';

describe('Routine als Eingabe', () => {
  it('übernimmt Reihenfolge, Supersätze und Zielwerte ohne Server-Felder', () => {
    const detail: RoutineDetail = {
      id: 'r',
      name: 'Push',
      notes: 'Montags',
      folderId: null,
      assignedByTrainer: false,
      updatedAt: '2026-12-01T10:00:00Z',
      exercises: [
        {
          id: 're',
          exerciseId: 'bank',
          name: 'Bankdrücken LH',
          exerciseType: 'weight_reps',
          thumbnail: null,
          supersetGroup: 1,
          restSeconds: 90,
          notes: '',
          sets: [{ id: 's', setType: 'warmup', targetMetrics: { weight_kg: 40, reps: 10 } }],
        },
      ],
    };
    expect(toRoutineInput(detail)).toEqual({
      name: 'Push',
      notes: 'Montags',
      folderId: null,
      exercises: [
        {
          exerciseId: 'bank',
          supersetGroup: 1,
          restSeconds: 90,
          notes: '',
          sets: [{ setType: 'warmup', targetMetrics: { weight_kg: 40, reps: 10 } }],
        },
      ],
    });
  });
});
