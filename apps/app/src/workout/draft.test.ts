import type { TypeMetric, WorkoutDetail } from '@gt/contracts';
import { describe, expect, it } from 'vitest';
import {
  addSet,
  appendExercise,
  currentPosition,
  type Draft,
  fillFromPrevious,
  finishedExercises,
  formatMetric,
  formatPrevious,
  insertSet,
  removeSet,
  fromDetail,
  hasEntries,
  liveVolume,
  type MetricsByType,
  openSets,
  parseMetric,
  recordPreview,
  setLabel,
  setProblem,
  toInput,
  updateSet,
  withPreviousSets,
  setLegend,
} from './draft.ts';

const kg: TypeMetric = {
  key: 'weight_kg',
  required: true,
  valueType: 'decimal',
  unitDimension: 'mass',
  min: 0,
  max: 1000,
};
const reps: TypeMetric = {
  key: 'reps',
  required: true,
  valueType: 'integer',
  unitDimension: 'count',
  min: 0,
  max: 1000,
};
const rpe: TypeMetric = {
  key: 'rpe',
  required: false,
  valueType: 'decimal',
  unitDimension: 'scale',
  min: 1,
  max: 10,
};
const time: TypeMetric = {
  key: 'duration_s',
  required: true,
  valueType: 'integer',
  unitDimension: 'time',
  min: 0,
  max: 86400,
};
const km: TypeMetric = {
  key: 'distance_m',
  required: true,
  valueType: 'decimal',
  unitDimension: 'length',
  min: 0,
  max: 1000000,
};
const byType: MetricsByType = { weight_reps: [kg, reps, rpe], duration: [time] };

const detail: WorkoutDetail = {
  id: 'w',
  name: 'Push',
  notes: '',
  routineId: null,
  startedAt: '2026-12-04T08:00:00Z',
  endedAt: null,
  records: [],
  exercises: [
    {
      id: 'e1',
      exerciseId: 'bank',
      name: 'Bankdrücken LH',
      exerciseType: 'weight_reps',
      thumbnail: null,
      supersetGroup: null,
      restSeconds: 90,
      notes: '',
      previousSets: [{ setType: 'normal', metrics: { weight_kg: 80, reps: 5 } }],
      sets: [
        { id: 's1', setType: 'warmup', metrics: { weight_kg: 40, reps: 10 }, completed: true },
        { id: 's2', setType: 'normal', metrics: { weight_kg: 82.5, reps: 5 }, completed: false },
      ],
    },
  ],
};

describe('Werte', () => {
  it('liest Komma, Punkt, Zeit und Strecke', () => {
    expect(parseMetric(kg, '82,5')).toBe(82.5);
    expect(parseMetric(kg, '82.5')).toBe(82.5);
    expect(parseMetric(kg, '')).toBeNull();
    expect(parseMetric(kg, 'abc')).toBeNaN();
    expect(parseMetric(reps, '5,5')).toBeNaN();
    expect(parseMetric(time, '1:30')).toBe(90);
    expect(parseMetric(time, '1:02:03')).toBe(3723);
    expect(parseMetric(time, '45')).toBe(45);
    expect(parseMetric(time, '1:75')).toBeNaN();
    expect(parseMetric(km, '5,2')).toBe(5200);
  });

  it('schreibt Werte fürs Eingabefeld', () => {
    expect(formatMetric(kg, 82.5)).toBe('82,5');
    expect(formatMetric(kg, 1000)).toBe('1000');
    expect(formatMetric(time, 90)).toBe('1:30');
    expect(formatMetric(km, 5200)).toBe('5,2');
    expect(formatPrevious([kg, reps, rpe], { weight_kg: 80, reps: 5, rpe: 8 })).toBe('80 × 5');
  });

  it('prüft Pflichtfelder und Grenzen vor dem Abhaken', () => {
    const set = {
      key: 'x',
      setType: 'normal' as const,
      completed: false,
      values: { weight_kg: '80' },
    };
    expect(setProblem([kg, reps, rpe], set)).toBe('Bitte Wdh eintragen.');
    expect(
      setProblem([kg, reps, rpe], { ...set, values: { weight_kg: '80', reps: '5', rpe: '11' } }),
    ).toBe('RPE: zwischen 1 und 10.');
    expect(
      setProblem([kg, reps, rpe], { ...set, values: { weight_kg: '80', reps: '5' } }),
    ).toBeNull();
  });
});

