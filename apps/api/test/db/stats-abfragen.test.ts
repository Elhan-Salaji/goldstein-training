/**
 * Feste Erwartungswerte für overview, month und milestones (#256). Sie galten
 * vor der Umstellung der Abfragen und müssen danach unverändert gelten: fremde,
 * gelöschte, offene und Aufwärm-Daten zählen nicht.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser } from '../../src/db/client.ts';
import { milestoneProgress, monthStats, overviewStats } from '../../src/training/stats.ts';
import { createTestDatabase, hasDatabase, type TestDatabase } from './harness.ts';

describe.skipIf(!hasDatabase)('Ergebnisse der Statistikabfragen', () => {
  let t: TestDatabase;
  let anna: string;
  let ben: string;
  let trainer: string;
  let bench: string;
  let squat: string;

  const insert = async (sql: string, values: unknown[]): Promise<string> =>
    (await t.admin.query<{ id: string }>(`${sql} returning id`, values)).rows[0]?.id ?? '';

  const user = (name: string) =>
    insert('insert into "user" (name, email, email_verified) values ($1, $2, true)', [
      name,
      `${name}@example.org`,
    ]);

  const workout = (userId: string, start: string, minutes: number | null, deleted = false) =>
    insert(
      `insert into workout (user_id, name, started_at, ended_at, deleted_at, visibility)
       values ($1, 'w', $2::timestamptz, $2::timestamptz + make_interval(mins => $3::int),
               case when $4 then now() end, 'public')`,
      [userId, start, minutes, deleted],
    );

  type Set = [kg: number, reps: number, state?: 'warmup' | 'open' | 'deleted'];

  const exercise = async (
    userId: string,
    workoutId: string,
    exerciseId: string,
    sets: Set[],
    deleted = false,
  ) => {
    const id = await insert(
      `insert into workout_exercise (user_id, workout_id, exercise_id, position, deleted_at)
       values ($1, $2, $3, 0, case when $4 then now() end)`,
      [userId, workoutId, exerciseId, deleted],
    );
    for (const [position, [kg, reps, state]] of sets.entries()) {
      await t.admin.query(
        `insert into workout_set
           (user_id, workout_exercise_id, position, set_type, metrics, completed_at, deleted_at)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          id,
          position,
          state === 'warmup' ? 'warmup' : 'normal',
          { weight_kg: kg, reps },
          state === 'open' ? null : new Date(),
          state === 'deleted' ? new Date() : null,
        ],
      );
    }
  };

  beforeAll(async () => {
    t = await createTestDatabase();
    await t.admin.query(
      `insert into muscle (id, key, name_de, name_latin, is_front, group_id)
       select n, 'm' || n, 'M' || n, 'M' || n, true, (select min(id) from muscle_group)
       from generate_series(1, 2) n`,
    );
    const global = (ref: string) =>
      insert("insert into exercise (source, source_ref) values ('wger', $1)", [ref]);
    bench = await global('bank');
    squat = await global('beuge');
    await t.admin.query(
      `insert into exercise_muscle (exercise_id, muscle_id, role)
       values ($1, 1, 'primary'), ($1, 2, 'secondary'), ($2, 2, 'primary')`,
      [bench, squat],
    );

    anna = await user('anna');
    ben = await user('ben');
    trainer = await user('trainer');

    const february = await workout(anna, '2026-02-10T10:00:00Z', 60);
    await exercise(anna, february, bench, [
      [20, 10, 'warmup'],
      [100, 5],
      [100, 3, 'open'],
    ]);
    const march = await workout(anna, '2026-03-03T10:00:00Z', 30);
    await exercise(anna, march, bench, [
      [80, 10],
      [500, 5, 'deleted'],
    ]);
    await exercise(anna, march, squat, [[120, 5]]);
    await exercise(anna, march, squat, [[200, 10]], true);
    const removed = await workout(anna, '2026-03-10T10:00:00Z', 30, true);
    await exercise(anna, removed, bench, [[300, 5]]);
    const unfinished = await workout(anna, '2026-03-11T10:00:00Z', null);
    await exercise(anna, unfinished, bench, [[400, 5]]);
    await workout(anna, '2026-03-17T10:00:00Z', 15);

    // Öffentlich, für Anna also lesbar, zählt aber nicht zu ihren Werten.
    const foreign = await workout(ben, '2026-03-04T10:00:00Z', 45);
    await exercise(ben, foreign, bench, [[999, 9]]);

    await t.admin.query("insert into user_role (user_id, role) values ($1, 'trainer')", [trainer]);
    const consent = await insert(
      "insert into consent (user_id, purpose, version) values ($1, 'trainer_sharing', '1')",
      [anna],
    );
    await t.admin.query(
      `insert into trainer_client_link (trainer_id, client_id, consent_id, status)
       values ($1, $2, $3, 'active')`,
      [trainer, anna, consent],
    );

    await t.admin.query('delete from milestone_definition');
    const rules = [
      { key: 'a-volumen', rule: { metric: 'total_volume_kg', threshold: 10_000 } },
      { key: 'b-anzahl', rule: { metric: 'workout_count', threshold: 10 } },
      { key: 'c-kg', rule: { metric: 'exercise_max_weight', exerciseId: bench, threshold: 1000 } },
      { key: 'd-wdh', rule: { metric: 'exercise_max_reps', exerciseId: bench, threshold: 1000 } },
    ];
    for (const { key, rule } of rules) {
      await t.admin.query(
        'insert into milestone_definition (key, name, rule) values ($1, $1, $2)',
        [key, rule],
      );
    }
  });

  afterAll(async () => {
    await t.drop();
  });

  const overview = (viewer: string, subject: string) =>
    asUser(t.api.db, viewer, (tx) => overviewStats(tx, 'all', subject));

  const expected = {
    range: 'all',
    workouts: 3,
    completedSets: 3,
    volumeKg: 1900,
    durationSeconds: 6300,
    streakWeeks: expect.any(Number) as number,
    weeks: [
      { weekStart: '2026-02-09', workouts: 1, volumeKg: 500 },
      { weekStart: '2026-03-02', workouts: 1, volumeKg: 1400 },
      // Workout ohne Übungen: zählt, ohne Volumen.
      { weekStart: '2026-03-16', workouts: 1, volumeKg: 0 },
    ],
    muscles: [
      { muscleId: 1, name: 'M1', sets: 2 },
      { muscleId: 2, name: 'M2', sets: 2 },
    ],
  };

  it('overview der eigenen Daten', async () => {
    expect(await overview(anna, anna)).toEqual(expected);
  });

  it('overview eines Kunden für den Trainer', async () => {
    expect(await overview(trainer, anna)).toEqual(expected);
  });

  it('overview eines anderen Kontos', async () => {
    expect(await overview(ben, ben)).toMatchObject({ workouts: 1, volumeKg: 8991 });
  });

  it('month mit Vormonat', async () => {
    const month = await asUser(t.api.db, anna, (tx) => monthStats(tx, anna, '2026-03'));
    expect(month.totals).toEqual({
      workouts: 2,
      durationSeconds: 2700,
      volumeKg: 1400,
      completedSets: 2,
    });
    expect(month.previous).toEqual({
      workouts: 1,
      durationSeconds: 3600,
      volumeKg: 500,
      completedSets: 1,
    });
    expect(month.muscles.map(({ muscleId, sets }) => [muscleId, sets])).toEqual([
      [2, 1.5],
      [1, 1],
    ]);
  });

  it('milestones', async () => {
    const list = await asUser(t.api.db, anna, (tx) => milestoneProgress(tx, anna));
    expect(Object.fromEntries(list.map((item) => [item.key, item.current]))).toEqual({
      'a-volumen': 1900,
      'b-anzahl': 3,
      'c-kg': 100,
      'd-wdh': 10,
    });
  });
});
