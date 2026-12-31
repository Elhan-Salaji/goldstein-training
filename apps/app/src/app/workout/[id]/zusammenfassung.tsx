/**
 * Zusammenfassung nach dem Abschließen: Dauer, Volumen, Sätze, neue Rekorde
 * und Meilensteine. Auch für ältere Workouts aus dem Verlauf, dann ohne
 * Meilensteine (die liefert nur die Antwort beim Abschließen).
 */
import { useReturnFocus } from '../../../ui/a11y.ts';
import { PLAIN_HEADER_TITLE } from '../../../ui/header-title.tsx';
import type { CommunityWorkout, Feedback, Visibility, WorkoutDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, errorText, network } from '../../../lib/api.ts';
import { metricsByType } from '../../../lib/master-data.ts';
import { CardList, ListRow } from '../../../ui/Card.tsx';
import { Button, Loading, Screen, Section } from '../../../ui/components.tsx';
import { ConfirmPanel, Notice } from '../../../ui/feedback.tsx';
import { color, layout, size, space, stroke, type } from '../../../ui/theme.ts';
import type { MetricsByType } from '../../../workout/draft.ts';
import { ShareSheet } from '../../../share/ShareSheet.tsx';
import { FeedbackList } from '../../../trainer/FeedbackList.tsx';
import { VISIBILITY_OPTIONS } from '../../../community/format.ts';
import { ActionSheet } from '../../../ui/ActionSheet.tsx';
import { watchVisibility } from '../../../community/visibility-watch.ts';
import { onSync } from '../../../offline/runtime';
import { finishedResult } from '../../../workout/finished.ts';
import { type Milestone, WorkoutReport } from '../../../workout/WorkoutReport.tsx';

export default function SummaryScreen() {
  // `neu`: direkt aus dem Workout nach dem Beenden, nicht aus Verlauf, Start oder Community.
  const { id, neu } = useLocalSearchParams<{ id: string; neu?: string }>();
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
  const insets = useSafeAreaInsets();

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
  }, [id]);

  useEffect(
    // Sichtbarkeit kennt nur der Server.
    () =>
      watchVisibility(
        () =>
          network<CommunityWorkout>('GET', `/community/workouts/${id}`).then(
            (found) => found.visibility,
          ),
        onSync,
        setVisibility,
      ),
    [id],
  );

  if (workout === null || byType === null) {
    return <Screen>{error === '' ? <Loading /> : <Notice kind="error">{error}</Notice>}</Screen>;
  }

  // Eben beendet: unten ein fester Abschluss und kein Weg zurück ins Workout.
  const fresh = neu === '1';
  const home = () => {
    router.replace('/');
  };

  const page = (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Zusammenfassung',
          ...PLAIN_HEADER_TITLE,
          ...(fresh ? { headerBackVisible: false, gestureEnabled: false } : {}),
        }}
      />
      <WorkoutReport
        workout={workout}
        byType={byType}
        label={finishedResult(id) === undefined ? 'Workout' : 'Workout geschafft'}
        milestones={milestones}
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
      {/* Ohne Antwort keine Angabe, wer es sieht: nur, wann man es ändern kann. */}
      {visibility === null && Platform.OS !== 'web' && (
        <Text style={styles.meta}>Wer das Workout sieht, lässt sich nach dem Abgleich ändern.</Text>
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
      <Button
        label="Teilen"
        variant="secondary"
        stretch
        onPress={() => {
          setSharing(true);
        }}
      />
      {!fresh && <Button label="Zur Startseite" stretch onPress={home} />}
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

  if (!fresh) return page;
  return (
    <View style={styles.fill}>
      {page}
      <View style={[styles.footer, { paddingBottom: space[4] + insets.bottom }]}>
        <View style={styles.footerColumn}>
          <Button label="Fertig" stretch onPress={home} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.background },
  footer: { paddingTop: space[4], paddingHorizontal: space[4], alignItems: 'center' },
  footerColumn: { width: '100%', maxWidth: layout.appColumnForm },
  change: { ...type.bodySmallStrong, color: color.accent, textDecorationLine: 'underline' },
  meta: { ...type.caption, color: color.textMuted },
  delete: { marginTop: space[4] },
  // So hoch wie die Karte mit einer Zeile.
  visibilitySpace: { height: size.row + stroke.thin * 2 },
});
