/**
 * Ein Workout im Feed, Entwurf „Feed A“: Person, Name, Kennzahlen, Rekord,
 * Übungen, Like und Kommentare. Antippen öffnet das Workout.
 */
import type { FeedItem } from '@gt/contracts';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatKg, formatMinutes, formatNumber, formatWhen } from '../lib/format.ts';
import { Card, Divider } from '../ui/Card.tsx';
import { Label } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { pressState } from '../ui/states.ts';
import { color, radius, size, space, type } from '../ui/theme.ts';
import { Avatar } from './Avatar.tsx';
import { FilterNotice } from './FilterNotice.tsx';
import { exerciseLine, formatTopRecord, VISIBILITY_SHORT } from './format.ts';
import { LikeButton } from './LikeButton.tsx';

export function FeedCard({
  item,
  now,
  onError,
}: {
  item: FeedItem;
  now: Date;
  onError: (message: string) => void;
}) {
  const posted = [
    item.author.username === '' ? null : `@${item.author.username}`,
    formatWhen(item.startedAt, now),
    VISIBILITY_SHORT[item.visibility],
  ].filter((part) => part !== null);
  const stats: [string, string][] = [
    ['Dauer', formatMinutes(item.startedAt, item.endedAt) || '–'],
    ['Volumen', formatKg(item.volumeKg)],
    item.recordCount > 0
      ? ['Rekorde', formatNumber(item.recordCount, 0)]
      : ['Sätze', formatNumber(item.completedSets, 0)],
  ];
  const record = item.topRecord === null ? null : formatTopRecord(item.topRecord);
  const exercises =
    item.exerciseCount > 0 ? exerciseLine(item.exerciseNames, item.exerciseCount) : null;
  // Der Name ersetzt für Screenreader den Inhalt der Fläche, deshalb steht alles darin.
  const summary = [
    `Workout ${item.name} öffnen`,
    ...stats.map(([label, value]) => `${label} ${value}`),
    record,
    exercises,
  ]
    .filter((part) => part !== null)
    .join(', ');

  const open = () => {
    router.push(`/community/workout/${item.id}`);
  };
  return (
    <Card variant="list">
      <Pressable
        role="link"
        aria-label={[`Profil von ${item.author.displayName}`, ...posted].join(', ')}
        onPress={() => {
          router.push(`/community/person/${item.author.userId}`);
        }}
        {...({ dataSet: { focus: 'inner' } } as object)}
        style={(state) => {
          const { pressed, hovered } = pressState(state);
          return [styles.author, (pressed || hovered === true) && styles.pressed];
        }}
      >
        <Avatar name={item.author.displayName} />
        <View style={styles.flex}>
          <Text style={styles.name}>{item.author.displayName}</Text>
          <Text style={styles.meta}>{posted.join(' · ')}</Text>
        </View>
        <Icon name="forward" color={color.textMuted} size={20} />
      </Pressable>
      <Divider />

      <Pressable
        role="link"
        aria-label={summary}
        onPress={open}
        {...({ dataSet: { focus: 'inner' } } as object)}
        style={(state) => {
          const { pressed, hovered } = pressState(state);
          return [styles.workout, (pressed || hovered === true) && styles.pressed];
        }}
      >
        <View style={styles.titleRow}>
          <Text role="heading" aria-level={2} style={styles.title}>
            {item.name}
          </Text>
          <Icon name="forward" color={color.textMuted} size={20} />
        </View>
        <View style={styles.stats}>
          {stats.map(([label, value]) => (
            <Stat key={label} label={label} value={value} />
          ))}
        </View>
        {record !== null && (
          <View style={styles.record}>
            <Icon name="trophy" color={color.accent} size={20} />
            <Text style={styles.recordText}>{record}</Text>
          </View>
        )}
        {exercises !== null && <Text style={styles.meta}>{exercises}</Text>}
      </Pressable>
      {item.filtered !== undefined && item.visibility !== 'private' && (
        <View style={styles.filtered}>
          <FilterNotice />
        </View>
      )}
      <Divider />

      <View style={styles.actions}>
        <LikeButton
          workoutId={item.id}
          liked={item.likedByMe}
          likes={item.likes}
          onError={onError}
        />
        <Pressable
          role="button"
          aria-label={`Kommentare, ${String(item.comments)}`}
          onPress={open}
          {...({ dataSet: { focus: 'inner' } } as object)}
          style={(state) => {
            const { pressed, hovered } = pressState(state);
            return [styles.action, (pressed || hovered === true) && styles.pressed];
          }}
        >
          <Icon name="comment" color={color.textMuted} size={22} strokeWidth={1.6} />
          <Text style={styles.actionText}>{String(item.comments)}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.flex}>
      <Label>{label}</Label>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space[1] },
  author: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  },
  pressed: { backgroundColor: color.surface2 },
  workout: { gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  name: { ...type.bodyStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  title: { ...type.h3, color: color.textPrimary, flex: 1 },
  stats: { flexDirection: 'row', gap: space[2] },
  filtered: { paddingHorizontal: space[4], paddingBottom: space[3] },
  statValue: { ...type.data, color: color.textPrimary },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    backgroundColor: color.accentSurface,
    borderRadius: radius.sm,
    padding: space[3],
  },
  recordText: { ...type.bodySmall, color: color.textPrimary, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: space[4], paddingHorizontal: space[3] },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: size.target,
    paddingHorizontal: space[2],
    borderRadius: radius.md,
  },
  actionText: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
});
