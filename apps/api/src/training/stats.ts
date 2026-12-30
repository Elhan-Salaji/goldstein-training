/**
 * Statistiken (#58). Gerechnet wird aus abgeschlossenen, nicht gelöschten
 * Workouts. Werte pro Workout liefert @gt/domain, Summen über viele Workouts
 * rechnet die Datenbank.
 */
import type {
  ExerciseStats,
  MilestoneProgressItem,
  MonthStats,
  MonthTotals,
  OverviewStats,
  StatRange,
} from '@gt/contracts';
import {
  bestOfWorkout,
  weeklyStreak,
  evaluate,
  type ExerciseType,
  type LoggedSet,
  parseRule,
  totalVolume,
} from '@gt/domain';
import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { milestoneDefinition, personalRecord, userMilestone } from '../db/schema/index.ts';
import { canAccessExercise, exerciseLabels } from '../exercises/repository.ts';
import { loadStats, TIME_ZONE, todayInBerlin } from './milestones.ts';
import { loadSets } from './records.ts';

const MAX_SESSIONS = 10;

/** Beginn des Zeitraums, null = alles. */
export function rangeStart(range: StatRange, now = new Date()): Date | null {
  if (range === 'all') return null;
  const start = new Date(now);
  start.setUTCMonth(start.getUTCMonth() - (range === '1m' ? 1 : range === '3m' ? 3 : 12));
  return start;
}

export async function exerciseStats(
  tx: Transaction,
  userId: string,
  exerciseId: string,
  range: StatRange,
): Promise<ExerciseStats | null> {
  if (!(await canAccessExercise(tx, userId, exerciseId))) return null;
  const label = (await exerciseLabels(tx, [exerciseId])).get(exerciseId);
  if (label === undefined) return null;

  const records = await tx
    .select()
    .from(personalRecord)
    .where(
      and(
        eq(personalRecord.userId, userId),
        eq(personalRecord.exerciseId, exerciseId),
        isNull(personalRecord.supersededAt),
        isNull(personalRecord.deletedAt),
      ),
    );

  const workouts = new Map<
    string,
    { at: Date; sets: (LoggedSet & { metrics: Record<string, number> })[] }
  >();
  for (const row of await loadSets(tx, userId, [exerciseId])) {
    let entry = workouts.get(row.workoutId);
    if (entry === undefined) {
      entry = { at: row.startedAt, sets: [] };
      workouts.set(row.workoutId, entry);
    }
    entry.sets.push({
      id: row.id,
      setType: row.setType,
      completed: row.completedAt !== null,
      weightKg: row.weightKg,
      reps: row.reps,
      durationS: row.durationS,
      distanceM: row.distanceM,
      metrics: row.metrics as Record<string, number>,
    });
  }

  const start = rangeStart(range);
  const ordered = [...workouts].sort(([, a], [, b]) => a.at.getTime() - b.at.getTime());
  const series = ordered
    .filter(([, entry]) => start === null || entry.at >= start)
    .map(([workoutId, entry]) => {
      const best = new Map(
        bestOfWorkout(label.exerciseType as ExerciseType, entry.sets).map((candidate) => [
          candidate.type,
          candidate.value,
        ]),
      );
      return {
        workoutId,
        date: todayInBerlin(entry.at),
        heaviestWeightKg: best.get('heaviest_weight') ?? null,
        bestE1rmKg: best.get('best_e1rm') ?? null,
        maxReps: best.get('most_reps') ?? null,
        volumeKg: totalVolume(entry.sets),
      };
    });

  const sessions = ordered
    .slice(-MAX_SESSIONS)
    .reverse()
    .map(([workoutId, entry]) => ({
      workoutId,
      date: todayInBerlin(entry.at),
      sets: entry.sets
        .filter((set) => set.completed)
        .map((set) => ({ setType: set.setType, metrics: set.metrics })),
    }));

  return {
    exerciseId,
    name: label.name,
    exerciseType: label.exerciseType,
    records: records.map((row) => ({
      type: row.type,
      value: row.value,
      achievedAt: row.achievedAt.toISOString(),
      workoutId: row.workoutId,
    })),
    series,
    sessions,
  };
}

/** Wochen in Folge mit Training, für einen bestimmten Nutzer (auch Kunde eines Trainers). */
async function streakOf(tx: Transaction, userId: string): Promise<number> {
  const days = await tx.execute<{ day: string }>(sql`
    select distinct to_char(started_at at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as day
    from workout
    where user_id = ${userId}::uuid and ended_at is not null and deleted_at is null`);
  return weeklyStreak(
    days.rows.map((row) => row.day),
    todayInBerlin(),
  );
}

/** Erster Tag des Monats und des Folgemonats, z. B. 2026-11 → 2026-11-01, 2026-12-01. */
function monthBounds(month: string): { from: string; to: string } {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  const next =
    number === 12
      ? `${String(year + 1)}-01`
      : `${String(year)}-${String(number + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${next}-01` };
}

