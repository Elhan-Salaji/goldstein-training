/**
 * Zusammenfassung nach dem Abschließen: Dauer, Volumen, Sätze, neue Rekorde
 * und Meilensteine. Auch für ältere Workouts aus dem Verlauf, dann ohne
 * Meilensteine (die liefert nur die Antwort beim Abschließen).
 */
import type { CommunityWorkout, Feedback, Visibility, WorkoutDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText, network } from '../../../lib/api.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import {
  Button,
  colors,
  ErrorText,
  Loading,
  Screen,
  SectionTitle,
} from '../../../ui/components.tsx';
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
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [visibility, setVisibility] = useState<Visibility | null>(null);
  const [choosing, setChoosing] = useState(false);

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
      })
      .catch(() => {
        setVisibility(null);
      });
  }, [id]);

  if (workout === null || byType === null) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Zusammenfassung' }} />
      <WorkoutReport
        workout={workout}
        byType={byType}
        label={finishedResult(id) === undefined ? 'Workout' : 'Workout geschafft'}
        milestones={milestones}
      />
      {visibility !== null && (
        <Pressable
          role="button"
          aria-label="Sichtbarkeit ändern"
          onPress={() => {
            setChoosing(true);
          }}
          style={styles.visibility}
        >
          <Text style={styles.meta}>
            Sichtbar für:{' '}
            <Text style={{ color: colors.text }}>
              {VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.label}
            </Text>
          </Text>
          <Text style={{ color: colors.accent, fontSize: 13 }}>Ändern</Text>
        </Pressable>
      )}
      <ActionSheet
        title={choosing ? 'Wer sieht dieses Workout?' : null}
        actions={VISIBILITY_OPTIONS.map((option) => ({
          label: option.label,
          selected: visibility === option.value,
          onPress: () => {
            const before = visibility;
            setVisibility(option.value);
            network('PUT', `/workouts/${id}/visibility`, { visibility: option.value }).catch(
              (caught: unknown) => {
                setVisibility(before);
                setError(errorText(caught));
              },
            );
          },
        }))}
        onClose={() => {
          setChoosing(false);
        }}
      />
      {feedback.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Feedback vom Trainer</SectionTitle>
          <FeedbackList feedback={feedback} />
        </View>
      )}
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

const styles = StyleSheet.create({
  meta: { color: colors.muted, fontSize: 13 },
  visibility: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.surface,
  },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
  delete: { color: colors.danger, fontSize: 14, textAlign: 'center', paddingVertical: 8 },
});
