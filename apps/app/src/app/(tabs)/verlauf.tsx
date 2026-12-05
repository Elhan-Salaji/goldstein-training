/** Monatskalender und alle abgeschlossenen Workouts, neueste zuerst, seitenweise. */
import type { WorkoutSummary } from '@gt/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { MonthCalendar } from '../../history/MonthCalendar.tsx';
import { api, errorText } from '../../lib/api.ts';
import { berlinDay } from '../../lib/format.ts';
import { MonthReport } from '../../stats/MonthReport.tsx';
import { Body, Button, ErrorText, Heading, Loading, Screen } from '../../ui/components.tsx';
import { WorkoutRow } from '../../workout/WorkoutRow.tsx';

const PAGE = 20;

export default function HistoryTab() {
  const [list, setList] = useState<WorkoutSummary[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [month, setMonth] = useState(() => berlinDay(new Date()).slice(0, 7));

  const load = useCallback(async (before: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE) });
    if (before !== null) params.set('before', before);
    const page = await api<WorkoutSummary[]>('GET', `/workouts?${params.toString()}`);
    setList((previous) => (before === null || previous === null ? page : [...previous, ...page]));
    setMore(page.length === PAGE);
  }, []);

  useFocusEffect(
    useCallback(() => {
      setRefreshKey((key) => key + 1);
      load(null).catch((caught: unknown) => {
        setError(errorText(caught));
      });
    }, [load]),
  );

  return (
    <Screen>
      <Heading>Verlauf</Heading>
      <MonthCalendar refreshKey={refreshKey} month={month} onMonthChange={setMonth} />
      <MonthReport month={month} refreshKey={refreshKey} />
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>
          Noch keine abgeschlossenen Workouts. Starte auf der Startseite dein erstes, danach stehen
          hier alle Einheiten mit Kalender.
        </Body>
      ) : (
        <View>
          {list.map((workout) => (
            <WorkoutRow key={workout.id} workout={workout} />
          ))}
        </View>
      )}
      {more && list !== null && (
        <Button
          label="Ältere laden"
          variant="secondary"
          onPress={() => {
            const last = list.at(-1);
            if (last === undefined) return;
            load(last.startedAt).catch((caught: unknown) => {
              setError(errorText(caught));
            });
          }}
        />
      )}
    </Screen>
  );
}
