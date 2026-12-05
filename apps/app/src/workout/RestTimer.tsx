/** Pausentimer nach einem abgehakten Satz (Entwurf „Logging (final)“). */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatClock } from '../lib/format.ts';
import { colors, Label } from '../ui/components.tsx';

export interface Rest {
  endsAt: number;
  totalSeconds: number;
}

export function RestTimer({
  rest,
  now,
  onChange,
}: {
  rest: Rest;
  now: number;
  onChange: (rest: Rest | null) => void;
}) {
  const left = Math.max(0, Math.ceil((rest.endsAt - now) / 1000));
  const ratio = rest.totalSeconds === 0 ? 0 : left / rest.totalSeconds;
  const shift = (seconds: number) => {
    onChange({
      endsAt: Math.max(now, rest.endsAt + seconds * 1000),
      totalSeconds: Math.max(1, rest.totalSeconds + seconds),
    });
  };
  return (
    <View role="timer" aria-live="polite" style={styles.bar}>
      <Label accent>{left === 0 ? 'Weiter' : 'Pause'}</Label>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${String(Math.round(ratio * 100))}%` }]} />
      </View>
      <Text style={styles.time}>{formatClock(left)}</Text>
      <SmallButton label="−15" hint="Pause 15 Sekunden kürzer" onPress={() => shift(-15)} />
      <SmallButton label="+15" hint="Pause 15 Sekunden länger" onPress={() => shift(15)} />
      <SmallButton label="✕" hint="Pause beenden" onPress={() => onChange(null)} />
    </View>
  );
}

/**
 * Hinweis unter dem Timer, nur unter Android ohne „Wecker & Erinnerungen“
 * (#122). Liegt die App im Hintergrund, kommt die Mitteilung zum Pausenende
 * sonst womöglich deutlich zu spät.
 */
export function ExactRestHint({ onAllow, onHide }: { onAllow: () => void; onHide: () => void }) {
  return (
    <View style={styles.hint}>
      <Text style={styles.hintText}>
        Liegt die App im Hintergrund, kann die Mitteilung zum Pausenende verspätet kommen.
      </Text>
      <View style={styles.hintActions}>
        <Pressable
          role="button"
          testID="button:Pünktlich erinnern"
          onPress={onAllow}
          style={styles.hintButton}
        >
          <Text style={styles.hintAllow}>Pünktlich erinnern</Text>
        </Pressable>
        <Pressable
          role="button"
          testID="button:Nicht mehr zeigen"
          onPress={onHide}
          style={styles.hintButton}
        >
          <Text style={styles.hintHide}>Nicht mehr zeigen</Text>
        </Pressable>
      </View>
    </View>
  );
}

function SmallButton({
  label,
  hint,
  onPress,
}: {
  label: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Pressable role="button" aria-label={hint} onPress={onPress} style={styles.small}>
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  track: { flex: 1, height: 6, backgroundColor: colors.background },
  fill: { height: 6, backgroundColor: colors.accent },
  time: { color: colors.text, fontSize: 20, fontWeight: '700', minWidth: 52, textAlign: 'right' },
  small: {
    height: 32,
    minWidth: 32,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallText: { color: colors.muted, fontSize: 12 },
  hint: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingBottom: 6, gap: 2 },
  hintText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  hintActions: { flexDirection: 'row', gap: 24 },
  hintButton: { minHeight: 40, justifyContent: 'center' },
  hintAllow: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  hintHide: { color: colors.muted, fontSize: 13 },
});
