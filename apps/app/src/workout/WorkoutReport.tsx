/**
 * Ein abgeschlossenes Workout zum Lesen: Kopf, Kennzahlen, Meilensteine,
 * neue Rekorde und Übungen mit Sätzen. Zeigt die Zusammenfassung nach dem
 * Training und die Kundensicht im Trainer-Bereich.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { berlinDay, countLabel, formatKg, formatLongDay } from '../lib/format.ts';
import { formatHours } from '../stats/overview.ts';
import { formatRecordValue, RECORD_LABELS } from '../lib/records.ts';
import { Card, CardList, ListRow, StatTile, StatTiles, keepUnits } from '../ui/Card.tsx';
import { Label, Section } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { color, space, type } from '../ui/theme.ts';
import { longTextProps, longTextStyle } from '../ui/long-text.ts';
import { formatPrevious, fromDetail, liveVolume, type MetricsByType } from './draft.ts';

export interface Milestone {
  id: string;
  name: string;
  description: string;
}

/** „5 h 41 min“, ohne Ende ein Strich. */
const duration = (workout: WorkoutDetail): string =>
  workout.endedAt === null
    ? '–'
    : formatHours((Date.parse(workout.endedAt) - Date.parse(workout.startedAt)) / 1000);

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
      <View style={styles.head}>
        <Label>{label}</Label>
        <Text
          role="heading"
          aria-level={1}
          {...longTextProps}
          style={[styles.title, longTextStyle]}
        >
          {workout.name}
        </Text>
        <Text style={styles.meta}>{formatLongDay(berlinDay(new Date(workout.startedAt)))}</Text>
      </View>

      <StatTiles>
        <StatTile label="Dauer" value={duration(workout)} />
        <StatTile label="Volumen" value={formatKg(volume)} />
        <StatTile label="Sätze" value={String(completed)} />
        <StatTile label="Rekorde" value={String(workout.records.length)} />
      </StatTiles>

      {milestones.length > 0 && (
        <Section title="Meilenstein erreicht">
          <CardList>
            {milestones.map((milestone) => (
              <ListRow
                key={milestone.id}
                title={milestone.name}
                leading={<Icon name="star" color={color.accent} size={24} filled />}
              >
                {milestone.description !== '' && (
                  <Text style={styles.meta}>{milestone.description}</Text>
                )}
              </ListRow>
            ))}
          </CardList>
        </Section>
      )}

      {workout.records.length > 0 && (
        <Section title="Neue Rekorde">
          <Card>
            {/* Je Übung der Name einmal, darunter ihre Rekorde. */}
            {[...new Set(workout.records.map((record) => record.exerciseId))].map((exerciseId) => (
              <View key={exerciseId} style={styles.record}>
                <Icon name="trophy" color={color.accent} size={24} strokeWidth={1.6} />
                <View style={styles.recordText}>
                  <Text style={styles.strong}>{names.get(exerciseId) ?? ''}</Text>
                  {workout.records
                    .filter((record) => record.exerciseId === exerciseId)
                    .map((record) => (
                      <Text key={record.type} style={styles.body}>
                        {RECORD_LABELS[record.type]} ·{' '}
                        {keepUnits(formatRecordValue(record.type, record.value))}
                      </Text>
                    ))}
                </View>
              </View>
            ))}
          </Card>
        </Section>
      )}

      <Section title="Übungen">
        <CardList>
          {workout.exercises.map((exercise) => {
            const metrics = byType[exercise.exerciseType] ?? [];
            const done = exercise.sets.filter((set) => set.completed);
            return (
              <ListRow key={exercise.id} title={exercise.name}>
                {/* Alle Sätze zeigen, deshalb nicht als zweizeilige Meta. */}
                <Text style={styles.meta}>
                  {done.length === 0
                    ? 'Kein Satz abgehakt'
                    : `${countLabel(done.length, 'Satz', 'Sätze')}: ${done
                        .map((set) => formatPrevious(metrics, set.metrics))
                        .join(' · ')}`}
                </Text>
              </ListRow>
            );
          })}
        </CardList>
      </Section>
      {workout.notes !== '' && (
        <Section title="Notiz">
          <Card>
            <Text style={styles.body}>{workout.notes}</Text>
          </Card>
        </Section>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  head: { gap: space[1] },
  title: { ...type.h1, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  body: { ...type.bodySmall, color: color.textSecondary },
  strong: { ...type.bodyStrong, color: color.textPrimary },
  record: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  recordText: { flex: 1, gap: space[1] },
});
