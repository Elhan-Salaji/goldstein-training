/** Eine Person in Listen (Suche, Anfragen, Follower, Blockierte), rechts optional Knöpfe. */
import type { Person } from '@gt/contracts';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '../ui/icons.tsx';
import { LinkArea } from '../ui/LinkArea.tsx';
import { color, radius, size, space, type } from '../ui/theme.ts';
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
      <View style={styles.text}>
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
        <LinkArea
          href={`/community/person/${person.userId}`}
          label={`Profil von ${person.displayName}`}
          style={styles.linkSlot}
          contentStyle={styles.main}
        >
          {content}
          <Icon name="forward" color={color.textMuted} size={20} />
        </LinkArea>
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
    gap: space[2],
    paddingVertical: space[2],
    paddingHorizontal: space[4],
  },
  // Gleiche Maße wie `main`: Der Link ist das Element in der Zeile.
  linkSlot: { flex: 1, minWidth: 160, borderRadius: radius.sm },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    flex: 1,
    minHeight: size.target,
    minWidth: 160,
    borderRadius: radius.sm,
  },
  text: { flex: 1, gap: space[1] },
  name: { ...type.bodyStrong, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
