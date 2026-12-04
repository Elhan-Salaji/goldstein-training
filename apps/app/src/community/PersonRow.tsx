/** Eine Person in Listen (Suche, Anfragen, Follower, Blockierte), rechts optional Knöpfe. */
import type { Person } from '@gt/contracts';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../ui/components.tsx';
import { Avatar } from './Avatar.tsx';

export function PersonRow({
  person,
  meta,
  children,
  link = true,
}: {
  person: Person;
  /** Zweite Zeile, sonst der Nutzername. */
  meta?: string;
  /** Knöpfe rechts. */
  children?: ReactNode;
  /** Antippen öffnet das Profil. */
  link?: boolean;
}) {
  const content = (
    <>
      <Avatar name={person.displayName} size={36} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.name}>{person.displayName}</Text>
        <Text style={styles.meta}>
          {meta ?? (person.username === '' ? '' : `@${person.username}`)}
        </Text>
      </View>
    </>
  );
  return (
    <View style={styles.row}>
      {link ? (
        <Pressable
          role="link"
          aria-label={`Profil von ${person.displayName}`}
          onPress={() => {
            router.push(`/community/person/${person.userId}`);
          }}
          style={styles.main}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.main}>{content}</View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minHeight: 44,
    minWidth: 160,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
});
