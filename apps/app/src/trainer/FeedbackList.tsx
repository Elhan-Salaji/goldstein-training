/** Feedback des Trainers zu einem Workout, für Kunde und Trainer. */
import type { Feedback } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { berlinDay, formatShortDay } from '../lib/format.ts';
import { CardList } from '../ui/Card.tsx';
import { color, space, type } from '../ui/theme.ts';

export function FeedbackList({ feedback }: { feedback: readonly Feedback[] }) {
  return (
    <CardList>
      {feedback.map((entry) => (
        <View key={entry.id} style={styles.entry}>
          <Text style={styles.meta}>
            {entry.trainerName} · {formatShortDay(berlinDay(new Date(entry.createdAt)))}
          </Text>
          <Text style={styles.body}>{entry.body}</Text>
        </View>
      ))}
    </CardList>
  );
}

const styles = StyleSheet.create({
  entry: { gap: space[1], padding: space[4] },
  meta: { ...type.caption, color: color.textMuted },
  body: { ...type.body, color: color.textSecondary },
});
