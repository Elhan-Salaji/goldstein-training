/**
 * Grundbausteine im Stil von goldsteinpt.de: dunkler Grund, Gold als Akzent,
 * abgerundete Buttons in Großbuchstaben.
 */
import { palette } from '@gt/design-tokens';
import { type Href, Link } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

export const colors = {
  background: palette.carbon,
  surface: palette.graphite,
  text: palette.white,
  muted: palette.silver,
  accent: palette.gold,
  border: palette.graphite,
  danger: '#ff6b6b',
};

/** Eckenradien: Buttons abgerundet, Haken und Abzeichen etwas weniger, Chips als Pille (#139). */
export const corner = { button: 10, check: 8, badge: 6, pill: 999 } as const;

export function Screen({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
    >
      <View style={[styles.column, wide && styles.columnWide]}>{children}</View>
    </ScrollView>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text role="heading" style={styles.heading}>
      {children}
    </Text>
  );
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <Text role="alert" style={styles.error}>
      {children}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  busy = false,
  variant = 'primary',
  stretch = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'quiet';
  /** Volle Breite bzw. restlicher Platz in einer Zeile. */
  stretch?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      role="button"
      aria-label={accessibilityLabel}
      // Feste Kennung für UI-Tests (Maestro), auch wenn eine Überschrift gleich lautet.
      testID={`button:${accessibilityLabel ?? label}`}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        stretch && styles.buttonStretch,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        variant === 'quiet' && styles.buttonQuiet,
        (pressed || busy) && styles.buttonPressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'primary' ? colors.background : colors.text} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'secondary' && styles.buttonTextSecondary,
            variant === 'danger' && styles.buttonTextDanger,
            variant === 'quiet' && styles.buttonTextQuiet,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Textlink innerhalb der App, z. B. „Passwort vergessen?“. */
export function TextLink({ href, children }: { href: Href; children: ReactNode }) {
  return (
    <Link href={href} style={styles.link}>
      {children}
    </Link>
  );
}

export function Field({
  label,
  error,
  ...input
}: TextInputProps & { label: string; error?: string | undefined }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        aria-label={label}
        testID={`field:${label}`}
        placeholderTextColor={colors.muted}
        style={[styles.input, input.multiline === true && styles.inputMultiline]}
        {...input}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'accent',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  tone?: 'accent' | 'muted';
}) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={selected}
      onPress={onPress}
      style={[
        styles.chip,
        selected && (tone === 'accent' ? styles.chipSelected : styles.chipSecondary),
      ]}
    >
      <Text style={[styles.chipText, selected && tone === 'accent' && styles.chipTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Kleine Überschrift in Großbuchstaben, z. B. „Diese Woche“. */
export function Label({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return <Text style={[styles.label, accent && styles.labelAccent]}>{children}</Text>;
}

/** Abschnittsüberschrift innerhalb eines Screens. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text role="heading" aria-level={2} style={styles.sectionTitle}>
      {children}
    </Text>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accent} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: { padding: 16, alignItems: 'center' },
  column: { width: '100%', maxWidth: 480, gap: 16 },
  columnWide: { maxWidth: 1100 },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  body: { color: colors.text, fontSize: 15, lineHeight: 24 },
  muted: { color: colors.muted },
  error: { color: colors.danger, fontSize: 14 },
  button: {
    backgroundColor: colors.accent,
    borderRadius: corner.button,
    paddingVertical: 14,
    paddingHorizontal: 28,
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  buttonStretch: { alignSelf: 'stretch', flexGrow: 1, justifyContent: 'center' },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.accent },
  buttonQuiet: { backgroundColor: colors.surface },
  buttonPressed: { opacity: 0.7 },
  // Dunkle Schrift auf Gold (Entwürfe, Kontrast 8,6:1 statt 2,1:1 mit Weiß).
  buttonText: {
    color: colors.background,
    fontSize: 16,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  buttonTextQuiet: { color: colors.text, fontWeight: '400' },
  buttonTextSecondary: { color: colors.accent, fontWeight: '400' },
  buttonDanger: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.danger },
  buttonTextDanger: { color: colors.danger, fontWeight: '400' },
  link: { color: colors.accent, fontSize: 15, paddingVertical: 6 },
  field: { gap: 6 },
  label: { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1.4 },
  labelAccent: { color: colors.accent },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  input: {
    color: colors.text,
    backgroundColor: 'rgba(37, 41, 43, 0.5)',
    borderWidth: 1,
    borderColor: colors.border,
    height: 45,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  inputMultiline: { height: 140, paddingVertical: 10, textAlignVertical: 'top' },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: corner.pill,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipSecondary: { borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 13 },
  chipTextSelected: { color: colors.background, fontWeight: '700' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
});
