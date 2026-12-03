import { describe, expect, it } from 'vitest';
import { checkMetrics, type MetricRule } from './metrics.ts';
import { evaluate, parseRule, type UserStats } from './milestones.ts';
import {
  bestOfWorkout,
  currentBests,
  newRecords,
  recordHistory,
  type WorkoutOfExercise,
} from './records.ts';
import { estimateOneRepMax, type LoggedSet, setVolume, totalVolume } from './sets.ts';
import { weeklyStreak } from './streaks.ts';
import { kgToLb, lbToKg } from './units.ts';

let next = 0;
const set = (weightKg: number, reps: number, changes: Partial<LoggedSet> = {}): LoggedSet => ({
  id: `s${String(++next)}`,
  setType: 'normal',
  completed: true,
  weightKg,
  reps,
  ...changes,
});
const workout = (id: string, day: number, sets: LoggedSet[]): WorkoutOfExercise => ({
  workoutId: id,
  at: new Date(Date.UTC(2026, 10, day, 18)),
  sets,
});

describe('1RM und Volumen', () => {
  it('Epley als Standard, Brzycki wählbar, eine Wiederholung ist das Gewicht selbst', () => {
    expect(estimateOneRepMax(82.5, 5)).toBe(96.3);
    expect(estimateOneRepMax(82.5, 5, 'brzycki')).toBe(92.8);
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });

  it('kein 1RM über 12 Wiederholungen, ohne Gewicht oder mit unsinnigen Werten', () => {
    expect(estimateOneRepMax(60, 13)).toBeNull();
    expect(estimateOneRepMax(60, 12)).toBe(84);
    for (const [weight, reps] of [
      [0, 5],
      [-10, 5],
      [60, 0],
      [60, 2.5],
      [Number.NaN, 5],
      [null, 5],
      [60, undefined],
    ] as const) {
      expect(estimateOneRepMax(weight, reps)).toBeNull();
    }
  });

  it('Aufwärmsätze und nicht abgehakte Sätze zählen nicht zum Volumen', () => {
    const sets = [
      set(40, 10, { setType: 'warmup' }),
      set(80, 5),
      set(82.5, 5),
      set(82.5, 5, { completed: false }),
      set(60, 8, { setType: 'drop' }),
    ];
    expect(sets.map(setVolume)).toEqual([0, 400, 412.5, 0, 480]);
    expect(totalVolume(sets)).toBe(1292.5);
    expect(totalVolume([set(0.1, 3), set(0.2, 1)])).toBe(0.5);
  });
});

