/** Eine Zeile im Verlauf: Name, Tag, Dauer, Volumen und Rekorde. Öffnet die Zusammenfassung. */
import type { WorkoutSummary } from '@gt/contracts';
import { type Href, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { berlinDay, countLabel, formatKg, formatMinutes, formatShortDay } from '../lib/format.ts';
import { keepUnits, ListRow } from '../ui/Card.tsx';
import { Badge } from '../ui/feedback.tsx';

export function WorkoutRow({
  workout,
  href = `/workout/${workout.id}/zusammenfassung`,
}: {
  workout: WorkoutSummary;
  /** Ziel beim Antippen, im Trainer-Bereich die Kundensicht. */
  href?: Href;
}) {
  const meta = [
    formatShortDay(berlinDay(new Date(workout.startedAt))),
    formatMinutes(workout.startedAt, workout.endedAt),
    workout.volumeKg > 0 ? formatKg(workout.volumeKg) : '',
  ].filter((part) => part !== '');
  return (
    <ListRow
      role="link"
      title={workout.name}
      meta={keepUnits(meta.join(' · '))}
      onPress={() => {
        router.push(href);
      }}
    >
      {workout.recordCount > 0 && (
        // Unter der Meta-Zeile: rechts daneben drückte es den Namen zusammen.
        <View style={styles.badge}>
          <Badge tone="record">{countLabel(workout.recordCount, 'Rekord', 'Rekorde')}</Badge>
        </View>
      )}
    </ListRow>
  );
}

const styles = StyleSheet.create({
  badge: { alignItems: 'flex-start' },
});
