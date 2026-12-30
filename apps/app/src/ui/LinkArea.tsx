/**
 * Antippbare Fläche, die zu einer anderen Seite führt: im Browser ein echtes
 * `<a href>` (Tastatur, neuer Tab, Statuszeile), nativ wie ein Push. Ein
 * `role="link"` ohne `href` ruft React Native Web per Tastatur nicht auf.
 */
import { type Href, Link } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { pressState } from './states.ts';
import { color } from './theme.ts';

export function LinkArea({
  href,
  label,
  style,
  contentStyle,
  children,
}: {
  href: Href;
  /** Ersetzt für Screenreader den Inhalt. */
  label: string;
  /** Platz der Fläche in ihrer Umgebung und Form des Fokusrings. */
  style?: StyleProp<ViewStyle>;
  /** Anordnung des Inhalts, hier liegt auch die Hervorhebung beim Antippen. */
  contentStyle: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Link href={href} push asChild>
      {/* Link reicht keine Stilfunktion durch, deshalb liegt das Aussehen innen. */}
      <Pressable aria-label={label} style={style} {...({ dataSet: { focus: 'inner' } } as object)}>
        {(state) => {
          const { pressed, hovered } = pressState(state);
          return (
            <View style={[contentStyle, (pressed || hovered === true) && styles.pressed]}>
              {children}
            </View>
          );
        }}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: color.surface2 },
});