describe('Rekorde', () => {
  it('bestes je Rekordart im Workout, Gleichstand behält den früheren Satz', () => {
    const first = set(80, 5);
    const sets = [set(40, 15, { setType: 'warmup' }), first, set(80, 5), set(60, 10)];
    expect(bestOfWorkout('weight_reps', sets)).toEqual([
      { type: 'heaviest_weight', value: 80, setId: first.id },
      { type: 'best_e1rm', value: 93.3, setId: first.id },
      { type: 'most_reps', value: 10, setId: sets[3]?.id },
      { type: 'best_set_volume', value: 600, setId: sets[3]?.id },
      { type: 'best_workout_volume', value: 1400, setId: null },
    ]);
  });

  it('Rekordarten hängen vom Übungstyp ab', () => {
    const sets = [set(20, 8)];
    expect(bestOfWorkout('weighted_bodyweight', sets).map((c) => c.type)).toEqual([
      'heaviest_weight',
      'most_reps',
    ]);
    expect(bestOfWorkout('assisted_bodyweight', sets).map((c) => c.type)).toEqual(['most_reps']);
    expect(bestOfWorkout('duration', [set(0, 0, { durationS: 60 })])).toEqual([]);
  });

  it('Drop-Sätze und Sätze bis Versagen zählen, Aufwärmen nie', () => {
    const types = bestOfWorkout('weight_reps', [
      set(100, 3, { setType: 'warmup' }),
      set(70, 6, { setType: 'drop' }),
    ]);
    expect(types.find((c) => c.type === 'heaviest_weight')?.value).toBe(70);
  });

  it('neu ist nur, was den bisherigen Bestwert übertrifft', () => {
    const candidates = bestOfWorkout('weight_reps', [set(80, 5)]);
    const fresh = newRecords({ heaviest_weight: 80, best_e1rm: 90, most_reps: 12 }, candidates);
    expect(fresh.map((c) => c.type)).toEqual([
      'best_e1rm',
      'best_set_volume',
      'best_workout_volume',
    ]);
    expect(newRecords({}, [])).toEqual([]);
  });

  it('Verlauf: Rekorde lösen sich ab, Reihenfolge nach Datum, nicht nach Eingabe', () => {
    const history = recordHistory('weight_reps', [
      workout('w3', 30, [set(82.5, 5)]),
      workout('w1', 16, [set(80, 5)]),
      workout('w2', 23, [set(80, 5)]),
    ]);
    const heaviest = history.filter((e) => e.type === 'heaviest_weight');
    expect(
      heaviest.map((e) => [e.workoutId, e.value, e.supersededAt?.getUTCDate() ?? null]),
    ).toEqual([
      ['w1', 80, 30],
      ['w3', 82.5, null],
    ]);
    expect(currentBests(history)).toMatchObject({ heaviest_weight: 82.5, best_e1rm: 96.3 });
  });

  it('wird das Rekord-Workout gelöscht, gilt wieder der vorherige Rekord', () => {
    const w1 = workout('w1', 16, [set(80, 5)]);
    const w3 = workout('w3', 30, [set(82.5, 5)]);
    expect(currentBests(recordHistory('weight_reps', [w1, w3])).heaviest_weight).toBe(82.5);
    const after = recordHistory('weight_reps', [w1]);
    expect(currentBests(after).heaviest_weight).toBe(80);
    expect(after.every((e) => e.supersededAt === null)).toBe(true);
  });

  it('gleicher Tag: die Workout-ID entscheidet, damit das Ergebnis stabil bleibt', () => {
    const a = workout('a', 16, [set(80, 5)]);
    const b = workout('b', 16, [set(80, 5)]);
    expect(recordHistory('weight_reps', [b, a])[0]?.workoutId).toBe('a');
  });
});

describe('Serien', () => {
  it('zählt Wochen in Folge, die laufende Woche bricht nichts', () => {
    // 3.12.2026 ist ein Donnerstag.
    const days = ['2026-11-16', '2026-11-25', '2026-11-30', '2026-11-30'];
    expect(weeklyStreak(days, '2026-12-03')).toBe(3);
    expect(weeklyStreak(['2026-11-16', '2026-11-25'], '2026-12-03')).toBe(2);
    expect(weeklyStreak(['2026-11-16'], '2026-12-03')).toBe(0);
    expect(weeklyStreak([], '2026-12-03')).toBe(0);
  });

  it('Sonntag gehört zur Woche davor, Montag beginnt eine neue', () => {
    expect(weeklyStreak(['2026-11-29'], '2026-11-30')).toBe(1);
    expect(weeklyStreak(['2026-11-22', '2026-11-29'], '2026-12-07')).toBe(0);
    expect(weeklyStreak(['2026-12-28', '2027-01-04'], '2027-01-05')).toBe(2);
  });

  it('lehnt kaputte Daten ab', () => {
    expect(() => weeklyStreak(['3.12.2026'], '2026-12-03')).toThrow('Ungültiges Datum');
    expect(() => weeklyStreak(['2026-13-45'], '2026-12-03')).toThrow('Ungültiges Datum');
  });
});

