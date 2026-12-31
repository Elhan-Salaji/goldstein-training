/** Summen des Monats in einer Zeile unter dem Kalender, der Vergleich steht in der Statistik. */
import type { MonthStats } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { countLabel, formatKg, formatNumber } from '../lib/format.ts';
import { keepUnits } from '../ui/Card.tsx';
import { MoreLink } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { color, space, type } from '../ui/theme.ts';
import { formatHours } from './overview.ts';

export function MonthLine({ month, refreshKey }: { month: string; refreshKey: number }) {
  const [stats, setStats] = useState<MonthStats | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Späte Antworten für einen anderen Monat verwerfen (#165).
    let current = true;
    setError('');
    api<MonthStats>('GET', `/stats/month?month=${month}`)
      .then((loaded) => {
        if (current) setStats(loaded);
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [month, refreshKey, attempt]);

  // Die Zahlen eines anderen Monats stünden unter dem falschen Kalender.
  const totals = stats?.month === month ? stats.totals : null;

  return (
    <View style={styles.block}>
      {totals !== null && totals.workouts > 0 && (
        <Text style={styles.line}>
          {keepUnits(
            [
              countLabel(totals.workouts, 'Workout', 'Workouts'),
              formatHours(totals.durationSeconds),
              formatKg(totals.volumeKg),
              `${formatNumber(totals.completedSets, 0)} ${totals.completedSets === 1 ? 'Satz' : 'Sätze'}`,
            ].join(' · '),
          )}
        </Text>
      )}
      <LoadError
        message={error}
        onRetry={() => {
          setAttempt((count) => count + 1);
        }}
      />
      <MoreLink href="/statistik">Zur Statistik</MoreLink>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[1], alignItems: 'flex-start' },
  line: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
});
