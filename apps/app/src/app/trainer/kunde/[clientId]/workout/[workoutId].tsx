/** Ein Workout des Kunden lesen und Feedback dazu schreiben. */
import type { Feedback, WorkoutDetail } from '@gt/contracts';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ApiError, errorText, type FieldError, network } from '../../../../../lib/api.ts';
import { metricsByType } from '../../../../../lib/master-data.ts';
import { FeedbackList } from '../../../../../trainer/FeedbackList.tsx';
import { Card } from '../../../../../ui/Card.tsx';
import {
  Body,
  Button,
  Field,
  Loading,
  Screen,
  Section,
  TextLink,
} from '../../../../../ui/components.tsx';
import { LoadError } from '../../../../../ui/feedback.tsx';
import { useReveal } from '../../../../../ui/reveal.ts';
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
  const reveal = useReveal();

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
    return <Screen wide>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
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
        reveal.request();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen wide reveal={reveal}>
      <TextLink href={`/trainer/kunde/${clientId}`}>← Zum Kunden</TextLink>
      <WorkoutReport workout={workout} byType={byType} label="Workout des Kunden" />

      <Section title="Feedback">
        {feedback.length === 0 ? (
          <Body muted>Noch kein Feedback zu diesem Workout.</Body>
        ) : (
          <FeedbackList feedback={feedback} />
        )}
        <Card>
          <Field
            label="Dein Feedback"
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={4000}
            placeholder="Was lief gut, was beim nächsten Mal ändern?"
            error={fields.find((field) => field.field === 'body')?.message}
          />
          <LoadError message={error} />
          <Button label="Feedback senden" stretch busy={busy} onPress={send} />
        </Card>
      </Section>
    </Screen>
  );
}