function previousMonth(month: string): string {
  const [year = 1970, number = 1] = month.split('-').map(Number);
  return number === 1
    ? `${String(year - 1)}-12`
    : `${String(year)}-${String(number - 1).padStart(2, '0')}`;
}

/** Abgeschlossene Workouts eines Monats, Grenzen in Berliner Zeit. */
const inMonth = (userId: string, month: string) => {
  const { from, to } = monthBounds(month);
  return sql`w.user_id = ${userId}::uuid and w.ended_at is not null and w.deleted_at is null
    and w.started_at >= (${from}::timestamp at time zone ${TIME_ZONE})
    and w.started_at < (${to}::timestamp at time zone ${TIME_ZONE})`;
};

const countingSet = sql`we.deleted_at is null and s.deleted_at is null
  and s.completed_at is not null and s.set_type <> 'warmup'`;

/**
 * Sätze und Übungen desselben Nutzers. Am Ergebnis ändert das nichts, weil der
 * Fremdschlüssel (id, user_id) das erzwingt. Ohne die Bedingung liest Postgres
 * aber alle Zeilen aller Konten und prüft für jede die Policies.
 */
const setsOf = (userId: SQL) => sql`we.user_id = ${userId} and s.user_id = ${userId}`;

async function monthTotals(tx: Transaction, userId: string, month: string): Promise<MonthTotals> {
  const finished = inMonth(userId, month);
  const [workouts] = (
    await tx.execute<{ n: string; seconds: string | null }>(sql`
      select count(*) as n, sum(extract(epoch from w.ended_at - w.started_at))::bigint as seconds
      from workout w where ${finished}`)
  ).rows;
  const [sets] = (
    await tx.execute<{ sets: string; kg: string | null }>(sql`
      select count(*) as sets,
             sum(s.weight_kg * s.reps) filter (where s.weight_kg > 0 and s.reps > 0) as kg
      from workout_set s
      join workout_exercise we on we.id = s.workout_exercise_id
      join workout w on w.id = we.workout_id
      where ${finished} and ${countingSet} and ${setsOf(sql`${userId}::uuid`)}`)
  ).rows;
  return {
    workouts: Number(workouts?.n ?? 0),
    durationSeconds: Number(workouts?.seconds ?? 0),
    volumeKg: Math.round(Number(sets?.kg ?? 0) * 10) / 10,
    completedSets: Number(sets?.sets ?? 0),
  };
}

/** Monatsüberblick (#144) für den angemeldeten Nutzer. */
export async function monthStats(
  tx: Transaction,
  userId: string,
  month: string,
): Promise<MonthStats> {
  const muscles = await tx.execute<{
    muscle_id: number;
    group_id: number;
    name: string;
    sets: string;
  }>(sql`
    select m.id as muscle_id, m.group_id, m.name_de as name,
           sum(case em.role when 'primary' then 1 else 0.5 end) as sets
    from workout_set s
    join workout_exercise we on we.id = s.workout_exercise_id
    join workout w on w.id = we.workout_id
    join app.used_exercise_muscles(${userId}::uuid) em on em.exercise_id = we.exercise_id
    join muscle m on m.id = em.muscle_id
    where ${inMonth(userId, month)} and ${countingSet} and ${setsOf(sql`${userId}::uuid`)}
    group by m.id, m.group_id, m.name_de
    order by sets desc, m.name_de`);
  const groups = await tx.execute<{ id: number; name: string }>(sql`
    select id, name_de as name from muscle_group order by position, id`);
  const perGroup = new Map<number, number>();
  for (const row of muscles.rows) {
    perGroup.set(
      Number(row.group_id),
      (perGroup.get(Number(row.group_id)) ?? 0) + Number(row.sets),
    );
  }
  return {
    month,
    totals: await monthTotals(tx, userId, month),
    previous: await monthTotals(tx, userId, previousMonth(month)),
    muscleGroups: groups.rows.map((row) => ({
      groupId: Number(row.id),
      name: row.name,
      sets: perGroup.get(Number(row.id)) ?? 0,
    })),
    muscles: muscles.rows.map((row) => ({
      muscleId: Number(row.muscle_id),
      groupId: Number(row.group_id),
      name: row.name,
      sets: Number(row.sets),
    })),
  };
}

