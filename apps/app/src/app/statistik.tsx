/** Statistiken: Summen im Zeitraum, Workouts pro Woche, Sätze pro Muskel und der Monatsvergleich. */
import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { berlinDay } from '../lib/format.ts';
import { MonthReport } from '../stats/MonthReport.tsx';
import { StatsView } from '../stats/StatsView.tsx';
import { Screen } from '../ui/components.tsx';

export default function StatsScreen() {
  const [month, setMonth] = useState(() => berlinDay(new Date()).slice(0, 7));
  const [refreshKey, setRefreshKey] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setRefreshKey((key) => key + 1);
    }, []),
  );
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Statistiken' }} />
      <StatsView path="/stats/overview" />
      <MonthReport month={month} refreshKey={refreshKey} onMonthChange={setMonth} groups={false} />
    </Screen>
  );
}
