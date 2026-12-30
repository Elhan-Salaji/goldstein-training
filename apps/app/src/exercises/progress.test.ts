import type { ExerciseStats } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import { chartDescription, chartMetric, chartPoints, recordTiles } from './progress.ts';

const stats: ExerciseStats = {
  exerciseId: 'bank',
  name: 'Bankdrücken LH',
  exerciseType: 'weight_reps',
  records: [
    { type: 'heaviest_weight', value: 82.5, achievedAt: '2026-11-30T17:00:00Z', workoutId: 'w2' },
    { type: 'most_reps', value: 12, achievedAt: '2026-10-02T17:00:00Z', workoutId: 'w1' },
    {
      type: 'best_workout_volume',
      value: 1200,
      achievedAt: '2026-11-30T17:00:00Z',
      workoutId: 'w2',
    },
  ],
  series: [
    {
      workoutId: 'w1',
      date: '2026-10-02',
      heaviestWeightKg: 60,
      bestE1rmKg: null,
      maxReps: 12,
      volumeKg: 720,
    },
    {
      workoutId: 'w2',
      date: '2026-11-30',
      heaviestWeightKg: 82.5,
      bestE1rmKg: 96.3,
      maxReps: 5,
      volumeKg: 1200,
    },
  ],
  sessions: [{ workoutId: 'w2', date: '2026-11-30', sets: [] }],
};

describe('Fortschritt', () => {
  it('wählt die Kennzahl nach Übungstyp', () => {
    expect(chartMetric('weight_reps')?.key).toBe('bestE1rmKg');
    expect(chartMetric('bodyweight_reps')?.key).toBe('maxReps');
    expect(chartMetric('duration')).toBeNull();
  });

  it('lässt Workouts ohne Wert weg', () => {
    const metric = chartMetric('weight_reps');
    if (metric === null) throw new Error('Kennzahl fehlt');
    expect(chartPoints(stats.series, metric, false)).toEqual([
      { label: '30. Nov.', detail: '30. Nov.', value: 96.3 },
    ]);
    expect(chartPoints(stats.series, metric, true)[0]?.label).toBe('30. Nov.');
    expect(chartDescription(metric, chartPoints(stats.series, metric, false))).toContain('96,3');
  });

  it('Achse: Tage bis 62 Tage Abstand, darüber Monate', () => {
    const metric = chartMetric('weight_reps');
    const base = stats.series[0];
    if (metric === null || base === undefined) throw new Error('Testdaten fehlen');
    const labels = (...dates: string[]) =>
      chartPoints(
        dates.map((date) => ({ ...base, date, bestE1rmKg: 90 })),
        metric,
        false,
      ).map((point) => point.label);
    expect(labels('2026-12-03', '2026-12-10', '2026-12-30')).toEqual([
      '3. Dez.',
      '10. Dez.',
      '30. Dez.',
    ]);
    expect(labels('2026-10-01', '2026-12-02')).toEqual(['1. Okt.', '2. Dez.']);
    expect(labels('2026-10-01', '2026-12-03')).toEqual(['Okt', 'Dez']);
  });

  it('Kacheln ohne Workout-Volumen, neu markiert', () => {
    expect(recordTiles(stats)).toEqual([
      { type: 'heaviest_weight', value: 82.5, day: '2026-11-30', fresh: true },
      { type: 'most_reps', value: 12, day: '2026-10-02', fresh: false },
    ]);
  });
});
