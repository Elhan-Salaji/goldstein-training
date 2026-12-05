/** Eine Zeile im Verlauf: Name, Tag, Dauer, Volumen und Rekorde. Öffnet die Zusammenfassung. */
import type { WorkoutSummary } from '@gt/contracts';
import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { berlinDay, countLabel, formatKg, formatMinutes, formatShortDay } from '../lib/format.ts';
import { colors, corner } from '../ui/components.tsx';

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
    <Pressable
      role="link"
      onPress={() => {
        router.push(href);
      }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>{workout.name}</Text>
        <Text style={styles.meta}>{meta.join(' · ')}</Text>
      </View>
      {workout.recordCount > 0 && (
        <Text style={styles.badge}>{countLabel(workout.recordCount, 'Rekord', 'Rekorde')}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 12,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  badge: {
    backgroundColor: colors.accent,
    borderRadius: corner.badge,
    // Text rundet unter iOS nur mit overflow hidden ab.
    overflow: 'hidden',
    color: colors.background,
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 4,
    paddingHorizontal: 8,
    textTransform: 'uppercase',
  },
});
