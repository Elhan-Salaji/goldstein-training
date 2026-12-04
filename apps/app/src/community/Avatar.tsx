/** Runder Platzhalter mit Initialen in Gold, wie im Entwurf. */
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../ui/components.tsx';
import { initials } from './format.ts';

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <View
      aria-hidden
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, borderWidth: size > 56 ? 2 : 1 },
      ]}
    >
      <Text style={[styles.text, { fontSize: Math.round(size * 0.35) }]}>{initials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.accent, fontWeight: '700' },
});
