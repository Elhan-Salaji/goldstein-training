/** Monatsansicht im Verlauf: Tage mit Training in Gold, blättern per Pfeil. */
import type { Calendar } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../lib/api.ts';
import { berlinDay, WEEKDAY_SHORT } from '../lib/format.ts';
import { IconButton } from '../ui/controls.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { color, radius, size, space, stroke, type } from '../ui/theme.ts';
import { dayName, formatMonth, monthGrid, shiftMonth } from './calendar.ts';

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
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Späte Antworten für einen anderen Monat verwerfen (#165).
    let current = true;
    setError('');
    api<Calendar>('GET', `/workouts/calendar?month=${month}`)
      .then((calendar) => {
        if (!current) return;
        setDays(new Map(calendar.days.map((entry) => [entry.date, entry.workouts])));
      })
      .catch((caught: unknown) => {
        if (current) setError(errorText(caught));
      });
    return () => {
      current = false;
    };
  }, [month, refreshKey, attempt]);

  const trained = [...days.values()].filter((count) => count > 0).length;

  return (
    <View style={{ gap: space[2] }}>
      <View style={styles.head}>
        <IconButton
          icon="back"
          label="Vorheriger Monat"
          onPress={() => {
            setMonth(shiftMonth(month, -1));
          }}
        />
        <View style={styles.title}>
          <Text style={styles.month}>{formatMonth(month)}</Text>
          {/* Ohne Antwort wäre die Zahl die des vorigen Monats. */}
          {error === '' && (
            <Text style={styles.meta}>
              {trained} {trained === 1 ? 'Trainingstag' : 'Trainingstage'}
            </Text>
          )}
        </View>
        <IconButton
          icon="forward"
          label="Nächster Monat"
          disabled={month >= today.slice(0, 7)}
          onPress={() => {
            setMonth(shiftMonth(month, 1));
          }}
        />
      </View>
      <LoadError
        message={error}
        onRetry={() => {
          setAttempt((count) => count + 1);
        }}
      />
      <View style={styles.row}>
        {WEEKDAY_SHORT.map((name) => (
          <Text key={name} style={styles.weekday}>
            {name}
          </Text>
        ))}
      </View>
      {monthGrid(month).map((week, index) => (
        <View key={index} style={styles.row}>
          {week.map((entry, position) => {
            if (entry === null) return <View key={position} style={styles.cell} />;
            const done = (days.get(entry.day) ?? 0) > 0;
            const isToday = entry.day === today;
            return (
              <View
                key={entry.day}
                style={styles.cell}
                accessible
                role="img"
                aria-label={dayName(entry.day, { trained: done, today: isToday })}
              >
                <View style={[styles.circle, done && styles.trained, isToday && styles.today]}>
                  <Text style={[styles.number, done && styles.numberTrained]}>{entry.number}</Text>
                </View>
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
  title: { alignItems: 'center', flexShrink: 1 },
  month: { ...type.h3, color: color.textPrimary },
  meta: { ...type.caption, color: color.textMuted },
  row: { flexDirection: 'row' },
  weekday: { ...type.caption, flex: 1, color: color.textMuted, textAlign: 'center' },
  cell: { flex: 1, minHeight: size.chip, alignItems: 'center', justifyContent: 'center' },
  circle: {
    minWidth: 32,
    minHeight: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trained: { backgroundColor: color.accent },
  today: { borderWidth: stroke.strong, borderColor: color.textPrimary },
  number: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
  numberTrained: { fontFamily: type.bodySmallStrong.fontFamily, color: color.onAccent },
});
