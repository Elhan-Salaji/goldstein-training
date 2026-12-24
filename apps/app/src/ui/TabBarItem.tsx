/**
 * Reiter der Tab-Leiste: Der aktive hat zusätzlich zur Farbe einen Balken oben
 * und eine fettere Beschriftung.
 */
import { PlatformPressable } from 'expo-router/react-navigation';
import { type ComponentProps, createContext, useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { color, font, space, stroke } from './theme.ts';

const Hover = createContext(false);

export function TabButton({ children, style, ...props }: ComponentProps<typeof PlatformPressable>) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const active = props['aria-selected'] === true;
  return (
    <PlatformPressable
      {...props}
      {...({ dataSet: { focus: 'inner' } } as object)}
      onHoverIn={() => {
        setHovered(true);
      }}
      onHoverOut={() => {
        setHovered(false);
      }}
      onPressIn={(event) => {
        setPressed(true);
        props.onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        props.onPressOut?.(event);
      }}
      style={[style, styles.button, pressed && styles.pressed]}
    >
      {active && <View style={styles.indicator} />}
      <Hover value={hovered}>{children}</Hover>
    </PlatformPressable>
  );
}

export function TabLabel({ title, focused }: { title: string; focused: boolean }) {
  const hovered = useContext(Hover);
  return (
    <Text
      numberOfLines={1}
      // Fünf Reiter: bei größerer Systemschrift sonst abgeschnitten.
      maxFontSizeMultiplier={1.2}
      style={[
        styles.label,
        focused && styles.labelActive,
        !focused && hovered && { color: color.textPrimary },
      ]}
    >
      {title}
    </Text>
  );
}

const styles = StyleSheet.create({
  // Ohne den Seitenabstand der Bibliothek passt „Community“ auch auf 320 px.
  button: { paddingHorizontal: 0 },
  pressed: { backgroundColor: color.surface2 },
  indicator: {
    position: 'absolute',
    top: 0,
    left: space[3],
    right: space[3],
    height: stroke.accentBar,
    backgroundColor: color.accent,
  },
  label: { fontFamily: font.body, fontSize: 11, color: color.textMuted },
  labelActive: { fontFamily: font.bodySemiBold, color: color.accent },
});
