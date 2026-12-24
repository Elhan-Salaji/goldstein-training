/** Pausentimer nach einem abgehakten Satz (Entwurf „Logging (final)“). */
import { useAnnounce } from '../ui/a11y.ts';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatClock } from '../lib/format.ts';
import { Button, Label } from '../ui/components.tsx';
import { IconButton } from '../ui/controls.tsx';
import { ProgressBar } from '../ui/feedback.tsx';
import { pressState } from '../ui/states.ts';
import { color, radius, size, space, stroke, type } from '../ui/theme.ts';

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
  // aria-live sagt iOS nichts, deshalb dort zusätzlich ansagen. Android hätte sonst zwei Ansagen.
  useAnnounce(left === 0 && Platform.OS === 'ios' ? 'Pause vorbei. Weiter.' : '');
  const shift = (seconds: number) => {
    onChange({
      endsAt: Math.max(now, rest.endsAt + seconds * 1000),
      totalSeconds: Math.max(1, rest.totalSeconds + seconds),
    });
  };
  return (
    <View role="timer" style={styles.bar}>
      <View style={styles.row}>
        {/* Angesagt wird nur der Wechsel zwischen Pause und Weiter, nicht jede Sekunde. */}
        <View style={styles.label} aria-live="polite">
          <Label>{left === 0 ? 'Weiter' : 'Pause'}</Label>
        </View>
        <Text style={styles.time}>{formatClock(left)}</Text>
        <SmallButton label="−15" hint="Pause 15 Sekunden kürzer" onPress={() => shift(-15)} />
        <SmallButton label="+15" hint="Pause 15 Sekunden länger" onPress={() => shift(15)} />
        <IconButton icon="close" label="Pause beenden" bordered onPress={() => onChange(null)} />
      </View>
      <ProgressBar value={left} max={rest.totalSeconds} />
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
        <Button label="Pünktlich erinnern" variant="secondary" onPress={onAllow} />
        <Button label="Nicht mehr zeigen" variant="quiet" onPress={onHide} />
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
    <Pressable
      role="button"
      // Der Name beginnt mit dem sichtbaren Text, für die Sprachsteuerung.
      aria-label={`${label}, ${hint}`}
      onPress={onPress}
      style={(state) => {
        const { pressed, hovered } = pressState(state);
        return [styles.small, (pressed || hovered === true) && styles.pressed];
      }}
    >
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.surface1,
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.borderSubtle,
    paddingVertical: space[2],
    paddingHorizontal: space[4],
    gap: space[2],
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  label: { flex: 1 },
  time: { ...type.dataLarge, color: color.textPrimary, marginRight: space[2] },
  small: {
    minHeight: size.target,
    minWidth: size.target,
    borderRadius: radius.md,
    borderWidth: stroke.thin,
    borderColor: color.borderControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: color.surface2 },
  smallText: { ...type.data, color: color.textPrimary },
  hint: {
    backgroundColor: color.surface1,
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.borderSubtle,
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    gap: space[2],
  },
  hintText: { ...type.bodySmall, color: color.textSecondary },
  hintActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[4] },
});
