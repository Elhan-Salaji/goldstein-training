/** Rückmeldung an der Stelle der Aktion, z. B. nach „Melden“ oder „Aufheben“. */
import { useContext, useEffect, useRef } from 'react';
import { Platform, View, type ViewInstance } from 'react-native';
import { announce } from '../ui/a11y.ts';
import { Notice } from '../ui/feedback.tsx';
import { whenFocusFree } from '../ui/overlay.ts';
import { RevealContext } from '../ui/reveal.ts';

export function ReportNotice({
  kind,
  text,
  scroll = true,
}: {
  kind: 'success' | 'error';
  text: string;
  /** false: nicht ins Bild rollen, z. B. unter einer Liste, in der weiter getippt wird. */
  scroll?: boolean;
}) {
  const box = useRef<ViewInstance>(null);
  const reveal = useContext(RevealContext);
  useEffect(() => {
    // Im Web liest ein Browser eine neu eingefügte Meldung nicht sicher vor.
    if (Platform.OS === 'web') announce(text);
    let frame = 0;
    // Erst wenn das Blatt mit den Gründen zu ist.
    const cancel = whenFocusFree(() => {
      if (!scroll) return;
      frame = requestAnimationFrame(() => {
        reveal?.show(box.current);
      });
    });
    return () => {
      cancel();
      cancelAnimationFrame(frame);
    };
  }, [reveal, text, scroll]);
  return (
    <View ref={box}>
      <Notice kind={kind}>{text}</Notice>
    </View>
  );
}
