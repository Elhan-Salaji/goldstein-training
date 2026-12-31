/**
 * Startseite nach dem freigegebenen Entwurf „Start (final)“: was heute dran
 * ist, die Woche mit Serie, der neueste Rekord und die letzten Workouts.
 */
import type {
  OverviewStats,
  RoutineSummary,
  TrainerLink,
  WorkoutDetail,
  WorkoutSummary,
} from '@gt/contracts';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import LOGO from '../../../assets/splash-icon.png';
import { Avatar } from '../../community/Avatar.tsx';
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
  incomplete,
  type LatestRecord,
  pickTodayRoutine,
  type TodayRoutine,
  trainedDays,
} from '../../start/today.ts';
import { Card, CardList, Divider, ListRow } from '../../ui/Card.tsx';
import { Button, ErrorText, Label, MoreLink, Screen, Section } from '../../ui/components.tsx';
import { IconButton } from '../../ui/controls.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { Icon } from '../../ui/icons.tsx';
import { color, radius, size, space, stroke, type } from '../../ui/theme.ts';
import { currentTrainer } from '../../trainer/links.ts';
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
  /** Antworten, die sich widersprechen. */
  partial: boolean;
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
    partial: incomplete(overview.streakWeeks, workouts.length),
  };
}

/** Widerspricht sich der Stand, einmal neu laden. */
async function loadConsistent(todayDay: string): Promise<StartData> {
  const data = await loadStart(todayDay);
  return data.partial ? loadStart(todayDay) : data;
}

/** Nur eine bestätigte Verbindung; ohne Netz fehlt die Karte einfach. */
const loadTrainer = (): Promise<string | null> =>
  api<TrainerLink[]>('GET', '/trainer-links')
    .then((links) => {
      const link = currentTrainer(links);
      return link?.status === 'active' ? link.partner.name : null;
    })
    .catch(() => null);

export default function StartScreen() {
  const { me } = useSession();
  const todayDay = berlinDay(new Date());
  const [data, setData] = useState<StartData | null>(null);
  const [trainer, setTrainer] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState<'routine' | 'empty' | null>(null);

  const load = useCallback(() => {
    setError('');
    setLoadError('');
    void loadTrainer().then(setTrainer);
    loadConsistent(berlinDay(new Date()))
      .then(setData)
      .catch((caught: unknown) => {
        setLoadError(errorText(caught));
      });
  }, []);
  useFocusEffect(load);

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
      <View style={styles.brand}>
        <Image source={LOGO} style={styles.logo} resizeMode="contain" alt="Goldstein Training" />
        <Divider />
      </View>
      <View style={{ gap: space[1] }}>
        <Label>{formatLongDay(todayDay)}</Label>
        <Text role="heading" aria-level={1} style={styles.hello}>
          Hallo {firstName}
        </Text>
      </View>
      <LoadError message={loadError} onRetry={load} />
      <ErrorText>{error}</ErrorText>
      {data === null ? (
        loadError === '' && <Placeholders />
      ) : data.partial ? (
        <LoadError message="Deine Daten sind noch nicht vollständig geladen." onRetry={load} />
      ) : (
        <>
          <TodayBlock data={data} todayDay={todayDay} busy={busy} onStart={start} />
          <WeekBlock data={data} todayDay={todayDay} />
          {trainer !== null && <TrainerBlock name={trainer} />}
          {data.record !== null && <RecordBlock record={data.record} />}
          <RecentBlock recent={data.recent} />
        </>
      )}
    </Screen>
  );
}

/** Ruhige Flächen in der Höhe der Blöcke, die gleich kommen. */
function Placeholders() {
  return (
    <View role="progressbar" aria-label="Lädt" accessible style={styles.placeholders}>
      {[176, 108, 112].map((height) => (
        <View key={height} style={[styles.placeholder, { height }]} />
      ))}
    </View>
  );
}

function TrainerBlock({ name }: { name: string }) {
  return (
    <CardList>
      <ListRow
        role="link"
        title={name}
        meta="Dein Trainer"
        leading={<Avatar name={name} />}
        onPress={() => {
          router.push('/mein-trainer');
        }}
      />
    </CardList>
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
      <Card variant="active">
        <Label>Workout läuft</Label>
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
      </Card>
    );
  }

  const today = data.today;
  return (
    <Card>
      <Label>Heute dran</Label>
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
          <Button
            label="Oder eine Routine anlegen"
            variant="quiet"
            role="link"
            stretch
            onPress={() => {
              router.push('/routinen/neu');
            }}
          />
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
            <IconButton
              icon="swap"
              label="Andere Routine wählen"
              bordered
              onPress={() => {
                router.push('/routinen');
              }}
            />
          </View>
          <Button
            label="Oder leeres Workout starten"
            variant="quiet"
            stretch
            disabled={busy !== null}
            onPress={() => {
              onStart(null);
            }}
          />
        </>
      )}
    </Card>
  );
}

