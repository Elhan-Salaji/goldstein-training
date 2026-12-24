/** Runder Platzhalter mit Initialen. */
import { StyleSheet, Text, View } from 'react-native';
import { color, font } from '../ui/theme.ts';
import { initials } from './format.ts';

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <View
      aria-hidden
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.35) }]}>{initials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: color.surface2, alignItems: 'center', justifyContent: 'center' },
  text: { fontFamily: font.bodySemiBold, color: color.textPrimary },
});
