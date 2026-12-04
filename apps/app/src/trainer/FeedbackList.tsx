/** Feedback des Trainers zu einem Workout, für Kunde und Trainer. */
import type { Feedback } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { berlinDay, formatShortDay } from '../lib/format.ts';
import { colors } from '../ui/components.tsx';

export function FeedbackList({ feedback }: { feedback: readonly Feedback[] }) {
  return (
    <>
      {feedback.map((entry) => (
        <View key={entry.id} style={styles.entry}>
          <Text style={styles.meta}>
            {entry.trainerName} · {formatShortDay(berlinDay(new Date(entry.createdAt)))}
          </Text>
          <Text style={styles.body}>{entry.body}</Text>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  entry: { gap: 4, padding: 12, backgroundColor: colors.surface },
  meta: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
});
