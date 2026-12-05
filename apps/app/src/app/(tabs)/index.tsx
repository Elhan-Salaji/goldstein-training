/**
 * Startseite nach dem freigegebenen Entwurf „Start (final)“: was heute dran
 * ist, die Woche mit Serie, der neueste Rekord und die letzten Workouts.
 */
import type { OverviewStats, RoutineSummary, WorkoutDetail, WorkoutSummary } from '@gt/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../../lib/api.ts';
import {
  berlinDay,
  countLabel,
  formatDaysAgo,
  formatLongDay,
  formatWeekday,
  WEEKDAY_SHORT,
  weekOf,
} from '../../lib/format.ts';
import { formatRecordValue, formatSet, RECORD_LABELS } from '../../lib/records.ts';
import { useSession } from '../../lib/session.tsx';
import {
  headlineRecord,
  type LatestRecord,
  pickTodayRoutine,
  type TodayRoutine,
  trainedDays,
} from '../../start/today.ts';
import {
  Button,
  colors,
  corner,
  ErrorText,
  Label,
  Loading,
  Screen,
  SectionTitle,
  TextLink,
} from '../../ui/components.tsx';
import { Icon } from '../../ui/icons.tsx';
import { startWorkout } from '../../workout/start.ts';
import { WorkoutRow } from '../../workout/WorkoutRow.tsx';

interface StartData {
  today: TodayRoutine | null;
  active: WorkoutDetail | null;
  recent: WorkoutSummary[];
  week: { day: string; trained: boolean }[];
  weekWorkouts: number;
  streakWeeks: number;
  record: LatestRecord | null;
}

async function loadStart(todayDay: string): Promise<StartData> {
  const [routines, workouts, overview, active] = await Promise.all([
    api<RoutineSummary[]>('GET', '/routines'),
    api<WorkoutSummary[]>('GET', '/workouts?limit=50'),
    api<OverviewStats>('GET', '/stats/overview?range=1m'),
    api<{ workout: WorkoutDetail | null }>('GET', '/workouts/active'),
  ]);
  const withRecord = workouts.find((workout) => workout.recordCount > 0);
  const record =
    withRecord === undefined
      ? null
      : headlineRecord(await api<WorkoutDetail>('GET', `/workouts/${withRecord.id}`));
  const days = trainedDays(workouts);
  const week = weekOf(todayDay).map((day) => ({ day, trained: days.has(day) }));
  return {
    today: pickTodayRoutine(routines, workouts),
    active: active.workout,
    recent: workouts.slice(0, 3),
    week,
    weekWorkouts: workouts.filter((workout) =>
      week.some((entry) => entry.day === berlinDay(new Date(workout.startedAt))),
    ).length,
    streakWeeks: overview.streakWeeks,
    record,
  };
}

export default function StartScreen() {
  const { me } = useSession();
  const todayDay = berlinDay(new Date());
  const [data, setData] = useState<StartData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'routine' | 'empty' | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadStart(berlinDay(new Date()))
        .then((loaded) => {
          setData(loaded);
          setError('');
        })
        .catch((caught: unknown) => {
          setError(errorText(caught));
        });
    }, []),
  );

  const start = (routineId: string | null) => {
    setBusy(routineId === null ? 'empty' : 'routine');
    setError('');
    startWorkout(routineId)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const firstName = me?.name.split(' ')[0] ?? '';

  return (
    <Screen>
      <View style={styles.brandRow}>
        <Text style={styles.brand}>
          <Text style={{ color: colors.accent }}>GOLD</Text>STEIN
        </Text>
      </View>
      <View style={{ gap: 4 }}>
        <Label>{formatLongDay(todayDay)}</Label>
        <Text role="heading" aria-level={1} style={styles.hello}>
          Hallo {firstName}
        </Text>
      </View>
      <ErrorText>{error}</ErrorText>
      {data === null ? (
        error === '' && <Loading />
      ) : (
        <>
          <TodayBlock data={data} todayDay={todayDay} busy={busy} onStart={start} />
          <WeekBlock data={data} todayDay={todayDay} />
          {data.record !== null && <RecordBlock record={data.record} />}
          <RecentBlock recent={data.recent} />
        </>
      )}
    </Screen>
  );
}

