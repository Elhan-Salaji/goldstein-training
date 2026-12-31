import type { RoutineSummary, WorkoutDetail, WorkoutSummary } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { headlineRecord, incomplete, pickTodayRoutine, trainedDays } from './today.ts';

const routine = (id: string): RoutineSummary => ({
  id,
  name: `Routine ${id}`,
  folderId: null,
  exerciseNames: [],
  exerciseCount: 3,
  assignedByTrainer: false,
  updatedAt: '2026-11-01T10:00:00Z',
});

const workout = (id: string, routineId: string | null, startedAt: string): WorkoutSummary => ({
  id,
  name: 'W',
  routineId,
  startedAt,
  endedAt: startedAt,
  exerciseNames: [],
  exerciseCount: 1,
  completedSets: 3,
  volumeKg: 100,
  recordCount: 0,
});

describe('Heute dran', () => {
  it('ohne Routinen nichts', () => {
    expect(pickTodayRoutine([], [])).toBeNull();
  });

  it('noch nie trainierte Routine zuerst', () => {
    const today = pickTodayRoutine(
      [routine('a'), routine('b')],
      [workout('w1', 'a', '2026-12-01T10:00:00Z')],
    );
    expect(today).toEqual({ routine: routine('b'), lastDay: null });
  });

  it('sonst die, die am längsten her ist', () => {
    const today = pickTodayRoutine(
      [routine('a'), routine('b')],
      [
        workout('w3', 'a', '2026-12-02T10:00:00Z'),
        workout('w2', 'b', '2026-11-28T10:00:00Z'),
        workout('w1', 'a', '2026-11-25T10:00:00Z'),
      ],
    );
    expect(today?.routine.id).toBe('b');
    expect(today?.lastDay).toBe('2026-11-28');
  });

  it('Tage mit Training in Berlin', () => {
    const days = trainedDays([workout('w', null, '2026-12-03T23:30:00Z')]);
    expect([...days]).toEqual(['2026-12-04']);
  });
});

describe('Rekord-Hinweis', () => {
  const detail: WorkoutDetail = {
    id: 'w',
    name: 'Push',
    notes: '',
    routineId: null,
    startedAt: '2026-11-30T17:00:00Z',
    endedAt: '2026-11-30T18:00:00Z',
    exercises: [
      {
        id: 'we',
        exerciseId: 'bank',
        name: 'Bankdrücken LH',
        exerciseType: 'weight_reps',
        thumbnail: null,
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        sets: [
          { id: 's1', setType: 'normal', metrics: { weight_kg: 82.5, reps: 5 }, completed: true },
        ],
        previousSets: [],
      },
    ],
    records: [
      { exerciseId: 'bank', type: 'best_workout_volume', value: 412.5, setId: null },
      { exerciseId: 'bank', type: 'heaviest_weight', value: 82.5, setId: 's1' },
    ],
  };

  it('nimmt das schwerste Gewicht vor dem Volumen', () => {
    expect(headlineRecord(detail)).toEqual({
      day: '2026-11-30',
      exerciseName: 'Bankdrücken LH',
      type: 'heaviest_weight',
      value: 82.5,
      set: { weightKg: 82.5, reps: 5 },
    });
  });

  it('ohne Rekorde nichts', () => {
    expect(headlineRecord({ ...detail, records: [] })).toBeNull();
  });
});

describe('Widersprüchlicher Stand (#322)', () => {
  it('eine Serie ohne Workout gilt als unvollständig', () => {
    expect(incomplete(5, 0)).toBe(true);
    expect(incomplete(5, 3)).toBe(false);
    expect(incomplete(0, 0)).toBe(false);
  });
});