function WeekBlock({ data, todayDay }: { data: StartData; todayDay: string }) {
  const streak =
    data.streakWeeks > 0 ? ` · Serie ${countLabel(data.streakWeeks, 'Woche', 'Wochen')}` : '';
  const trained = data.week
    .filter((entry) => entry.trained)
    .map((entry) => formatWeekday(entry.day));
  const days = trained.length === 0 ? '' : `: ${trained.join(', ')}`;
  return (
    <Card>
      <View style={styles.spread}>
        <Label>Diese Woche</Label>
        <Text style={styles.stats}>
          {countLabel(data.weekWorkouts, 'Einheit', 'Einheiten')}
          {streak}
        </Text>
      </View>
      <View
        style={styles.week}
        accessible
        role="img"
        aria-label={`Trainiert an ${String(trained.length)} von 7 Tagen dieser Woche${days}`}
      >
        {data.week.map((entry, index) => {
          const isToday = entry.day === todayDay;
          return (
            <View key={entry.day} style={styles.day}>
              <View style={styles.barSlot}>
                <View style={entry.trained ? styles.barOn : styles.barOff} />
              </View>
              <Text style={[styles.dayName, isToday && styles.dayNameToday]}>
                {WEEKDAY_SHORT[index]}
              </Text>
              <View style={[styles.dot, isToday && styles.dotToday]} />
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function RecordBlock({ record }: { record: LatestRecord }) {
  const detail =
    record.set === null || record.type === 'best_workout_volume'
      ? formatRecordValue(record.type, record.value)
      : formatSet(record.set.weightKg, record.set.reps);
  return (
    <View style={styles.record}>
      <Icon name="trophy" color={color.accent} size={32} strokeWidth={1.6} />
      <View style={styles.recordText}>
        <Label>Neuer Rekord · {formatWeekday(record.day)}</Label>
        <Text style={styles.strong}>
          {record.exerciseName}: {detail}
        </Text>
        <Text style={styles.recordMeta}>
          {RECORD_LABELS[record.type]} {formatRecordValue(record.type, record.value)}
        </Text>
      </View>
    </View>
  );
}

function RecentBlock({ recent }: { recent: WorkoutSummary[] }) {
  return (
    <Section title="Zuletzt" action={<MoreLink href="/verlauf">Ganzer Verlauf</MoreLink>}>
      {recent.length === 0 ? (
        <EmptyState icon="mark">Hier stehen deine Workouts, sobald du eins abschließt.</EmptyState>
      ) : (
        <CardList>
          {recent.map((workout) => (
            <WorkoutRow key={workout.id} workout={workout} />
          ))}
        </CardList>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  placeholders: { gap: space[4] },
  placeholder: { backgroundColor: color.surface2, borderRadius: radius.lg },
  brand: { gap: space[3], alignItems: 'stretch' },
  // Seitenverhältnis des Logos 800 × 177.
  logo: { width: 145, height: 32 },
  hello: { ...type.h1, color: color.textPrimary },
  todayTitle: { ...type.h2, color: color.textPrimary },
  todayActions: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  meta: { ...type.bodySmall, color: color.textMuted },
  strong: { ...type.bodyStrong, color: color.textPrimary },
  stats: { ...type.caption, color: color.textMuted },
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space[2],
  },
  week: { flexDirection: 'row', gap: space[2] },
  day: { flex: 1, alignItems: 'center', gap: space[1] },
  barSlot: { alignSelf: 'stretch', height: space[2], justifyContent: 'flex-end' },
  barOn: { height: space[2], backgroundColor: color.accent },
  barOff: { height: stroke.strong, backgroundColor: color.borderControl },
  dayName: { ...type.caption, color: color.textMuted },
  dayNameToday: { ...type.captionStrong, color: color.textPrimary },
  dot: { width: space[1], height: space[1], borderRadius: radius.pill },
  dotToday: { backgroundColor: color.textPrimary },
  record: {
    minHeight: size.row,
    backgroundColor: color.accentSurface,
    borderRadius: radius.sm,
    padding: space[4],
    flexDirection: 'row',
    gap: space[3],
    alignItems: 'center',
  },
  recordText: { flex: 1, gap: space[1] },
  recordMeta: { ...type.bodySmall, color: color.textMuted },
});
