/**
 * Monatsüberblick im Verlauf (#144): Summen mit Vergleich zum Vormonat und
 * Sätze pro Muskelgruppe. Ein Tipp auf eine Gruppe zeigt ihre Muskeln.
 */
import type { MonthStats } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { formatKg, formatNumber } from '../lib/format.ts';
import { Body, colors, ErrorText, Label, Loading, SectionTitle } from '../ui/components.tsx';
import { deltaText, musclesOfGroup } from './month.ts';
import { formatHours } from './overview.ts';

export function MonthReport({ month, refreshKey }: { month: string; refreshKey: number }) {
  const [stats, setStats] = useState<MonthStats | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setStats(null);
    setError('');
    api<MonthStats>('GET', `/stats/month?month=${month}`)
      .then(setStats)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [month, refreshKey]);

  if (stats === null) return error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>;
  if (stats.totals.workouts === 0) {
    return <Body muted>In diesem Monat gibt es noch keine abgeschlossenen Workouts.</Body>;
  }

  const { totals, previous } = stats;
  const maxSets = Math.max(1, ...stats.muscleGroups.map((group) => group.sets));
  const count = (value: number) => formatNumber(value, 0);

  return (
    <View style={{ gap: 16 }}>
      <SectionTitle>Monatsüberblick</SectionTitle>
      <View style={styles.tiles}>
        <Tile
          label="Workouts"
          value={count(totals.workouts)}
          delta={deltaText(totals.workouts, previous.workouts, count)}
        />
        <Tile
          label="Zeit"
          value={formatHours(totals.durationSeconds)}
          delta={deltaText(totals.durationSeconds, previous.durationSeconds, formatHours)}
        />
        <Tile
          label="Volumen"
          value={formatKg(totals.volumeKg)}
          delta={deltaText(totals.volumeKg, previous.volumeKg, formatKg)}
        />
        <Tile
          label="Sätze"
          value={count(totals.completedSets)}
          delta={deltaText(totals.completedSets, previous.completedSets, count)}
        />
      </View>

      {stats.muscleGroups.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Sätze pro Muskelgruppe</SectionTitle>
          <Text style={styles.small}>
            Primärer Muskel zählt einen Satz, sekundärer einen halben. Tippe auf eine Gruppe für
            ihre Muskeln.
          </Text>
          {stats.muscleGroups.map((group) => {
            const expanded = open === group.groupId;
            const muscles = musclesOfGroup(stats, group.groupId);
            return (
              <View key={group.groupId} style={{ gap: 6 }}>
                <Pressable
                  role="button"
                  aria-expanded={expanded}
                  aria-label={`${group.name}: ${formatNumber(group.sets)} Sätze`}
                  disabled={muscles.length === 0}
                  onPress={() => {
                    setOpen(expanded ? null : group.groupId);
                  }}
                  style={{ gap: 4 }}
                >
                  <View style={styles.spread}>
                    <Text style={group.sets === 0 ? styles.bodyMuted : styles.body}>
                      {group.name}
                    </Text>
                    <Text style={styles.small}>{formatNumber(group.sets)}</Text>
                  </View>
                  <View style={styles.track}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${String(Math.round((group.sets / maxSets) * 100))}%` },
                      ]}
                    />
                  </View>
                </Pressable>
                {expanded &&
                  muscles.map((muscle) => (
                    <View key={muscle.muscleId} style={[styles.spread, styles.muscle]}>
                      <Text style={styles.small}>{muscle.name}</Text>
                      <Text style={styles.small}>{formatNumber(muscle.sets)}</Text>
                    </View>
                  ))}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function Tile({ label, value, delta }: { label: string; value: string; delta: string }) {
  return (
    <View style={styles.tile}>
      <Label>{label}</Label>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.small}>{delta}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { backgroundColor: colors.surface, padding: 12, gap: 4, flexGrow: 1, flexBasis: '45%' },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: '700' },
  spread: { flexDirection: 'row', justifyContent: 'space-between' },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
  bodyMuted: { color: colors.muted, fontSize: 14 },
  track: { height: 8, backgroundColor: colors.surface },
  fill: { height: 8, backgroundColor: colors.accent },
  muscle: { paddingLeft: 12 },
});
