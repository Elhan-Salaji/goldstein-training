/** Monatsansicht im Verlauf: Tage mit Training in Gold, blättern per Pfeil. */
import type { Calendar } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, WEEKDAY_SHORT } from '../lib/format.ts';
import { colors, ErrorText } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { formatMonth, monthGrid, shiftMonth } from './calendar.ts';

export function MonthCalendar({
  refreshKey,
  month: shown,
  onMonthChange,
}: {
  refreshKey: number;
  /** Von außen gesteuert, z. B. damit der Monatsüberblick mitblättert (#144). */
  month?: string;
  onMonthChange?: (month: string) => void;
}) {
  const today = berlinDay(new Date());
  const [own, setOwn] = useState(today.slice(0, 7));
  const month = shown ?? own;
  const setMonth = (next: string) => {
    setOwn(next);
    onMonthChange?.(next);
  };
  const [days, setDays] = useState<Map<string, number>>(new Map());
  const [error, setError] = useState('');

  useEffect(() => {
    // Späte Antworten für einen anderen Monat verwerfen (#165).
    let current = true;
    api<Calendar>('GET', `/workouts/calendar?month=${month}`)
      .then((calendar) => {
        if (!current) return;
        setDays(new Map(calendar.days.map((entry) => [entry.date, entry.workouts])));
        setError('');
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [month, refreshKey]);

  const trained = [...days.values()].filter((count) => count > 0).length;

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <Pressable
          role="button"
          aria-label="Vorheriger Monat"
          onPress={() => {
            setMonth(shiftMonth(month, -1));
          }}
          style={styles.arrow}
        >
          <Icon name="back" color={colors.text} size={20} />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.month}>{formatMonth(month)}</Text>
          <Text style={styles.meta}>
            {trained} {trained === 1 ? 'Trainingstag' : 'Trainingstage'}
          </Text>
        </View>
        <Pressable
          role="button"
          aria-label="Nächster Monat"
          disabled={month >= today.slice(0, 7)}
          onPress={() => {
            setMonth(shiftMonth(month, 1));
          }}
          style={[styles.arrow, month >= today.slice(0, 7) && { opacity: 0.3 }]}
        >
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="back" color={colors.text} size={20} />
          </View>
        </Pressable>
      </View>
      <ErrorText>{error}</ErrorText>
      <View style={styles.row}>
        {WEEKDAY_SHORT.map((name) => (
          <Text key={name} style={[styles.cell, styles.weekday]}>
            {name}
          </Text>
        ))}
      </View>
      {monthGrid(month).map((week, index) => (
        <View key={index} style={styles.row}>
          {week.map((entry, position) => {
            if (entry === null) return <View key={position} style={styles.cell} />;
            const count = days.get(entry.day) ?? 0;
            return (
              <View
                key={entry.day}
                style={[
                  styles.cell,
                  styles.day,
                  count > 0 && styles.trained,
                  entry.day === today && styles.today,
                ]}
                aria-label={`${String(entry.number)}.${count > 0 ? `, ${String(count)} Workout` : ''}`}
              >
                <Text style={[styles.number, count > 0 && styles.numberTrained]}>
                  {entry.number}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { color: colors.text, fontSize: 16, fontWeight: '700', textTransform: 'uppercase' },
  meta: { color: colors.muted, fontSize: 12 },
  row: { flexDirection: 'row', gap: 4 },
  cell: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center' },
  weekday: { color: colors.muted, fontSize: 11, textAlign: 'center', height: 20 },
  day: { backgroundColor: colors.surface },
  trained: { backgroundColor: colors.accent },
  today: { borderWidth: 2, borderColor: colors.text },
  number: { color: colors.muted, fontSize: 13 },
  numberTrained: { color: colors.background, fontWeight: '700' },
});
