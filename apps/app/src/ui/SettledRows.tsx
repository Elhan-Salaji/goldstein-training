/**
 * Listen, aus denen eine Aktion Zeilen entfernt: Die nächste rückt unter den Finger.
 * Kurz danach nimmt die Liste nichts an, auch keinen Link, und jeder weitere Tipp
 * startet die Wartezeit neu (siehe press-guard.ts).
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, type StyleProp, View, type ViewInstance, type ViewStyle } from 'react-native';
import { noteConfirm, pressAllowed } from './press-guard.ts';

interface Clickable {
  addEventListener: (type: 'click', listener: (event: Event) => void, capture: true) => void;
  removeEventListener: (type: 'click', listener: (event: Event) => void, capture: true) => void;
}

export function SettledRows({
  count,
  style,
  children,
}: {
  /** Zahl der Zeilen, `undefined` solange geladen wird. */
  count: number | undefined;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const rows = useRef<ViewInstance>(null);
  const previous = useRef(count);
  // Vor dem nächsten Ereignis: Die Wartezeit beginnt, sobald die Zeile weg ist.
  useLayoutEffect(() => {
    if (count === undefined) return;
    if (previous.current !== undefined && count < previous.current) noteConfirm();
    previous.current = count;
  }, [count]);

  // React Native Web reicht `onClickCapture` nicht weiter, deshalb direkt am Element.
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const element = rows.current as unknown as Clickable | null;
    const swallow = (event: Event) => {
      if (pressAllowed()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    element?.addEventListener('click', swallow, true);
    return () => {
      element?.removeEventListener('click', swallow, true);
    };
  }, []);

  return (
    <View
      ref={rows}
      style={style}
      {...(Platform.OS === 'web'
        ? {}
        : { onStartShouldSetResponderCapture: () => !pressAllowed() })}
    >
      {children}
    </View>
  );
}
