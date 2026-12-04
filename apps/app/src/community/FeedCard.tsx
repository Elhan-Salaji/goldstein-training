/**
 * Ein Workout im Feed, Entwurf „Feed A“: Person, Name, Kennzahlen, Rekord,
 * Übungen, Like und Kommentare. Antippen öffnet das Workout.
 */
import type { FeedItem } from '@gt/contracts';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatKg, formatMinutes, formatNumber, formatWhen } from '../lib/format.ts';
import { colors, Label } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { Avatar } from './Avatar.tsx';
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
  const open = () => {
    router.push(`/community/workout/${item.id}`);
  };
  return (
    <View style={styles.card}>
      <Pressable
        role="link"
        aria-label={`Profil von ${item.author.displayName}`}
        onPress={() => {
          router.push(`/community/person/${item.author.userId}`);
        }}
        style={styles.author}
      >
        <Avatar name={item.author.displayName} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={styles.name}>{item.author.displayName}</Text>
          <Text style={styles.meta}>
            {[
              item.author.username === '' ? null : `@${item.author.username}`,
              formatWhen(item.startedAt, now),
              VISIBILITY_SHORT[item.visibility],
            ]
              .filter((part) => part !== null)
              .join(' · ')}
          </Text>
        </View>
      </Pressable>

      <Pressable
        role="link"
        aria-label={`Workout ${item.name} öffnen`}
        onPress={open}
        style={{ gap: 12 }}
      >
        <Text role="heading" aria-level={2} style={styles.title}>
          {item.name}
        </Text>
        <View style={styles.stats}>
          <Stat label="Dauer" value={formatMinutes(item.startedAt, item.endedAt) || '–'} />
          <Stat label="Volumen" value={formatKg(item.volumeKg)} />
          {item.recordCount > 0 ? (
            <Stat label="Rekorde" value={formatNumber(item.recordCount, 0)} accent />
          ) : (
            <Stat label="Sätze" value={formatNumber(item.completedSets, 0)} />
          )}
        </View>
        {item.topRecord !== null && (
          <View style={styles.record}>
            <Icon name="trophy" color={colors.accent} size={22} strokeWidth={1.6} />
            <Text style={styles.recordText}>{formatTopRecord(item.topRecord)}</Text>
          </View>
        )}
        {item.exerciseCount > 0 && (
          <Text style={styles.meta}>{exerciseLine(item.exerciseNames, item.exerciseCount)}</Text>
        )}
      </Pressable>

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
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
        >
          <Icon name="comment" color={colors.muted} size={22} strokeWidth={1.6} />
          <Text style={styles.actionText}>{String(item.comments)}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Stat({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Label>{label}</Label>
      <Text style={[styles.statValue, accent && { color: colors.accent }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  author: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  title: { color: colors.text, fontSize: 19, fontWeight: '700', textTransform: 'uppercase' },
  stats: { flexDirection: 'row', gap: 8 },
  statValue: { color: colors.text, fontSize: 17, fontWeight: '700' },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  recordText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 18 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingRight: 8 },
  actionText: { color: colors.muted, fontSize: 14 },
});
