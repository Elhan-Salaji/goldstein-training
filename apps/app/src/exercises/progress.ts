/** Fortschritt einer Übung: Rekord-Kacheln und Diagrammdaten aus /stats/exercises/:id. */
import type { ExerciseStats } from '@gt/contracts';
import { RECORD_TYPES_BY_EXERCISE_TYPE } from '@gt/domain';
import { berlinDay, formatNumber } from '../lib/format.ts';
import type { Point } from '../ui/LineChart.tsx';

type SeriesKey = 'bestE1rmKg' | 'heaviestWeightKg' | 'maxReps';

export interface ChartMetric {
  key: SeriesKey;
  title: string;
  unit: string;
}

/** Was das Diagramm zeigt. Zeit- und Streckenübungen haben in V1 keins. */
export function chartMetric(type: ExerciseStats['exerciseType']): ChartMetric | null {
  switch (type) {
    case 'weight_reps':
      return { key: 'bestE1rmKg', title: 'Geschätztes 1RM', unit: 'kg' };
    case 'weighted_bodyweight':
    case 'weight_distance':
      return { key: 'heaviestWeightKg', title: 'Schwerstes Gewicht', unit: 'kg' };
    case 'bodyweight_reps':
    case 'assisted_bodyweight':
      return { key: 'maxReps', title: 'Meiste Wiederholungen', unit: 'Wdh.' };
    default:
      return null;
  }
}

const month = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', month: 'short' });
const dayMonth = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});

export const formatDayMonth = (day: string): string =>
  dayMonth.format(new Date(`${day}T12:00:00Z`));

/** Liegen alle Werte so nah beieinander, stünde an der Achse mehrmals derselbe Monat. */
const DAY_LABEL_SPAN_DAYS = 62;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Ein Punkt pro Workout mit Wert. Beschriftung: Monat, bei kurzen Zeiträumen Tag. */
export function chartPoints(
  series: ExerciseStats['series'],
  metric: ChartMetric,
  byDay: boolean,
): Point[] {
  const entries = series.flatMap((entry) => {
    const value = entry[metric.key];
    return value === null ? [] : [{ date: new Date(`${entry.date}T12:00:00Z`), value }];
  });
  const times = entries.map((entry) => entry.date.getTime());
  const days = byDay || Math.max(...times) - Math.min(...times) <= DAY_LABEL_SPAN_DAYS * DAY_MS;
  return entries.map(({ date, value }) => ({
    label: (days ? dayMonth : month).format(date),
    detail: dayMonth.format(date),
    value,
  }));
}

export interface RecordTile {
  type: ExerciseStats['records'][number]['type'];
  value: number;
  day: string;
  /** Im letzten Workout mit dieser Übung aufgestellt. */
  fresh: boolean;
}

/** Kacheln in fester Reihenfolge, nur Rekordarten, die zum Übungstyp passen. */
export function recordTiles(stats: ExerciseStats): RecordTile[] {
  const latest = stats.sessions[0]?.workoutId ?? null;
  return RECORD_TYPES_BY_EXERCISE_TYPE[stats.exerciseType]
    .filter((type) => type !== 'best_workout_volume')
    .flatMap((type) => {
      const record = stats.records.find((entry) => entry.type === type);
      if (record === undefined) return [];
      return [
        {
          type,
          value: record.value,
          day: berlinDay(new Date(record.achievedAt)),
          fresh: latest !== null && record.workoutId === latest,
        },
      ];
    });
}

/** Erste und letzte Zahl für die Beschreibung des Diagramms. */
export function chartDescription(metric: ChartMetric, points: Point[]): string {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return `${metric.title}: noch keine Daten`;
  return `Diagramm ${metric.title}: von ${formatNumber(first.value)} auf ${formatNumber(last.value)} ${metric.unit} in ${String(points.length)} Einheiten`;
}