describe('Workout', () => {
  const draft = fromDetail(detail, byType);

  it('übernimmt die Sätze als Text', () => {
    expect(draft.exercises[0]?.sets[1]?.values).toEqual({ weight_kg: '82,5', reps: '5' });
  });

  it('findet den aktuellen Satz und nummeriert ohne Aufwärmsätze', () => {
    expect(currentPosition(draft)).toEqual({ exercise: 0, set: 1 });
    const sets = draft.exercises[0]?.sets ?? [];
    expect(setLabel(sets, 0)).toBe('A');
    expect(setLabel(sets, 1)).toBe('1');
  });

  it('zählt Volumen nur für abgehakte Arbeitssätze', () => {
    expect(liveVolume(draft, byType)).toBe(0);
    const done = updateSet(draft, { exercise: 0, set: 1 }, (set) => ({ ...set, completed: true }));
    expect(liveVolume(done, byType)).toBe(412.5);
    expect(currentPosition(done)).toBeNull();
    expect(finishedExercises(done)).toBe(1);
  });

  it('neuer Satz übernimmt die letzten Werte', () => {
    const exercise = addSet(draft.exercises[0] as Draft['exercises'][number]);
    expect(exercise.sets[2]).toMatchObject({
      setType: 'normal',
      values: { weight_kg: '82,5', reps: '5' },
      completed: false,
    });
  });

  it('schickt fehlerhafte abgehakte Sätze als offen', () => {
    const broken = updateSet(draft, { exercise: 0, set: 1 }, (set) => ({
      ...set,
      completed: true,
      values: { weight_kg: '82,5', reps: '' },
    }));
    const input = toInput(broken, byType);
    expect(input.exercises[0]?.sets[1]).toEqual({
      setType: 'normal',
      metrics: { weight_kg: 82.5 },
      completed: false,
    });
    expect(input.exercises[0]?.sets[0]).toEqual({
      setType: 'warmup',
      metrics: { weight_kg: 40, reps: 10 },
      completed: true,
    });
  });

  it('sagt Rekorde voraus, Gleichstand zählt nicht', () => {
    const exercise = draft.exercises[0] as Draft['exercises'][number];
    const preview = recordPreview(exercise, 1, [kg, reps, rpe], {
      heaviest_weight: 80,
      best_e1rm: 100,
      most_reps: 12,
      best_set_volume: 400,
    });
    expect(preview.map((entry) => entry.type)).toEqual(['heaviest_weight', 'best_set_volume']);
    expect(recordPreview(exercise, 0, [kg, reps, rpe], {})).toEqual([]);
  });
});

