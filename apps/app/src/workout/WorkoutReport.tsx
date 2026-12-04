/**
 * Ein abgeschlossenes Workout zum Lesen: Kopf, Kennzahlen, Meilensteine,
 * neue Rekorde und Übungen mit Sätzen. Zeigt die Zusammenfassung nach dem
 * Training und die Kundensicht im Trainer-Bereich.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { berlinDay, countLabel, formatKg, formatLongDay, formatMinutes } from '../lib/format.ts';
import { formatRecordValue, RECORD_LABELS } from '../lib/records.ts';
import { colors, Label, SectionTitle } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { formatPrevious, fromDetail, liveVolume, type MetricsByType } from './draft.ts';

export interface Milestone {
  id: string;
  name: string;
  description: string;
}

export function WorkoutReport({
  workout,
  byType,
  label,
  milestones = [],
}: {
  workout: WorkoutDetail;
  byType: MetricsByType;
  /** Kleine Zeile über dem Namen, z. B. „Workout geschafft“. */
  label: string;
  milestones?: Milestone[];
}) {
  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  const completed = sets.filter((set) => set.completed && set.setType !== 'warmup').length;
  const volume = liveVolume(fromDetail(workout, byType), byType);
  const names = new Map(workout.exercises.map((exercise) => [exercise.exerciseId, exercise.name]));

  return (
    <>
      <View style={{ gap: 4 }}>
        <Label accent>{label}</Label>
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
      {workout.notes !== '' && (
        <View style={{ gap: 6 }}>
          <SectionTitle>Notiz</SectionTitle>
          <Text style={styles.body}>{workout.notes}</Text>
        </View>
      )}
    </>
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
  body: { color: colors.text, fontSize: 14 },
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
  exerciseRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 2,
  },
});
