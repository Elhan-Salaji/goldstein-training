import { describe, expect, it } from 'vitest';
import type { RoutineDoc, WorkoutDoc } from './store.ts';
import {
  activeWorkout,
  calendarOf,
  listWorkouts,
  type Lookup,
  monthOffline,
  overviewOffline,
  previousSetsOf,
  routineDetail,
  routineSummary,
  workoutDetail,
} from './views.ts';

const lookup: Lookup = (id) =>
  id === 'bank'
    ? { id, name: 'Bankdrücken LH', exerciseType: 'weight_reps', thumbnail: '/media/x/thumb' }
    : undefined;

const workout = (
  id: string,
  startedAt: string,
  weights: number[],
  endedAt: string | null = startedAt,
): WorkoutDoc => ({
  id,
  routineId: null,
  name: 'Push',
  notes: '',
  startedAt,
  endedAt,
  exercises: [
    {
      exerciseId: 'bank',
      supersetGroup: null,
      restSeconds: 90,
      notes: '',
      sets: [
        { setType: 'warmup', metrics: { weight_kg: 40, reps: 10 }, completed: true },
        ...weights.map((weight) => ({
          setType: 'normal' as const,
          metrics: { weight_kg: weight, reps: 5 },
          completed: true,
        })),
      ],
    },
  ],
});

const w1 = workout('w1', '2026-11-20T17:00:00Z', [80, 80]);
const w2 = workout('w2', '2026-11-27T17:00:00Z', [82.5]);
const open = workout('w3', '2026-12-04T07:00:00Z', [], null);
const all = [w1, w2, open];

describe('Ansichten aus dem lokalen Speicher', () => {
  it('Routine mit Namen aus dem Übungs-Zwischenspeicher, unbekannte Übung mit Platzhalter', () => {
    const doc: RoutineDoc = {
      id: 'r',
      name: 'Push',
      notes: '',
      folderId: null,
      assignedByTrainer: false,
      exercises: [
        {
          exerciseId: 'bank',
          supersetGroup: null,
          restSeconds: null,
          notes: '',
          sets: [{ setType: 'normal', targetMetrics: { weight_kg: 80 } }],
        },
        { exerciseId: 'fremd', supersetGroup: null, restSeconds: null, notes: '', sets: [] },
      ],
    };
    expect(routineSummary(doc, lookup).exerciseNames).toEqual([
      'Bankdrücken LH',
      'Übung (wird geladen)',
    ]);
    expect(routineDetail(doc, lookup).exercises[0]).toMatchObject({
      id: 'r:0',
      thumbnail: '/media/x/thumb',
      sets: [{ id: 'r:0:0', targetMetrics: { weight_kg: 80 } }],
    });
  });

  it('Detail mit „Letztes Mal“ aus dem vorherigen abgeschlossenen Workout', () => {
    const detail = workoutDetail(open, all, lookup);
    expect(detail.exercises[0]?.previousSets).toEqual([
      { setType: 'warmup', metrics: { weight_kg: 40, reps: 10 } },
      { setType: 'normal', metrics: { weight_kg: 82.5, reps: 5 } },
    ]);
    expect(detail.records).toEqual([]);
  });

  it('„Letztes Mal“ für eine einzelne Übung wie im Detail (#141)', () => {
    expect(previousSetsOf(open, all, 'bank')).toEqual(
      workoutDetail(open, all, lookup).exercises[0]?.previousSets,
    );
    expect(previousSetsOf(open, all, 'fremd')).toEqual([]);
    // Das erste Workout hat kein früheres.
    expect(previousSetsOf(w1, all, 'bank')).toEqual([]);
  });

  it('Rekorde wie auf dem Server: neues Gewicht zählt, Gleichstand nicht', () => {
    const records = workoutDetail(w2, all, lookup).records;
    expect(records.map((record) => record.type).sort()).toEqual([
      'best_e1rm',
      'best_set_volume',
      'heaviest_weight',
    ]);
    expect(records.find((record) => record.type === 'heaviest_weight')).toMatchObject({
      value: 82.5,
      setId: 'w2:0:1',
    });
  });

  it('Verlauf, laufendes Workout und Kalender', () => {
    const list = listWorkouts(all, lookup, { limit: 10 });
    expect(list.map((entry) => entry.id)).toEqual(['w2', 'w1']);
    expect(list[1]).toMatchObject({ completedSets: 2, volumeKg: 800, recordCount: 5 });
    expect(
      listWorkouts(all, lookup, { limit: 10, before: w2.startedAt }).map((entry) => entry.id),
    ).toEqual(['w1']);
    expect(activeWorkout(all)?.id).toBe('w3');
    expect(calendarOf(all, '2026-11').days).toEqual([
      { date: '2026-11-20', workouts: 1 },
      { date: '2026-11-27', workouts: 1 },
    ]);
  });

  it('Statistik offline mit Serie', () => {
    const stats = overviewOffline(all, '1m', new Date('2026-12-04T10:00:00Z'));
    expect(stats).toMatchObject({
      workouts: 2,
      completedSets: 3,
      volumeKg: 1212.5,
      streakWeeks: 2,
      muscles: [],
    });
    expect(stats.weeks.map((week) => week.weekStart)).toEqual(['2026-11-16', '2026-11-23']);
  });
});

describe('Monatsüberblick ohne Netz (#144)', () => {
  const master = {
    muscleGroups: [
      { id: 1, key: 'chest', name: 'Brust' },
      { id: 4, key: 'arms', name: 'Arme' },
    ],
    muscles: [
      { id: 4, name: 'Brust', nameLatin: 'Pectoralis major', isFront: true, groupId: 1 },
      { id: 5, name: 'Trizeps', nameLatin: 'Triceps brachii', isFront: false, groupId: 4 },
    ],
  };
  const muscles = (id: string) => (id === 'bank' ? { primary: [4], secondary: [5] } : undefined);
  // 31.10. 23:30 Uhr Berliner Zeit (UTC+1) gehört zum Oktober, 00:30 Uhr am 1.11. zum November.
  const october = workout('w0', '2026-10-31T22:30:00Z', [50]);
  const november = workout('w00', '2026-10-31T23:30:00Z', [60]);

  it('Summen ohne Aufwärmsätze, Vormonat, Muskelgruppen wie auf dem Server', () => {
    const stats = monthOffline([october, november, ...all], '2026-11', muscles, master);
    expect(stats.totals).toEqual({
      workouts: 3,
      durationSeconds: 0,
      volumeKg: 1512.5,
      completedSets: 4,
    });
    expect(stats.previous).toMatchObject({ workouts: 1, completedSets: 1, volumeKg: 250 });
    expect(stats.muscleGroups).toEqual([
      { groupId: 1, name: 'Brust', sets: 4 },
      { groupId: 4, name: 'Arme', sets: 2 },
    ]);
    expect(stats.muscles.map(({ muscleId, sets }) => [muscleId, sets])).toEqual([
      [4, 4],
      [5, 2],
    ]);
  });

  it('ohne Stammdaten: Summen ja, Muskeln nein', () => {
    const stats = monthOffline(all, '2026-11', muscles, null);
    expect(stats.totals.workouts).toBe(2);
    expect(stats.muscleGroups).toEqual([]);
    expect(stats.muscles).toEqual([]);
  });
});
