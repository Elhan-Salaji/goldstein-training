/** Ein Workout des Kunden lesen und Feedback dazu schreiben. */
import type { Feedback, WorkoutDetail } from '@gt/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError, errorText, type FieldError, network } from '../../../../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../../../../lib/format.ts';
import { metricsByType } from '../../../../../lib/master-data.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Field,
  Loading,
  Screen,
  SectionTitle,
  TextLink,
} from '../../../../../ui/components.tsx';
import type { MetricsByType } from '../../../../../workout/draft.ts';
import { WorkoutReport } from '../../../../../workout/WorkoutReport.tsx';

export default function ClientWorkoutScreen() {
  const { clientId, workoutId } = useLocalSearchParams<{ clientId: string; workoutId: string }>();
  const [workout, setWorkout] = useState<WorkoutDetail | null>(null);
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [draft, setDraft] = useState('');
  const [fields, setFields] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      network<WorkoutDetail>('GET', `/trainer/clients/${clientId}/workouts/${workoutId}`),
      metricsByType(),
      network<Feedback[]>('GET', `/workouts/${workoutId}/feedback`),
    ])
      .then(([detail, types, list]) => {
        setWorkout(detail);
        setByType(types);
        setFeedback(list);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [clientId, workoutId]);

  if (workout === null || byType === null) {
    return <Screen wide>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }

  const send = () => {
    setBusy(true);
    setError('');
    setFields([]);
    network<Feedback[]>('POST', `/trainer/clients/${clientId}/workouts/${workoutId}/feedback`, {
      body: draft,
    })
      .then((list) => {
        setFeedback(list);
        setDraft('');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen wide>
      <TextLink href={`/trainer/kunde/${clientId}`}>← Zum Kunden</TextLink>
      <WorkoutReport workout={workout} byType={byType} label="Workout des Kunden" />

      <View style={{ gap: 8 }}>
        <SectionTitle>Feedback</SectionTitle>
        {feedback.length === 0 ? (
          <Body muted>Noch kein Feedback zu diesem Workout.</Body>
        ) : (
          feedback.map((entry) => (
            <View key={entry.id} style={styles.entry}>
              <Text style={styles.meta}>
                {entry.trainerName} · {formatShortDay(berlinDay(new Date(entry.createdAt)))}
              </Text>
              <Text style={styles.body}>{entry.body}</Text>
            </View>
          ))
        )}
        <Field
          label="Dein Feedback"
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={4000}
          placeholder="Was lief gut, was beim nächsten Mal ändern?"
          error={fields.find((field) => field.field === 'body')?.message}
        />
        <ErrorText>{error}</ErrorText>
        <Button label="Feedback senden" busy={busy} onPress={send} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  entry: { gap: 4, padding: 12, backgroundColor: colors.surface },
  meta: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
});
