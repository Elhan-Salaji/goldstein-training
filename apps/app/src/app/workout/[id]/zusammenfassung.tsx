/**
 * Zusammenfassung nach dem Abschließen: Dauer, Volumen, Sätze, neue Rekorde
 * und Meilensteine. Auch für ältere Workouts aus dem Verlauf, dann ohne
 * Meilensteine (die liefert nur die Antwort beim Abschließen).
 */
import type { WorkoutDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../../../lib/api.ts';
import {
  berlinDay,
  countLabel,
  formatKg,
  formatLongDay,
  formatMinutes,
} from '../../../lib/format.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { formatRecordValue, RECORD_LABELS } from '../../../lib/records.ts';
import {
  Button,
  colors,
  ErrorText,
  Label,
  Loading,
  Screen,
  SectionTitle,
} from '../../../ui/components.tsx';
import { Icon } from '../../../ui/icons.tsx';
import {
  formatPrevious,
  fromDetail,
  liveVolume,
  type MetricsByType,
} from '../../../workout/draft.ts';
import { ShareSheet } from '../../../share/ShareSheet.tsx';
import { finishedResult } from '../../../workout/finished.ts';

type Milestone = { id: string; name: string; description: string };

export default function SummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null);
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const cached = finishedResult(id);
    Promise.all([
      cached === undefined ? api<WorkoutDetail>('GET', `/workouts/${id}`) : cached.workout,
      metricsByType(),
    ])
      .then(([detail, types]) => {
        setWorkout(detail);
        setByType(types);
        setMilestones(cached?.newMilestones ?? []);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  if (workout === null || byType === null) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }

  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  const completed = sets.filter((set) => set.completed && set.setType !== 'warmup').length;
  const volume = liveVolume(fromDetail(workout, byType), byType);
  const names = new Map(workout.exercises.map((exercise) => [exercise.exerciseId, exercise.name]));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Zusammenfassung' }} />
      <View style={{ gap: 4 }}>
        <Label accent>{finishedResult(id) === undefined ? 'Workout' : 'Workout geschafft'}</Label>
        <Text role="heading" aria-level={1} style={styles.title}>
          {workout.name}
        </Text>
        <Text style={styles.meta}>{formatLongDay(berlinDay(new Date(workout.startedAt)))}</Text>
      </View>

      <View style={styles.tiles}>
        <Tile label="Dauer" value={formatMinutes(workout.startedAt, workout.endedAt) || '–'} />
        <Tile label="Volumen" value={formatKg(volume)} />
        <Tile label="Sätze" value={String(completed)} />
        <Tile
          label="Rekorde"
          value={String(workout.records.length)}
          accent={workout.records.length > 0}
        />
      </View>

      {milestones.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Meilenstein erreicht</SectionTitle>
          {milestones.map((milestone) => (
            <View key={milestone.id} style={styles.highlight}>
              <Icon name="star" color={colors.accent} size={26} filled />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.strong}>{milestone.name}</Text>
                {milestone.description !== '' && (
                  <Text style={styles.meta}>{milestone.description}</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      {workout.records.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Neue Rekorde</SectionTitle>
          {workout.records.map((record) => (
            <View key={`${record.exerciseId}-${record.type}`} style={styles.highlight}>
              <Icon name="trophy" color={colors.accent} size={26} strokeWidth={1.6} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.strong}>{names.get(record.exerciseId) ?? ''}</Text>
                <Text style={styles.meta}>
                  {RECORD_LABELS[record.type]}: {formatRecordValue(record.type, record.value)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={{ gap: 6 }}>
        <SectionTitle>Übungen</SectionTitle>
        {workout.exercises.map((exercise) => {
          const metrics = byType[exercise.exerciseType] ?? [];
          const done = exercise.sets.filter((set) => set.completed);
          return (
            <View key={exercise.id} style={styles.exerciseRow}>
              <Text style={styles.strong}>{exercise.name}</Text>
              <Text style={styles.meta}>
                {done.length === 0
                  ? 'Kein Satz abgehakt'
                  : `${countLabel(done.length, 'Satz', 'Sätze')}: ${done
                      .map((set) => formatPrevious(metrics, set.metrics))
                      .join(' · ')}`}
              </Text>
            </View>
          );
        })}
      </View>

      <Button
        label="Teilen"
        variant="secondary"
        stretch
        onPress={() => {
          setSharing(true);
        }}
      />
      <Button
        label="Zur Startseite"
        stretch
        onPress={() => {
          router.replace('/');
        }}
      />
      <ShareSheet
        workout={workout}
        byType={byType}
        visible={sharing}
        onClose={() => {
          setSharing(false);
        }}
      />
      {confirmDelete ? (
        <View style={styles.confirm}>
          <Text style={styles.meta}>
            Das Workout wird gelöscht, Rekorde und Statistiken werden neu berechnet.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label="Löschen"
              variant="danger"
              onPress={() => {
                api('DELETE', `/workouts/${id}`)
                  .then(() => {
                    router.replace('/verlauf');
                  })
                  .catch((caught: unknown) => {
                    setError(errorText(caught));
                  });
              }}
            />
            <Button
              label="Behalten"
              variant="secondary"
              onPress={() => {
                setConfirmDelete(false);
              }}
            />
          </View>
        </View>
      ) : (
        <Pressable
          role="button"
          onPress={() => {
            setConfirmDelete(true);
          }}
        >
          <Text style={styles.delete}>Workout löschen</Text>
        </Pressable>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

function Tile({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.tile}>
      <Label>{label}</Label>
      <Text style={[styles.tileValue, accent && { color: colors.accent }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 26, fontWeight: '700', textTransform: 'uppercase' },
  meta: { color: colors.muted, fontSize: 13 },
  strong: { color: colors.text, fontSize: 15, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    backgroundColor: colors.surface,
    padding: 12,
    gap: 4,
    flexGrow: 1,
    flexBasis: '45%',
  },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: '700' },
  highlight: {
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
  delete: { color: colors.danger, fontSize: 14, textAlign: 'center', paddingVertical: 8 },
  exerciseRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 2,
  },
});