/** userId: der Nutzer selbst oder ein Kunde des angemeldeten Trainers (RLS prüft). */
export async function overviewStats(
  tx: Transaction,
  range: StatRange,
  userId: string,
): Promise<OverviewStats> {
  const start = rangeStart(range);
  const inRange =
    start === null ? sql`true` : sql`w.started_at >= ${start.toISOString()}::timestamptz`;
  const finished = sql`w.user_id = ${userId}::uuid and w.ended_at is not null
    and w.deleted_at is null and ${inRange}`;
  const own = sql`${userId}::uuid`;

  const [workoutTotals] = (
    await tx.execute<{ n: string; seconds: string | null }>(sql`
      select count(*) as n, sum(extract(epoch from w.ended_at - w.started_at))::bigint as seconds
      from workout w where ${finished}`)
  ).rows;
  const [setTotals] = (
    await tx.execute<{ sets: string; kg: string | null }>(sql`
      select count(*) as sets,
             sum(s.weight_kg * s.reps) filter (where s.weight_kg > 0 and s.reps > 0) as kg
      from workout_set s
      join workout_exercise we on we.id = s.workout_exercise_id
      join workout w on w.id = we.workout_id
      where ${finished} and ${countingSet} and ${setsOf(own)}`)
  ).rows;
  const weeks = await tx.execute<{ week: string; workouts: string; kg: string | null }>(sql`
    select to_char(date_trunc('week', w.started_at at time zone ${TIME_ZONE}), 'YYYY-MM-DD') as week,
           count(distinct w.id) as workouts,
           sum(s.weight_kg * s.reps) filter (
             where ${countingSet} and s.weight_kg > 0 and s.reps > 0) as kg
    from workout w
    left join workout_exercise we on we.workout_id = w.id and we.user_id = ${own}
    left join workout_set s on s.workout_exercise_id = we.id and s.user_id = ${own}
    where ${finished}
    group by week
    order by week`);
  const muscles = await tx.execute<{ muscle_id: number; name: string; sets: string }>(sql`
    select m.id as muscle_id, m.name_de as name,
           sum(case em.role when 'primary' then 1 else 0.5 end) as sets
    from workout_set s
    join workout_exercise we on we.id = s.workout_exercise_id
    join workout w on w.id = we.workout_id
    join app.used_exercise_muscles(${own}) em on em.exercise_id = we.exercise_id
    join muscle m on m.id = em.muscle_id
    where ${finished} and ${countingSet} and ${setsOf(own)}
    group by m.id, m.name_de
    order by sets desc, m.name_de`);

  const kg = (value: string | null | undefined) => Math.round(Number(value ?? 0) * 10) / 10;
  return {
    range,
    workouts: Number(workoutTotals?.n ?? 0),
    completedSets: Number(setTotals?.sets ?? 0),
    volumeKg: kg(setTotals?.kg),
    durationSeconds: Number(workoutTotals?.seconds ?? 0),
    streakWeeks: await streakOf(tx, userId),
    weeks: weeks.rows.map((row) => ({
      weekStart: row.week,
      workouts: Number(row.workouts),
      volumeKg: kg(row.kg),
    })),
    muscles: muscles.rows.map((row) => ({
      muscleId: Number(row.muscle_id),
      name: row.name,
      sets: Number(row.sets),
    })),
  };
}

/** Reihenfolge bei gleichem Fortschritt: gleiche Art zusammen, kleinstes Ziel zuerst (#123). */
const METRIC_ORDER: readonly string[] = [
  'workout_count',
  'streak_weeks',
  'total_volume_kg',
  'exercise_max_weight',
  'exercise_max_reps',
];

/**
 * Alle aktiven Meilensteine mit Fortschritt: offene (am weitesten zuerst), dann
 * erreichte. Ein neues Konto sieht so zuerst „Erstes Workout“, nicht das größte Ziel.
 */
export async function milestoneProgress(
  tx: Transaction,
  userId: string,
): Promise<MilestoneProgressItem[]> {
  const definitions = await tx
    .select({
      id: milestoneDefinition.id,
      key: milestoneDefinition.key,
      name: milestoneDefinition.name,
      description: milestoneDefinition.description,
      rule: milestoneDefinition.rule,
      achievedAt: userMilestone.achievedAt,
    })
    .from(milestoneDefinition)
    .leftJoin(
      userMilestone,
      and(eq(userMilestone.milestoneId, milestoneDefinition.id), eq(userMilestone.userId, userId)),
    )
    .where(eq(milestoneDefinition.active, true));
  const parsed = definitions.flatMap((definition) => {
    const rule = parseRule(definition.rule);
    return rule === null ? [] : [{ definition, rule }];
  });
  const exerciseIds = [
    ...new Set(parsed.flatMap(({ rule }) => ('exerciseId' in rule ? [rule.exerciseId] : []))),
  ].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const stats = await loadStats(tx, exerciseIds);

  const entries = parsed.map(({ definition, rule }) => {
    const progress = evaluate(rule, stats);
    const achieved = definition.achievedAt !== null;
    return {
      order: METRIC_ORDER.indexOf(rule.metric),
      item: {
        id: definition.id,
        key: definition.key,
        name: definition.name,
        description: definition.description,
        achievedAt: definition.achievedAt?.toISOString() ?? null,
        current: progress.current,
        threshold: progress.threshold,
        ratio: achieved ? 1 : progress.ratio,
      },
    };
  });
  return entries
    .sort(({ item: a, order: orderA }, { item: b, order: orderB }) => {
      if ((a.achievedAt === null) !== (b.achievedAt === null))
        return a.achievedAt === null ? -1 : 1;
      if (a.achievedAt !== null && b.achievedAt !== null)
        return b.achievedAt.localeCompare(a.achievedAt);
      return (
        b.ratio - a.ratio ||
        orderA - orderB ||
        a.threshold - b.threshold ||
        a.name.localeCompare(b.name)
      );
    })
    .map(({ item }) => item);
}
