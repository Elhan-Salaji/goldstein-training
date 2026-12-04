/** Eine Zeile im Verlauf: Name, Tag, Dauer, Volumen und Rekorde. */
import type { WorkoutSummary } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { berlinDay, countLabel, formatKg, formatMinutes, formatShortDay } from '../lib/format.ts';
import { colors } from '../ui/components.tsx';

export function WorkoutRow({ workout }: { workout: WorkoutSummary }) {
  const meta = [
    formatShortDay(berlinDay(new Date(workout.startedAt))),
    formatMinutes(workout.startedAt, workout.endedAt),
    workout.volumeKg > 0 ? formatKg(workout.volumeKg) : '',
  ].filter((part) => part !== '');
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>{workout.name}</Text>
        <Text style={styles.meta}>{meta.join(' · ')}</Text>
      </View>
      {workout.recordCount > 0 && (
        <Text style={styles.badge}>{countLabel(workout.recordCount, 'Rekord', 'Rekorde')}</Text>
      )}
    </View>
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
    color: colors.background,
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 4,
    paddingHorizontal: 8,
    textTransform: 'uppercase',
  },
});
