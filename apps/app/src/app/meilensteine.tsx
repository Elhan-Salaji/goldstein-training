/** Meilensteine mit Fortschritt: erreichte oben, dann nach Nähe zum Ziel. */
import type { MilestoneProgressItem } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, formatNumber, formatShortDay } from '../lib/format.ts';
import { Body, colors, ErrorText, Loading, Screen } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';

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
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Noch keine Meilensteine.</Body>
      ) : (
        list.map((item) => {
          const done = item.achievedAt !== null;
          return (
            <View key={item.id} style={[styles.item, done && styles.itemDone]}>
              <Icon
                name="star"
                color={done ? colors.accent : colors.muted}
                size={24}
                filled={done}
              />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.name}>{item.name}</Text>
                {item.description !== '' && <Text style={styles.meta}>{item.description}</Text>}
                {done ? (
                  <Text style={styles.accent}>
                    Erreicht am {formatShortDay(berlinDay(new Date(item.achievedAt ?? '')))}
                  </Text>
                ) : (
                  <>
                    <View
                      style={styles.track}
                      role="progressbar"
                      aria-valuenow={Math.round(item.ratio * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${item.name}: ${String(Math.round(item.ratio * 100))} Prozent`}
                    >
                      <View
                        style={[styles.fill, { width: `${String(Math.round(item.ratio * 100))}%` }]}
                      />
                    </View>
                    <Text style={styles.meta}>
                      {formatNumber(item.current)} von {formatNumber(item.threshold)}
                    </Text>
                  </>
                )}
              </View>
            </View>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    backgroundColor: colors.surface,
    alignItems: 'flex-start',
  },
  itemDone: { borderWidth: 1, borderColor: colors.accent, backgroundColor: 'transparent' },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  accent: { color: colors.accent, fontSize: 13 },
  track: { height: 6, backgroundColor: colors.background },
  fill: { height: 6, backgroundColor: colors.accent },
});
