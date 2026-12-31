/**
 * Titel in der Kopfzeile der Navigation. Er ist die Überschrift der Ansicht,
 * außer die Seite bringt eine eigene mit: dann gibt es nur diese eine.
 */
import { StyleSheet, Text, View } from 'react-native';
import { color, type } from './theme.ts';

export function HeaderTitle({ children }: { children: string }) {
  return (
    <Text role="heading" aria-level={1} numberOfLines={2} style={styles.title}>
      {children}
    </Text>
  );
}

/** Die Seite hat eine eigene Überschrift, der Kopfzeilentitel sagt etwas anderes. */
export const PLAIN_HEADER_TITLE = {
  // Zwei Zeilen: Ein Nutzername mit 30 Zeichen wird sonst bei 320 px gekürzt.
  headerTitle: ({ children }: { children: string }) => (
    <Text numberOfLines={2} style={styles.title}>
      {children}
    </Text>
  ),
};

/** Die Seitenüberschrift lautet gleich: der Titel entfällt in der Kopfzeile. */
// Eine leere Ansicht, nicht null: Sonst schreibt iOS den Titel selbst in die Kopfzeile.
export const NO_HEADER_TITLE = { headerTitle: () => <View /> };

const styles = StyleSheet.create({
  title: { ...type.h3, color: color.textPrimary },
});
