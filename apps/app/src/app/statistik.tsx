/** Statistiken: Summen im Zeitraum, Workouts pro Woche und Sätze pro Muskel. */
import { Stack } from 'expo-router';
import { StatsView } from '../stats/StatsView.tsx';
import { Screen } from '../ui/components.tsx';

export default function StatsScreen() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Statistiken' }} />
      <StatsView path="/stats/overview" />
    </Screen>
  );
}