describe('Werte vom letzten Mal (#141)', () => {
  const previous = { setType: 'normal' as const, metrics: { weight_kg: 62.5, reps: 8, rpe: 8 } };
  const empty = { key: 's', setType: 'normal' as const, values: {}, completed: false };

  it('füllt leere Pflichtfelder beim Abhaken, ausgefüllte bleiben', () => {
    expect(fillFromPrevious(empty, previous, byType['weight_reps'] ?? []).values).toEqual({
      weight_kg: '62,5',
      reps: '8',
    });
    const typed = { ...empty, values: { weight_kg: '65', reps: '' } };
    expect(fillFromPrevious(typed, previous, byType['weight_reps'] ?? []).values).toEqual({
      weight_kg: '65',
      reps: '8',
    });
  });

  it('ohne Satz vom letzten Mal bleibt alles, wie es ist', () => {
    expect(fillFromPrevious(empty, undefined, byType['weight_reps'] ?? [])).toBe(empty);
    const full = { ...empty, values: { weight_kg: '70', reps: '6' } };
    expect(fillFromPrevious(full, previous, byType['weight_reps'] ?? [])).toBe(full);
  });

  it('neu hinzugefügte Übung bekommt die Sätze nachträglich', () => {
    const base = fromDetail(detail, byType);
    const added = appendExercise(base, {
      exerciseId: 'kniebeuge',
      name: 'Kniebeuge',
      exerciseType: 'weight_reps',
      thumbnail: null,
    });
    expect(added.exercises[1]?.previousSets).toEqual([]);
    const next = withPreviousSets(added, 'kniebeuge', [previous]);
    expect(next.exercises[1]?.previousSets).toEqual([previous]);
    // Bankdrücken hatte schon Werte, die bleiben.
    expect(next.exercises[0]?.previousSets).toEqual(base.exercises[0]?.previousSets);
    // Nichts zu tun: dasselbe Objekt, kein neues Rendern.
    expect(withPreviousSets(next, 'kniebeuge', [previous])).toBe(next);
    expect(withPreviousSets(added, 'kniebeuge', [])).toBe(added);
  });
});

describe('setLegend', () => {
  it('erklärt nur die vorkommenden Kürzel', () => {
    const set = (setType: 'normal' | 'warmup' | 'failure') => ({
      key: setType,
      setType,
      values: {},
      completed: false,
    });
    expect(setLegend([set('normal')])).toBe('');
    expect(setLegend([set('failure'), set('normal'), set('warmup')])).toBe(
      'A = Aufwärmen · V = Versagen',
    );
  });
});

describe('Rückfragen im Workout (#220)', () => {
  const set = (completed: boolean, values: Record<string, string> = {}) => ({
    key: `${String(completed)}-${JSON.stringify(values)}`,
    setType: 'normal' as const,
    values,
    completed,
  });
  const exercise = (...sets: ReturnType<typeof set>[]) => ({
    key: 'e',
    exerciseId: 'e',
    name: 'Bankdrücken',
    exerciseType: 'weight_reps' as const,
    thumbnail: null,
    supersetGroup: null,
    restSeconds: null,
    notes: '',
    previousSets: [],
    sets,
  });
  const draft = (...exercises: ReturnType<typeof exercise>[]) => ({
    name: '',
    notes: '',
    startedAt: '2026-12-24T10:00:00.000Z',
    exercises,
  });

  it('zählt offene Sätze über alle Übungen', () => {
    expect(openSets(draft(exercise(set(true), set(false)), exercise(set(false))))).toBe(2);
    expect(openSets(draft(exercise(set(true))))).toBe(0);
    expect(openSets(draft())).toBe(0);
  });

  it('erkennt Eingetragenes und Abgehaktes, leere Sätze nicht', () => {
    expect(hasEntries(exercise())).toBe(false);
    expect(hasEntries(exercise(set(false), set(false, { weight_kg: ' ' })))).toBe(false);
    expect(hasEntries(exercise(set(false, { weight_kg: '60' })))).toBe(true);
    expect(hasEntries(exercise(set(true)))).toBe(true);
  });
});

describe('Satz zurückholen', () => {
  const set = (key: string) => ({ key, setType: 'normal' as const, completed: false, values: {} });
  const draft = {
    name: 'W',
    notes: '',
    startedAt: '2026-12-01T10:00:00Z',
    exercises: [
      {
        key: 'e',
        exerciseId: 'x',
        name: 'Drücken',
        exerciseType: 'weight_reps' as const,
        thumbnail: null,
        supersetGroup: null,
        restSeconds: null,
        notes: '',
        previousSets: [],
        sets: [set('a'), set('b'), set('c')],
      },
    ],
  };

  it('setzt den entfernten Satz an dieselbe Stelle', () => {
    const position = { exercise: 0, set: 1 };
    const without = removeSet(draft, position);
    expect(without.exercises[0]?.sets.map((entry) => entry.key)).toEqual(['a', 'c']);
    expect(insertSet(without, position, set('b'))).toEqual(draft);
  });
});
