/**
 * Statistik mit Zeitraum-Auswahl: Summen, Workouts pro Woche, Sätze pro
 * Muskel. Eigene Statistik (/stats/overview) und Kundensicht im
 * Trainer-Bereich (/trainer/clients/:id/stats) zeigen dasselbe.
 */
import type { OverviewStats, StatRange } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { countLabel, formatKg, formatNumber, formatShortDay } from '../lib/format.ts';
import { Card, StatTile, StatTiles } from '../ui/Card.tsx';
import { Body, Chip, Loading, Section } from '../ui/components.tsx';
import { EmptyState, LoadError, ProgressBar } from '../ui/feedback.tsx';
import { color, space, stroke, type } from '../ui/theme.ts';
import { formatHours, topMuscles, weekBars, weekDescription } from './overview.ts';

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
          <Chip
            key={key}
            single
            check={false}
            label={label}
            selected={range === key}
            onPress={() => {
              setRange(key);
            }}
          />
        ))}
      </View>
      <LoadError message={error} />
      {stats === null ? error === '' && <Loading /> : <StatsBody stats={stats} />}
    </>
  );
}

/** Bis hierhin passt der Wert über jede Säule. */
const LABELLED_BARS = 13;

function StatsBody({ stats }: { stats: OverviewStats }) {
  const bars = weekBars(stats, new Date());
  const maxWorkouts = Math.max(1, ...bars.map((bar) => bar.workouts));
  const muscles = topMuscles(stats);
  const maxSets = Math.max(1, ...muscles.map((muscle) => muscle.sets));
  const first = bars[0];
  const last = bars.at(-1);
  const labelled = bars.length <= LABELLED_BARS;

  if (stats.workouts === 0) {
    return (
      <EmptyState icon="history">
        In diesem Zeitraum gibt es noch keine abgeschlossenen Workouts.
      </EmptyState>
    );
  }

  return (
    <>
      <StatTiles>
        <StatTile label="Workouts" value={formatNumber(stats.workouts, 0)} />
        <StatTile label="Zeit" value={formatHours(stats.durationSeconds)} />
        <StatTile label="Volumen" value={formatKg(stats.volumeKg)} />
        <StatTile label="Sätze" value={formatNumber(stats.completedSets, 0)} />
      </StatTiles>
      <Body muted>
        Serie: {countLabel(stats.streakWeeks, 'Woche', 'Wochen')} in Folge mit Training.
      </Body>

      <Section title="Workouts pro Woche">
        <Card>
          <View accessible role="img" aria-label={weekDescription(bars)}>
            {/* Höchstwert als Achsenbeschriftung, falls die Säulen keine Werte tragen. */}
            {!labelled && <Text style={styles.small}>{String(maxWorkouts)}</Text>}
            <View style={styles.bars}>
              {bars.map((bar) => (
                <View key={bar.weekStart} style={styles.barSlot}>
                  {labelled && bar.workouts > 0 && (
                    <Text style={styles.barValue}>{String(bar.workouts)}</Text>
                  )}
                  <View
                    style={[
                      styles.bar,
                      { height: Math.round((bar.workouts / maxWorkouts) * BAR_HEIGHT) },
                    ]}
                  />
                </View>
              ))}
            </View>
          </View>
          {first !== undefined && last !== undefined && (
            <View style={styles.spread}>
              <Text style={styles.small}>{formatShortDay(first.weekStart)}</Text>
              <Text style={styles.small}>{formatShortDay(last.weekStart)}</Text>
            </View>
          )}
        </Card>
      </Section>

      {muscles.length > 0 && (
        <Section title="Sätze pro Muskel">
          <Text style={styles.small}>Hauptmuskel zählt einen Satz, Hilfsmuskel einen halben.</Text>
          <Card style={styles.muscles}>
            {muscles.map((muscle) => (
              <View key={muscle.muscleId} style={styles.muscle}>
                <View style={styles.spread}>
                  <Text style={styles.body}>{muscle.name}</Text>
                  <Text style={styles.body}>{formatNumber(muscle.sets)}</Text>
                </View>
                <ProgressBar value={muscle.sets} max={maxSets} />
              </View>
            ))}
          </Card>
        </Section>
      )}
    </>
  );
}

const BAR_HEIGHT = 100;

const styles = StyleSheet.create({
  ranges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  // Platz für den Wert über der höchsten Säule.
  bars: {
    minHeight: BAR_HEIGHT + space[5],
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.borderControl,
  },
  barSlot: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barValue: { ...type.caption, color: color.textMuted, fontVariant: ['tabular-nums'] },
  bar: { alignSelf: 'stretch', backgroundColor: color.accent },
  spread: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  small: { ...type.caption, color: color.textMuted },
  body: { ...type.bodySmall, color: color.textPrimary },
  muscles: { gap: space[3] },
  muscle: { gap: space[1] },
});
