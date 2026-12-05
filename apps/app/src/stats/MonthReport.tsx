/**
 * Monatsüberblick (#144): Summen mit Vergleich zum Vormonat und Sätze pro
 * Muskelgruppe. Ein Tipp auf eine Gruppe zeigt ihre Muskeln. Im Verlauf wählt
 * der Kalender den Monat, bei Trainern (#155) die eigene Monatswahl.
 */
import type { MonthStats } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMonth, shiftMonth } from '../history/calendar.ts';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, formatKg, formatNumber } from '../lib/format.ts';
import { Body, colors, ErrorText, Label, Loading, SectionTitle } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { deltaText, isRunningMonth, musclesOfGroup } from './month.ts';
import { formatHours } from './overview.ts';

export function MonthReport({
  month,
  refreshKey,
  path = '/stats/month',
  onMonthChange,
}: {
  month: string;
  refreshKey: number;
  /** z. B. /trainer/clients/:id/stats/month für Trainer (#155). */
  path?: string;
  /** Vorhanden: eigene Monatswahl unter der Überschrift. */
  onMonthChange?: (month: string) => void;
}) {
  const [stats, setStats] = useState<MonthStats | null>(null);
  const [error, setError] = useState('');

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
  }, [path, month, refreshKey]);

  return (
    <View style={{ gap: 16 }}>
      <SectionTitle>Monatsüberblick</SectionTitle>
      {onMonthChange !== undefined && <MonthSwitcher month={month} onChange={onMonthChange} />}
      {stats === null ? (
        error === '' ? (
          <Loading />
        ) : (
          <ErrorText>{error}</ErrorText>
        )
      ) : stats.totals.workouts === 0 ? (
        <Body muted>In diesem Monat gibt es noch keine abgeschlossenen Workouts.</Body>
      ) : (
        <>
          {isRunningMonth(month, new Date()) && (
            <Text style={styles.small}>
              Der Monat läuft noch, verglichen wird mit dem ganzen Vormonat.
            </Text>
          )}
          <MonthBody stats={stats} />
        </>
      )}
    </View>
  );
}

/** Blättern ohne Kalender, nicht über den aktuellen Monat hinaus. */
function MonthSwitcher({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const latest = month >= berlinDay(new Date()).slice(0, 7);
  return (
    <View style={styles.switcher}>
      <Pressable
        role="button"
        aria-label="Vorheriger Monat"
        onPress={() => {
          onChange(shiftMonth(month, -1));
        }}
        style={styles.arrow}
      >
        <Icon name="back" color={colors.text} size={20} />
      </Pressable>
      <Text style={styles.month}>{formatMonth(month)}</Text>
      <Pressable
        role="button"
        aria-label="Nächster Monat"
        disabled={latest}
        onPress={() => {
          onChange(shiftMonth(month, 1));
        }}
        style={[styles.arrow, latest && { opacity: 0.3 }]}
      >
        <Icon name="forward" color={colors.text} size={20} />
      </Pressable>
    </View>
  );
}

function MonthBody({ stats }: { stats: MonthStats }) {
  const [open, setOpen] = useState<number | null>(null);
  const { totals, previous } = stats;
  const maxSets = Math.max(1, ...stats.muscleGroups.map((group) => group.sets));
  const count = (value: number) => formatNumber(value, 0);

  return (
    <>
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
    </>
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
  switcher: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { color: colors.text, fontSize: 16, fontWeight: '700' },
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
