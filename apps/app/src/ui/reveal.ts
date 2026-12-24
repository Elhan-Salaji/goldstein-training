/**
 * Nach einer fehlgeschlagenen Prüfung bekommt das erste fehlerhafte Feld den
 * Fokus und rückt ins Bild. Felder melden sich an, solange sie einen Fehler
 * zeigen; `request` wirkt erst nach dem nächsten Rendern, wenn die neuen
 * Meldungen stehen. Die Prüfungen selbst bleiben bei den Formularen.
 */
import { createContext, type RefObject, useContext, useEffect, useRef, useState } from 'react';
import { Platform, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { type Box, topmost } from './reveal-order.ts';
import { space } from './theme.ts';

interface Target {
  node: () => unknown;
  focus: () => void;
}

export interface Reveal {
  /** Zusammen mit dem Setzen der Fehler aufrufen. */
  request: () => void;
  targets: Set<Target>;
  /** Die Ansicht, die nach dem Rendern den Fehler zeigt. */
  listener: (() => void) | null;
  /** Ein eben erschienenes Element ins Bild rollen, z. B. eine Rückfrage. */
  show: (node: unknown) => void;
}

function createReveal(): Reveal {
  const reveal: Reveal = {
    targets: new Set(),
    listener: null,
    show: (node) => {
      if (Platform.OS === 'web') {
        (node as { scrollIntoView?: (options: object) => void } | null)?.scrollIntoView?.({
          block: 'nearest',
        });
      }
    },
    request: () => reveal.listener?.(),
  };
  return reveal;
}

export const RevealContext = createContext<Reveal | null>(null);

/** Für Formulare, die ihre Seite (`Screen`) selbst rendern. */
export function useReveal(): Reveal {
  const [reveal] = useState(createReveal);
  return reveal;
}

/** Für Formulare innerhalb einer Seite. */
export function useRequestReveal(): () => void {
  const reveal = useContext(RevealContext);
  return () => reveal?.request();
}

/** Meldet ein Element an, solange es einen Fehler zeigt. */
export function useRevealTarget(
  invalid: boolean,
  node: RefObject<unknown>,
  focusable = true,
): void {
  const reveal = useContext(RevealContext);
  useEffect(() => {
    if (!invalid || reveal === null) return;
    const target: Target = {
      node: () => node.current,
      focus: () => {
        if (focusable) (node.current as { focus?: () => void } | null)?.focus?.();
      },
    };
    reveal.targets.add(target);
    return () => {
      reveal.targets.delete(target);
    };
  }, [invalid, reveal, node, focusable]);
}

const measure = (target: Target): Promise<Box<Target>> =>
  new Promise((resolve) => {
    const node = target.node() as ViewInstance | null;
    if (node === null) {
      resolve({ item: target, y: 0, width: 0, height: 0 });
      return;
    }
    node.measureInWindow((_x, y, width, height) => {
      resolve({ item: target, y, width, height });
    });
  });

function scrollTo(
  target: Target,
  scroll: ScrollViewInstance | null,
  content: ViewInstance | null,
): void {
  const node = target.node();
  if (node === null) return;
  if (Platform.OS === 'web') {
    (node as { scrollIntoView: (options: object) => void }).scrollIntoView({ block: 'center' });
    return;
  }
  if (scroll === null || content === null) return;
  // Oben im Bild verdeckt die Tastatur das Feld nicht.
  (node as ViewInstance).measureLayout(content, (_x, y) => {
    scroll.scrollTo({ y: Math.max(0, y - space[7]), animated: true });
  });
}

/** Gehört in die Ansicht mit der ScrollView. */
export function useRevealScope(own: Reveal | undefined) {
  const fallback = useReveal();
  const reveal = own ?? fallback;
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  const [requests, setRequests] = useState(0);

  useEffect(() => {
    const listener = () => {
      setRequests((count) => count + 1);
    };
    reveal.listener = listener;
    return () => {
      if (reveal.listener === listener) reveal.listener = null;
    };
  }, [reveal]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    reveal.show = (node) => {
      scrollTo({ node: () => node, focus: () => undefined }, scroll.current, content.current);
    };
  }, [reveal]);

  // Läuft nach den Effekten der Felder, die sich in demselben Rendern anmelden.
  useEffect(() => {
    if (requests === 0) return;
    void Promise.all([...reveal.targets].map(measure)).then((boxes) => {
      const first = topmost(boxes);
      if (first === undefined) return;
      first.focus();
      scrollTo(first, scroll.current, content.current);
    });
  }, [requests, reveal]);

  return { reveal, scroll, content };
}
