/** Verlauf: Monatskalender, die Summen des Monats und darunter seine Einheiten. */
import type { WorkoutSummary } from '@gt/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { MonthCalendar } from '../../history/MonthCalendar.tsx';
import {
  monthOf,
  type MonthWorkouts,
  PAGE,
  workoutsOfMonth,
} from '../../history/month-workouts.ts';
import { api, errorText } from '../../lib/api.ts';
import { berlinDay } from '../../lib/format.ts';
import { MonthLine } from '../../stats/MonthLine.tsx';
import { Card, CardList } from '../../ui/Card.tsx';
import { Button, Heading, Loading, Screen, Section } from '../../ui/components.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { WorkoutRow } from '../../workout/WorkoutRow.tsx';

const page = (before: string) =>
  api<WorkoutSummary[]>(
    'GET',
    `/workouts?${new URLSearchParams({ limit: String(PAGE), before }).toString()}`,
  );

export default function HistoryTab() {
  const [loaded, setLoaded] = useState<(MonthWorkouts & { month: string }) | null>(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [month, setMonth] = useState(() => berlinDay(new Date()).slice(0, 7));
  const [attempt, setAttempt] = useState(0);
  // Monat des jüngsten Workouts, als Sprungziel aus einem leeren Monat.
  const [latest, setLatest] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      // Späte Antworten für einen anderen Monat verwerfen (#165).
      let current = true;
      setError('');
      setRefreshKey((key) => key + 1);
      api<WorkoutSummary[]>('GET', '/workouts?limit=1')
        .then(([newest]) => {
          if (current) setLatest(newest === undefined ? null : monthOf(newest));
        })
        .catch(() => {
          if (current) setLatest(null);
        });
      workoutsOfMonth(month, page)
        .then((result) => {
          if (current) setLoaded({ ...result, month });
        })
        .catch((caught: unknown) => {
          if (current) setError(errorText(caught));
        });
      return () => {
        current = false;
      };
    }, [month, attempt]),
  );

  const shown = loaded?.month === month ? loaded : null;

  return (
    <Screen>
      <Heading>Verlauf</Heading>
      <Card>
        <MonthCalendar refreshKey={refreshKey} month={month} onMonthChange={setMonth} />
      </Card>
      <MonthLine month={month} refreshKey={refreshKey} />
      <Section title="Workouts">
        <LoadError
          message={error}
          onRetry={() => {
            setAttempt((count) => count + 1);
          }}
        />
        {shown === null ? (
          error === '' && <Loading />
        ) : shown.list.length === 0 ? (
          <>
            <EmptyState icon="mark">
              {shown.none && month === berlinDay(new Date()).slice(0, 7)
                ? 'Noch keine abgeschlossenen Workouts. Starte auf der Startseite dein erstes, danach stehen hier alle Einheiten mit Kalender.'
                : 'In diesem Monat gibt es noch keine abgeschlossenen Workouts.'}
            </EmptyState>
            {latest !== null && latest !== month && (
              <Button
                label="Zum letzten Workout"
                variant="quiet"
                onPress={() => {
                  setMonth(latest);
                }}
              />
            )}
          </>
        ) : (
          <CardList>
            {shown.list.map((workout) => (
              <WorkoutRow key={workout.id} workout={workout} />
            ))}
          </CardList>
        )}
      </Section>
    </Screen>
  );
}
