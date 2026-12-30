/** Monatskalender und alle abgeschlossenen Workouts, neueste zuerst, seitenweise. */
import type { WorkoutSummary } from '@gt/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { MonthCalendar } from '../../history/MonthCalendar.tsx';
import { api, errorText } from '../../lib/api.ts';
import { berlinDay } from '../../lib/format.ts';
import { MonthReport } from '../../stats/MonthReport.tsx';
import { Card, CardList } from '../../ui/Card.tsx';
import { Button, Heading, Loading, Screen, Section } from '../../ui/components.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';
import { WorkoutRow } from '../../workout/WorkoutRow.tsx';

const PAGE = 20;

export default function HistoryTab() {
  const [list, setList] = useState<WorkoutSummary[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [olderError, setOlderError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [month, setMonth] = useState(() => berlinDay(new Date()).slice(0, 7));

  const load = useCallback(async (before: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE) });
    if (before !== null) params.set('before', before);
    const page = await api<WorkoutSummary[]>('GET', `/workouts?${params.toString()}`);
    setList((previous) => (before === null || previous === null ? page : [...previous, ...page]));
    setMore(page.length === PAGE);
  }, []);

  const reload = useCallback(() => {
    setError('');
    setOlderError('');
    setRefreshKey((key) => key + 1);
    load(null).catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);
  useFocusEffect(reload);

  const loadOlder = () => {
    const last = list?.at(-1);
    if (last === undefined) return;
    setOlderError('');
    load(last.startedAt).catch((caught: unknown) => {
      setOlderError(errorText(caught));
    });
  };

  return (
    <Screen>
      <Heading>Verlauf</Heading>
      <Card>
        <MonthCalendar refreshKey={refreshKey} month={month} onMonthChange={setMonth} />
      </Card>
      <MonthReport month={month} refreshKey={refreshKey} />
      <Section title="Workouts">
        <LoadError message={error} onRetry={reload} />
        {list === null ? (
          error === '' && <Loading />
        ) : list.length === 0 ? (
          <EmptyState icon="history">
            Noch keine abgeschlossenen Workouts. Starte auf der Startseite dein erstes, danach
            stehen hier alle Einheiten mit Kalender.
          </EmptyState>
        ) : (
          <CardList>
            {list.map((workout) => (
              <WorkoutRow key={workout.id} workout={workout} />
            ))}
          </CardList>
        )}
      </Section>
      <LoadError message={olderError} onRetry={loadOlder} />
      {more && list !== null && (
        <Button label="Ältere laden" variant="secondary" onPress={loadOlder} />
      )}
    </Screen>
  );
}
