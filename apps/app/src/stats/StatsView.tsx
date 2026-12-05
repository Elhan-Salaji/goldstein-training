/**
 * Statistik mit Zeitraum-Auswahl: Summen, Workouts pro Woche, Sätze pro
 * Muskel. Eigene Statistik (/stats/overview) und Kundensicht im
 * Trainer-Bereich (/trainer/clients/:id/stats) zeigen dasselbe.
 */
import type { OverviewStats, StatRange } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { countLabel, formatKg, formatNumber, formatShortDay } from '../lib/format.ts';
import {
  Body,
  colors,
  corner,
  ErrorText,
  Label,
  Loading,
  SectionTitle,
} from '../ui/components.tsx';
import { formatHours, topMuscles, weekBars } from './overview.ts';

const RANGES: [StatRange, string][] = [
  ['1m', '1 M'],
  ['3m', '3 M'],
  ['1y', '1 J'],
  ['all', 'Alle'],
];

/** path ohne Abfrage, z. B. /stats/overview. */
export function StatsView({ path }: { path: string }) {
  const [range, setRange] = useState<StatRange>('3m');
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    // Späte Antworten für einen anderen Zeitraum verwerfen (#165).
    let current = true;
    api<OverviewStats>('GET', `${path}?range=${range}`)
      .then((loaded) => {
        if (!current) return;
        setStats(loaded);
        setError('');
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [path, range]);

  return (
    <>
      <View style={styles.ranges} role="radiogroup" aria-label="Zeitraum">
        {RANGES.map(([key, label]) => (
          <Pressable
            key={key}
            role="radio"
            aria-checked={range === key}
            onPress={() => {
              setRange(key);
            }}
            style={[styles.range, range === key && styles.rangeActive]}
          >
            <Text style={[styles.rangeText, range === key && styles.rangeTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      {stats === null ? error === '' && <Loading /> : <StatsBody stats={stats} />}
    </>
  );
}

function StatsBody({ stats }: { stats: OverviewStats }) {
  const bars = weekBars(stats, new Date());
  const maxWorkouts = Math.max(1, ...bars.map((bar) => bar.workouts));
  const muscles = topMuscles(stats);
  const maxSets = Math.max(1, ...muscles.map((muscle) => muscle.sets));
  const first = bars[0];
  const last = bars.at(-1);

  if (stats.workouts === 0) {
    return <Body muted>In diesem Zeitraum gibt es noch keine abgeschlossenen Workouts.</Body>;
  }

  return (
    <>
      <View style={styles.tiles}>
        <Tile label="Workouts" value={formatNumber(stats.workouts, 0)} />
        <Tile label="Zeit" value={formatHours(stats.durationSeconds)} />
        <Tile label="Volumen" value={formatKg(stats.volumeKg)} />
        <Tile label="Sätze" value={formatNumber(stats.completedSets, 0)} />
      </View>
      <Body muted>
        Serie: {countLabel(stats.streakWeeks, 'Woche', 'Wochen')} in Folge mit Training.
      </Body>

      <View style={{ gap: 8 }}>
        <SectionTitle>Workouts pro Woche</SectionTitle>
        <View
          role="img"
          aria-label={`Workouts pro Woche, höchstens ${String(maxWorkouts)}, insgesamt ${String(stats.workouts)}`}
          style={styles.bars}
        >
          {bars.map((bar) => (
            <View key={bar.weekStart} style={styles.barSlot}>
              <View
                style={[
                  styles.bar,
                  { height: `${String(Math.round((bar.workouts / maxWorkouts) * 100))}%` },
                ]}
              />
            </View>
          ))}
        </View>
        {first !== undefined && last !== undefined && (
          <View style={styles.spread}>
            <Text style={styles.small}>{formatShortDay(first.weekStart)}</Text>
            <Text style={styles.small}>{formatShortDay(last.weekStart)}</Text>
          </View>
        )}
      </View>

      {muscles.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionTitle>Sätze pro Muskel</SectionTitle>
          <Text style={styles.small}>Hauptmuskel zählt einen Satz, Hilfsmuskel einen halben.</Text>
          {muscles.map((muscle) => (
            <View key={muscle.muscleId} style={{ gap: 4 }}>
              <View style={styles.spread}>
                <Text style={styles.body}>{muscle.name}</Text>
                <Text style={styles.small}>{formatNumber(muscle.sets)}</Text>
              </View>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    { width: `${String(Math.round((muscle.sets / maxSets) * 100))}%` },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <Label>{label}</Label>
      <Text style={styles.tileValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ranges: { flexDirection: 'row', gap: 6 },
  range: {
    borderWidth: 1,
    borderColor: '#747474',
    borderRadius: corner.pill,
    height: 32,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  rangeActive: { borderColor: colors.accent },
  rangeText: { color: colors.muted, fontSize: 13 },
  rangeTextActive: { color: colors.accent },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { backgroundColor: colors.surface, padding: 12, gap: 4, flexGrow: 1, flexBasis: '45%' },
  tileValue: { color: colors.text, fontSize: 22, fontWeight: '700' },
  bars: { height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end', backgroundColor: colors.surface },
  bar: { backgroundColor: colors.accent, minHeight: 0 },
  spread: { flexDirection: 'row', justifyContent: 'space-between' },
  small: { color: colors.muted, fontSize: 12 },
  body: { color: colors.text, fontSize: 14 },
  track: { height: 8, backgroundColor: colors.surface },
  fill: { height: 8, backgroundColor: colors.accent },
});
