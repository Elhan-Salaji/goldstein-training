/**
 * Zusammenfassung nach dem Abschließen: Dauer, Volumen, Sätze, neue Rekorde
 * und Meilensteine. Auch für ältere Workouts aus dem Verlauf, dann ohne
 * Meilensteine (die liefert nur die Antwort beim Abschließen).
 */
import { useReturnFocus } from '../../../ui/a11y.ts';
import { PLAIN_HEADER_TITLE } from '../../../ui/header-title.tsx';
import type {
  CommunityWorkout,
  Feedback,
  Filtered,
  Visibility,
  VisibilityResult,
  WorkoutDetail,
} from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText, network } from '../../../lib/api.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { CardList, ListRow } from '../../../ui/Card.tsx';
import { Button, Loading, Screen, Section } from '../../../ui/components.tsx';
import { ConfirmPanel, Notice } from '../../../ui/feedback.tsx';
import { color, size, space, stroke, type } from '../../../ui/theme.ts';
import type { MetricsByType } from '../../../workout/draft.ts';
import { ShareSheet } from '../../../share/ShareSheet.tsx';
import { FeedbackList } from '../../../trainer/FeedbackList.tsx';
import { VISIBILITY_OPTIONS } from '../../../community/format.ts';
import { ActionSheet } from '../../../ui/ActionSheet.tsx';
import { finishedResult } from '../../../workout/finished.ts';
import { type Milestone, WorkoutReport } from '../../../workout/WorkoutReport.tsx';

export default function SummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null);
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trigger = useReturnFocus(confirmDelete);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  // undefined: lädt noch, null: keine Zeile.
  const [visibility, setVisibility] = useState<Visibility | null | undefined>(undefined);
  const [choosing, setChoosing] = useState(false);
  const [filtered, setFiltered] = useState<Filtered>();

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
    // Feedback kommt nur von der API. Ohne Netz oder vor dem Sync fehlt es, die
    // Zusammenfassung bleibt trotzdem nutzbar.
    network<Feedback[]>('GET', `/workouts/${id}/feedback`)
      .then(setFeedback)
      .catch(() => {
        setFeedback([]);
      });
    // Sichtbarkeit kennt nur der Server. Vor dem Sync oder ohne Netz fehlt die Zeile.
    network<CommunityWorkout>('GET', `/community/workouts/${id}`)
      .then((found) => {
        setVisibility(found.visibility);
        setFiltered(found.filtered);
      })
      .catch(() => {
        setVisibility(null);
      });
  }, [id]);

  if (workout === null || byType === null) {
    return <Screen>{error === '' ? <Loading /> : <Notice kind="error">{error}</Notice>}</Screen>;
  }

  return (
    <Screen>
      <Stack.Screen
        options={{ title: 'Zusammenfassung', ...(workout === null ? {} : PLAIN_HEADER_TITLE) }}
      />
      <WorkoutReport
        workout={workout}
        byType={byType}
        label={finishedResult(id) === undefined ? 'Workout' : 'Workout geschafft'}
        milestones={milestones}
        filtered={visibility === 'private' ? undefined : filtered}
      />
      {feedback.length > 0 && (
        <Section title="Feedback vom Trainer">
          <FeedbackList feedback={feedback} />
        </Section>
      )}
      {/* Platz freihalten, sonst rutschen die Buttons beim Nachladen. */}
      {visibility === undefined && <View style={styles.visibilitySpace} />}
      {visibility !== null && visibility !== undefined && (
        <CardList>
          <ListRow
            title={`Sichtbar für: ${VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.label ?? ''}`}
            accessibilityLabel="Sichtbarkeit ändern"
            trailing={<Text style={styles.change}>Ändern</Text>}
            onPress={() => {
              setChoosing(true);
            }}
          />
        </CardList>
      )}
      <ActionSheet
        title={choosing ? 'Wer sieht dieses Workout?' : null}
        actions={VISIBILITY_OPTIONS.map((option) => ({
          label: option.label,
          selected: visibility === option.value,
          onPress: () => {
            const before = visibility;
            setVisibility(option.value);
            network<VisibilityResult>('PUT', `/workouts/${id}/visibility`, {
              visibility: option.value,
            })
              .then((result) => {
                setFiltered(result.filtered);
              })
              .catch((caught: unknown) => {
                setVisibility(before);
                setError(errorText(caught));
              });
          },
        }))}
        onClose={() => {
          setChoosing(false);
        }}
      />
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
      <View style={styles.delete}>
        {confirmDelete ? (
          <ConfirmPanel
            text="Das Workout wird gelöscht, Rekorde und Statistiken werden neu berechnet."
            confirmLabel="Löschen"
            cancelLabel="Behalten"
            onConfirm={() => {
              api('DELETE', `/workouts/${id}`)
                .then(() => {
                  router.replace('/verlauf');
                })
                .catch((caught: unknown) => {
                  setError(errorText(caught));
                });
            }}
            onCancel={() => {
              setConfirmDelete(false);
            }}
          />
        ) : (
          <Button
            ref={trigger}
            label="Workout löschen"
            variant="danger"
            stretch
            compact
            onPress={() => {
              setConfirmDelete(true);
            }}
          />
        )}
      </View>
      {error !== '' && <Notice kind="error">{error}</Notice>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  change: { ...type.bodySmallStrong, color: color.accent, textDecorationLine: 'underline' },
  meta: { ...type.caption, color: color.textMuted },
  delete: { marginTop: space[4] },
  // So hoch wie die Karte mit einer Zeile.
  visibilitySpace: { height: size.row + stroke.thin * 2 },
});