describe('Meilensteine', () => {
  const stats: UserStats = {
    workoutCount: 87,
    streakWeeks: 6,
    totalVolumeKg: 120_500,
    maxRepsByExercise: { klimmzug: 1 },
    maxWeightByExercise: { bank: 82.5 },
  };

  it('liest Regeln aus der Datenbank, Unbekanntes wird ignoriert', () => {
    expect(parseRule({ metric: 'workout_count', threshold: 100 })).toEqual({
      metric: 'workout_count',
      threshold: 100,
    });
    expect(
      parseRule({ metric: 'exercise_max_reps', exerciseId: 'klimmzug', threshold: 1 }),
    ).toEqual({ metric: 'exercise_max_reps', exerciseId: 'klimmzug', threshold: 1 });
    for (const bad of [
      null,
      'workout_count',
      { metric: 'tanzen', threshold: 1 },
      { metric: 'workout_count', threshold: 0 },
      { metric: 'workout_count', threshold: '100' },
      { metric: 'workout_count', threshold: Number.POSITIVE_INFINITY },
      { metric: 'exercise_max_reps', threshold: 1 },
      { metric: 'exercise_max_weight', exerciseId: '', threshold: 1 },
    ]) {
      expect(parseRule(bad)).toBeNull();
    }
  });

  it('wertet jeden Regeltyp mit Fortschritt aus', () => {
    const check = (rule: unknown) => {
      const parsed = parseRule(rule);
      if (parsed === null) throw new Error('Regel ungültig');
      return evaluate(parsed, stats);
    };
    expect(check({ metric: 'workout_count', threshold: 100 })).toEqual({
      achieved: false,
      current: 87,
      threshold: 100,
      ratio: 0.87,
    });
    expect(check({ metric: 'streak_weeks', threshold: 4 }).achieved).toBe(true);
    expect(check({ metric: 'streak_weeks', threshold: 4 }).ratio).toBe(1);
    expect(check({ metric: 'total_volume_kg', threshold: 100_000 }).achieved).toBe(true);
    expect(
      check({ metric: 'exercise_max_reps', exerciseId: 'klimmzug', threshold: 1 }).achieved,
    ).toBe(true);
    expect(check({ metric: 'exercise_max_reps', exerciseId: 'dips', threshold: 1 }).current).toBe(
      0,
    );
    expect(check({ metric: 'exercise_max_weight', exerciseId: 'bank', threshold: 100 }).ratio).toBe(
      0.825,
    );
  });
});

describe('Einheiten', () => {
  it('rechnet hin und zurück ohne Verlust', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 3);
    expect(lbToKg(kgToLb(82.5))).toBeCloseTo(82.5, 10);
  });
});

describe('Satzwerte', () => {
  const rules: MetricRule[] = [
    { key: 'weight_kg', required: true, valueType: 'decimal', min: 0, max: 1000 },
    { key: 'reps', required: true, valueType: 'integer', min: 0, max: 1000 },
    { key: 'rpe', required: false, valueType: 'decimal', min: 1, max: 10 },
  ];

  it('erlaubt passende Werte, Zielwerte dürfen unvollständig sein', () => {
    expect(checkMetrics({ weight_kg: 82.5, reps: 5, rpe: 8.5 }, rules, { complete: true })).toEqual(
      [],
    );
    expect(checkMetrics({ reps: 8 }, rules, { complete: false })).toEqual([]);
  });

  it('meldet fehlende, fremde, kaputte und zu große Werte', () => {
    expect(
      checkMetrics({ reps: 5.5, distance_m: 100, rpe: 11, weight_kg: '80' }, rules, {
        complete: true,
      }).map((issue) => issue.key),
    ).toEqual(['reps', 'distance_m', 'rpe', 'weight_kg']);
    expect(checkMetrics({ reps: 5 }, rules, { complete: true })).toEqual([
      { key: 'weight_kg', message: 'Dieser Wert fehlt.' },
    ]);
    expect(checkMetrics({ weight_kg: Number.NaN, reps: 5 }, rules, { complete: true })).toEqual([
      { key: 'weight_kg', message: 'Bitte gib eine Zahl ein.' },
    ]);
  });
});
