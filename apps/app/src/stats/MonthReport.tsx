/**
 * Monatsüberblick (#144): Summen mit Vergleich zum Vormonat und Sätze pro
 * Muskelgruppe. Ein Tipp auf eine Gruppe zeigt ihre Muskeln. Steht in der
 * eigenen Statistik und in der Kundensicht der Trainer (#155).
 */
import type { MonthStats } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatMonth, shiftMonth } from '../history/calendar.ts';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, formatKg, formatNumber } from '../lib/format.ts';
import { CardList, ListRow, StatTile, StatTiles } from '../ui/Card.tsx';
import { Loading, Section } from '../ui/components.tsx';
import { IconButton } from '../ui/controls.tsx';
import { EmptyState, LoadError, ProgressBar } from '../ui/feedback.tsx';
import { color, space, type } from '../ui/theme.ts';
import { deltaText, isRunningMonth, musclesOfGroup } from './month.ts';
import { formatHours } from './overview.ts';

/** Ohne Vergleich (Vorwert 0) bleibt die Kachel ohne die Zeile. */
const compared = (text: string | undefined) => (text === undefined ? {} : { comparison: text });

export function MonthReport({
  month,
  refreshKey,
  path = '/stats/month',
  onMonthChange,
  groups = true,
}: {
  month: string;
  refreshKey: number;
  /** z. B. /trainer/clients/:id/stats/month für Trainer (#155). */
  path?: string;
  /** Vorhanden: eigene Monatswahl unter der Überschrift. */
  onMonthChange?: (month: string) => void;
  /** Sätze pro Muskelgruppe; die eigene Statistik hat schon die je Muskel. */
  groups?: boolean;
}) {
  const [stats, setStats] = useState<MonthStats | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Kommt die Antwort für einen vorher gewählten Monat erst danach, gilt sie nicht mehr (#165).
    let current = true;
    setStats(null);
    setError('');
    api<MonthStats>('GET', `${path}?month=${month}`)
      .then((loaded) => {
        if (current) setStats(loaded);
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [path, month, refreshKey, attempt]);

  return (
    <>
      <Section title="Monatsüberblick">
        {onMonthChange !== undefined && <MonthSwitcher month={month} onChange={onMonthChange} />}
        {stats === null ? (
          error === '' ? (
            <Loading />
          ) : (
            <LoadError
              message={error}
              onRetry={() => {
                setAttempt((count) => count + 1);
              }}
            />
          )
        ) : stats.totals.workouts === 0 ? (
          <EmptyState icon="history">
            In diesem Monat gibt es noch keine abgeschlossenen Workouts.
          </EmptyState>
        ) : (
          <>
            {/* Ohne Vorwerte steht kein Vergleich da, dann auch kein Hinweis dazu. */}
            {isRunningMonth(month, new Date()) && stats.previous.workouts > 0 && (
              <Text style={styles.small}>
                Der Monat läuft noch, verglichen wird mit dem ganzen Vormonat.
              </Text>
            )}
            <MonthTotals stats={stats} />
          </>
        )}
      </Section>
      {groups && stats !== null && stats.totals.workouts > 0 && stats.muscleGroups.length > 0 && (
        <MuscleGroups stats={stats} />
      )}
    </>
  );
}

/** Blättern ohne Kalender, nicht über den aktuellen Monat hinaus. */
function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const latest = month >= berlinDay(new Date()).slice(0, 7);
  return (
    <View style={styles.switcher}>
      <IconButton
        icon="back"
        label="Vorheriger Monat"
        onPress={() => {
          onChange(shiftMonth(month, -1));
        }}
      />
      <Text style={styles.month}>{formatMonth(month)}</Text>
      <IconButton
        icon="forward"
        label="Nächster Monat"
        disabled={latest}
        onPress={() => {
          onChange(shiftMonth(month, 1));
        }}
      />
    </View>
  );
}

function MonthTotals({ stats }: { stats: MonthStats }) {
  const { totals, previous } = stats;
  const count = (value: number) => formatNumber(value, 0);
  return (
    <StatTiles>
      <StatTile
        label="Workouts"
        value={count(totals.workouts)}
        {...compared(deltaText(totals.workouts, previous.workouts, count))}
      />
      <StatTile
        label="Zeit"
        value={formatHours(totals.durationSeconds)}
        {...compared(deltaText(totals.durationSeconds, previous.durationSeconds, formatHours))}
      />
      <StatTile
        label="Volumen"
        value={formatKg(totals.volumeKg)}
        {...compared(deltaText(totals.volumeKg, previous.volumeKg, formatKg))}
      />
      <StatTile
        label="Sätze"
        value={count(totals.completedSets)}
        {...compared(deltaText(totals.completedSets, previous.completedSets, count))}
      />
    </StatTiles>
  );
}

function MuscleGroups({ stats }: { stats: MonthStats }) {
  const [open, setOpen] = useState<number | null>(null);
  const maxSets = Math.max(1, ...stats.muscleGroups.map((group) => group.sets));

  return (
    <Section title="Sätze pro Muskelgruppe">
      <Text style={styles.small}>
        Hauptmuskel zählt einen Satz, Hilfsmuskel einen halben. Tippe auf eine Gruppe für ihre
        Muskeln.
      </Text>
      <CardList>
        {stats.muscleGroups.map((group) => {
          const expanded = open === group.groupId;
          const muscles = musclesOfGroup(stats, group.groupId);
          return (
            <View key={group.groupId}>
              <ListRow
                title={group.name}
                muted={group.sets === 0}
                accessibilityLabel={`${group.name}: ${formatNumber(group.sets)} Sätze`}
                expanded={muscles.length === 0 ? undefined : expanded}
                trailing={<Text style={styles.value}>{formatNumber(group.sets)}</Text>}
                onPress={
                  muscles.length === 0
                    ? undefined
                    : () => {
                        setOpen(expanded ? null : group.groupId);
                      }
                }
              >
                <ProgressBar value={group.sets} max={maxSets} />
              </ListRow>
              {expanded &&
                muscles.map((muscle) => (
                  <View key={muscle.muscleId} style={styles.muscle}>
                    <Text style={styles.small}>{muscle.name}</Text>
                    <Text style={styles.small}>{formatNumber(muscle.sets)}</Text>
                  </View>
                ))}
            </View>
          );
        })}
      </CardList>
    </Section>
  );
}

const styles = StyleSheet.create({
  switcher: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { ...type.h3, color: color.textPrimary },
  small: { ...type.caption, color: color.textMuted },
  value: { ...type.data, color: color.textPrimary },
  muscle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: space[1],
    paddingLeft: space[6],
    paddingRight: space[4],
  },
});