function TodayBlock({
  data,
  todayDay,
  busy,
  onStart,
}: {
  data: StartData;
  todayDay: string;
  busy: 'routine' | 'empty' | null;
  onStart: (routineId: string | null) => void;
}) {
  if (data.active !== null) {
    const workout = data.active;
    return (
      <View style={styles.today}>
        <Text style={styles.todayLabel}>Workout läuft</Text>
        <Text style={styles.todayTitle}>{workout.name}</Text>
        <Text style={styles.meta}>
          {countLabel(workout.exercises.length, 'Übung', 'Übungen')} · begonnen{' '}
          {formatDaysAgo(berlinDay(new Date(workout.startedAt)), todayDay)}
        </Text>
        <Button
          label="Fortsetzen"
          stretch
          onPress={() => {
            router.push(`/workout/${workout.id}`);
          }}
        />
      </View>
    );
  }

  const today = data.today;
  return (
    <View style={styles.today}>
      <Text style={styles.todayLabel}>Heute dran</Text>
      {today === null ? (
        <>
          <Text style={styles.todayTitle}>Freies Training</Text>
          <Text style={styles.meta}>Du hast noch keine Routine. Starte einfach leer.</Text>
          <Button
            label="Leeres Workout starten"
            stretch
            busy={busy === 'empty'}
            onPress={() => {
              onStart(null);
            }}
          />
          <Pressable
            role="link"
            onPress={() => {
              router.push('/routinen/neu');
            }}
          >
            <Text style={styles.link}>Oder eine Routine anlegen</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.todayTitle}>{today.routine.name}</Text>
          <Text style={styles.meta}>
            {countLabel(today.routine.exerciseCount, 'Übung', 'Übungen')} ·{' '}
            {today.lastDay === null
              ? 'noch nie gemacht'
              : `zuletzt ${formatDaysAgo(today.lastDay, todayDay)}`}
          </Text>
          <View style={styles.todayActions}>
            <Button
              label="Routine starten"
              stretch
              busy={busy === 'routine'}
              onPress={() => {
                onStart(today.routine.id);
              }}
            />
            <Pressable
              role="button"
              aria-label="Andere Routine wählen"
              onPress={() => {
                router.push('/routinen');
              }}
              style={styles.iconButton}
            >
              <Icon name="swap" color={colors.text} size={20} />
            </Pressable>
          </View>
          <Pressable
            role="button"
            disabled={busy !== null}
            onPress={() => {
              onStart(null);
            }}
          >
            <Text style={styles.link}>Oder leeres Workout starten</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

function WeekBlock({ data, todayDay }: { data: StartData; todayDay: string }) {
  const streak =
    data.streakWeeks > 0 ? ` · Serie ${countLabel(data.streakWeeks, 'Woche', 'Wochen')}` : '';
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.spread}>
        <Label>Diese Woche</Label>
        <Text style={styles.accentSmall}>
          {countLabel(data.weekWorkouts, 'Einheit', 'Einheiten')}
          {streak}
        </Text>
      </View>
      <View
        style={styles.week}
        role="img"
        aria-label={`Trainiert an ${String(data.week.filter((day) => day.trained).length)} von 7 Tagen dieser Woche`}
      >
        {data.week.map((entry, index) => {
          const isToday = entry.day === todayDay;
          return (
            <View key={entry.day} style={styles.day}>
              <View
                style={[styles.bar, entry.trained && styles.barOn, isToday && styles.barToday]}
              />
              <Text style={[styles.dayName, isToday && styles.dayNameToday]}>
                {WEEKDAY_SHORT[index]}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function RecordBlock({ record }: { record: LatestRecord }) {
  const detail =
    record.set === null || record.type === 'best_workout_volume'
      ? formatRecordValue(record.type, record.value)
      : formatSet(record.set.weightKg, record.set.reps);
  return (
    <View style={styles.record}>
      <Icon name="trophy" color={colors.accent} size={30} strokeWidth={1.6} />
      <View style={{ flex: 1, gap: 2 }}>
        <Label accent>Neuer Rekord · {formatWeekday(record.day)}</Label>
        <Text style={styles.strong}>
          {record.exerciseName}: {detail}
        </Text>
        <Text style={styles.meta}>
          {RECORD_LABELS[record.type]} {formatRecordValue(record.type, record.value)}
        </Text>
      </View>
    </View>
  );
}

function RecentBlock({ recent }: { recent: WorkoutSummary[] }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.spread}>
        <SectionTitle>Zuletzt</SectionTitle>
        <TextLink href="/verlauf">Ganzer Verlauf</TextLink>
      </View>
      {recent.length === 0 ? (
        <Text style={styles.meta}>Hier stehen deine Workouts, sobald du eins abschließt.</Text>
      ) : (
        recent.map((workout) => <WorkoutRow key={workout.id} workout={workout} />)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  brandRow: {
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    paddingBottom: 12,
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  brand: { color: colors.text, fontSize: 18, fontWeight: '700', letterSpacing: 1.4 },
  hello: { color: colors.text, fontSize: 28, fontWeight: '700', textTransform: 'uppercase' },
  today: { backgroundColor: colors.surface, padding: 16, paddingVertical: 18, gap: 10 },
  todayLabel: { color: colors.accent, fontSize: 15, fontWeight: '300', letterSpacing: 1 },
  todayTitle: {
    color: colors.text,
    fontSize: 24,
    lineHeight: 27,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  todayActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  iconButton: {
    width: 52,
    height: 52,
    borderRadius: corner.button,
    borderWidth: 1,
    borderColor: '#747474',
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { color: colors.accent, fontSize: 14, paddingVertical: 4 },
  meta: { color: colors.muted, fontSize: 13 },
  strong: { color: colors.text, fontSize: 15, fontWeight: '700' },
  accentSmall: { color: colors.accent, fontSize: 13 },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  week: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  bar: { alignSelf: 'stretch', height: 28, backgroundColor: colors.surface },
  barOn: { backgroundColor: colors.accent },
  barToday: { borderWidth: 2, borderColor: colors.text },
  dayName: { color: colors.muted, fontSize: 12 },
  dayNameToday: { color: colors.text, fontWeight: '700' },
  record: {
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
  },
});
