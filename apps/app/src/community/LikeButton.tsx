/** Herz mit Zahl. Schaltet sofort um und nimmt das bei einem Fehler zurück. */
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { errorText, network } from '../lib/api.ts';
import { colors } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';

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
  const toggle = () => {
    const next = { liked: !state.liked, likes: state.likes + (state.liked ? -1 : 1) };
    const before = state;
    setState(next);
    network(next.liked ? 'PUT' : 'DELETE', `/workouts/${workoutId}/like`).catch(
      (caught: unknown) => {
        setState(before);
        onError(errorText(caught));
      },
    );
  };
  const color = state.liked ? colors.accent : colors.muted;
  return (
    <Pressable
      role="button"
      aria-pressed={state.liked}
      aria-label={`Gefällt mir, ${String(state.likes)}`}
      onPress={toggle}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}
    >
      <Icon name="heart" color={color} size={22} filled={state.liked} strokeWidth={1.6} />
      <Text style={[styles.text, { color }]}>
        {label === undefined ? String(state.likes) : label(state.liked, state.likes)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingRight: 8 },
  text: { fontSize: 14 },
});
