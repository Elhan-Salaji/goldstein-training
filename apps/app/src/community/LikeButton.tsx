/** Herz mit Zahl. Schaltet sofort um und nimmt das bei einem Fehler zurück. */
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { errorText, network } from '../lib/api.ts';
import { Icon } from '../ui/icons.tsx';
import { pressState } from '../ui/states.ts';
import { color, radius, size, space, type } from '../ui/theme.ts';

export function LikeButton({
  workoutId,
  liked,
  likes,
  label,
  onError,
}: {
  workoutId: string;
  liked: boolean;
  likes: number;
  /** Text neben dem Herz statt der Zahl, z. B. „Gefällt dir und 11 anderen“. */
  label?: (liked: boolean, likes: number) => string;
  onError: (message: string) => void;
}) {
  const [state, setState] = useState({ liked, likes });
  // Eine Anfrage nach der anderen: Sonst zeigt ein Doppelklick etwas anderes als der Server.
  const pending = useRef(false);
  const toggle = () => {
    if (pending.current) return;
    pending.current = true;
    const next = { liked: !state.liked, likes: state.likes + (state.liked ? -1 : 1) };
    const before = state;
    setState(next);
    network(next.liked ? 'PUT' : 'DELETE', `/workouts/${workoutId}/like`)
      .catch((caught: unknown) => {
        setState(before);
        onError(errorText(caught));
      })
      .finally(() => {
        pending.current = false;
      });
  };
  return (
    <Pressable
      role="button"
      aria-pressed={state.liked}
      // aria-pressed kennen iOS und Android nicht.
      accessibilityState={{ selected: state.liked }}
      {...({ dataSet: { focus: 'inner' } } as object)}
      aria-label={`Gefällt mir, ${String(state.likes)}`}
      onPress={toggle}
      style={(interaction) => {
        const { pressed, hovered } = pressState(interaction);
        return [styles.button, (pressed || hovered === true) && styles.pressed];
      }}
    >
      <Icon
        name="heart"
        color={state.liked ? color.accent : color.textMuted}
        size={22}
        filled={state.liked}
        strokeWidth={1.6}
      />
      <Text style={[styles.text, state.liked && styles.liked]}>
        {label === undefined ? String(state.likes) : label(state.liked, state.likes)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: size.target,
    paddingHorizontal: space[2],
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: color.surface2 },
  text: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
  liked: { fontFamily: type.bodySmallStrong.fontFamily, color: color.textPrimary },
});
