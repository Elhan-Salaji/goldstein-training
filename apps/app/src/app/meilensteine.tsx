/** Meilensteine mit Fortschritt: erreichte oben, dann nach Nähe zum Ziel. */
import type { MilestoneProgressItem } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, formatNumber, formatShortDay } from '../lib/format.ts';
import { Card } from '../ui/Card.tsx';
import { Loading, Screen } from '../ui/components.tsx';
import { EmptyState, LoadError, ProgressBar } from '../ui/feedback.tsx';
import { Icon } from '../ui/icons.tsx';
import { color, space, type } from '../ui/theme.ts';

export default function MilestonesScreen() {
  const [list, setList] = useState<MilestoneProgressItem[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<MilestoneProgressItem[]>('GET', '/milestones')
      .then((items) => {
        setList(
          [...items].sort(
            (a, b) =>
              Number(b.achievedAt !== null) - Number(a.achievedAt !== null) || b.ratio - a.ratio,
          ),
        );
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Meilensteine' }} />
      <LoadError message={error} />
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon="star">Noch keine Meilensteine.</EmptyState>
      ) : (
        list.map((item) => {
          const done = item.achievedAt !== null;
          const percent = Math.round(item.ratio * 100);
          return (
            <Card key={item.id} style={styles.item}>
              <Icon
                name="star"
                color={done ? color.accent : color.textMuted}
                size={24}
                filled={done}
              />
              <View style={styles.text}>
                <Text style={styles.name}>{item.name}</Text>
                {item.description !== '' && <Text style={styles.meta}>{item.description}</Text>}
                {done ? (
                  <Text style={styles.achieved}>
                    Erreicht am {formatShortDay(berlinDay(new Date(item.achievedAt ?? '')))}
                  </Text>
                ) : (
                  <>
                    <ProgressBar
                      value={percent}
                      max={100}
                      label={`${item.name}: ${String(percent)} Prozent`}
                    />
                    <Text style={styles.meta}>
                      {formatNumber(item.current)} von {formatNumber(item.threshold)}
                    </Text>
                  </>
                )}
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
  text: { flex: 1, gap: space[1] },
  name: { ...type.h3, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  achieved: { ...type.bodySmall, color: color.textSecondary },
});
