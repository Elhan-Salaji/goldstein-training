/** Rückmeldungen: Hinweis, Speicherstand, Leerzustand, Rückfrage, Fortschritt und Abzeichen. */
import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  StyleSheet,
  Text,
  type TextInstance,
  View,
  type ViewInstance,
} from 'react-native';
import MARK from '../../assets/adaptive-icon.png';
import { moveFocus, useAnnounce } from './a11y.ts';
import { Card } from './Card.tsx';
import { Button, ErrorText } from './components.tsx';
import { Icon, type IconName } from './icons.tsx';
import { whenFocusFree } from './overlay.ts';
import { ignoreKeyRepeat, isTextEntry, noteConfirm, pressAllowed } from './press-guard.ts';
import { RevealContext } from './reveal.ts';
import { noticeKind } from './states.ts';
import { color, radius, size, space, stroke, type } from './theme.ts';

const NOTICES = {
  success: { icon: 'check', tone: color.success, fill: color.successSurface, role: 'status' },
  offline: { icon: 'alert', tone: color.warning, fill: color.surface1, role: 'status' },
  error: { icon: 'alert', tone: color.error, fill: color.errorSurface, role: 'alert' },
} as const;

/** Hinweis mit Symbol, Text und Rahmen in der Statusfarbe. */
export function Notice({
  kind,
  children,
  action,
}: {
  kind: keyof typeof NOTICES;
  children: string;
  /** z. B. „Erneut versuchen“ als sekundärer Button. */
  action?: ReactNode;
}) {
  const look = NOTICES[kind];
  useAnnounce(children);
  return (
    <View style={[styles.notice, { borderColor: look.tone, backgroundColor: look.fill }]}>
      <Icon name={look.icon} color={look.tone} size={20} />
      <Text role={look.role} style={styles.noticeText}>
        {children}
      </Text>
      {action}
    </View>
  );
}

/** Fehler oder offline beim Laden bzw. beim Auslöser; ohne Meldung nichts. */
export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  /** Nur, wo die Ladefunktion ohnehin aufrufbar ist. */
  onRetry?: (() => void) | undefined;
}) {
  if (message === '') return null;
  return (
    <Notice
      kind={noticeKind(message)}
      action={
        onRetry === undefined ? undefined : (
          <Button label="Erneut versuchen" variant="secondary" onPress={onRetry} />
        )
      }
    >
      {message}
    </Notice>
  );
}

/** Speicherstand ohne Kasten. */
export function SaveStatus({ saving }: { saving: boolean }) {
  return (
    <View style={styles.saved}>
      {saving ? (
        <ActivityIndicator color={color.textMuted} size="small" aria-hidden />
      ) : (
        <Icon name="check" color={color.success} size={16} />
      )}
      <Text style={styles.savedText} aria-live="polite">
        {saving ? 'Speichert …' : 'Gespeichert'}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon,
  children,
  action,
}: {
  /** `mark`: die Faust mit Hantel aus dem App-Symbol, in ihren Farben. */
  icon: IconName | 'mark';
  children: string;
  /** Höchstens eine Aktion. */
  action?: ReactNode;
}) {
  return (
    <Card style={styles.empty}>
      {icon === 'mark' ? (
        <Image source={MARK} style={styles.mark} alt="" aria-hidden />
      ) : (
        <Icon name={icon} color={color.textMuted} size={32} />
      )}
      <Text style={styles.emptyText}>{children}</Text>
      {/* Eigene Hülle: In der zentrierten Karte bleibt der Button so mittig. */}
      {action !== undefined && <View>{action}</View>}
    </Card>
  );
}

/** Rückfrage vor Löschen, Verwerfen oder Beenden. */
export function ConfirmPanel({
  text,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  error,
  stacked = false,
  children,
}: {
  /** Buttons untereinander, für lange Beschriftungen auf schmalen Bildschirmen. */
  stacked?: boolean;
  /** Zwischen Frage und Buttons, z. B. eine Begründung. */
  children?: ReactNode;
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  error?: string;
}) {
  const panel = useRef<ViewInstance>(null);
  const question = useRef<TextInstance>(null);
  const [shownAt] = useState(() => Date.now());
  // Die Leertaste drückt erst beim Loslassen: Kam sie zu früh herunter, zählt das nicht.
  const earlySpace = useRef(false);
  const reveal = useContext(RevealContext);
  // Die Rückfrage ersetzt ihren Auslöser: Fokus hierher, damit sie angesagt wird.
  useEffect(() => {
    let frame = 0;
    // Aus einem Menü geöffnet, erst wenn das Blatt zu ist.
    const cancel = whenFocusFree(() => {
      frame = requestAnimationFrame(() => {
        moveFocus(question.current);
        reveal?.show(panel.current);
      });
    });
    return () => {
      cancel();
      cancelAnimationFrame(frame);
    };
  }, [reveal]);
  // Im Web bricht Escape ab, den Fokus gibt der Aufrufer an den Auslöser zurück.
  const escape =
    Platform.OS === 'web'
      ? {
          onKeyDownCapture: (event: {
            key: string;
            repeat?: boolean;
            target: unknown;
            preventDefault: () => void;
          }) => {
            if (isTextEntry(event.target)) return;
            ignoreKeyRepeat(event);
            if (event.key === ' ' && event.repeat !== true) {
              earlySpace.current = !pressAllowed(shownAt);
            }
          },
          onPointerDownCapture: () => {
            earlySpace.current = false;
          },
          onKeyDown: (event: { key: string; stopPropagation: () => void }) => {
            if (event.key !== 'Escape' || busy) return;
            event.stopPropagation();
            onCancel();
          },
        }
      : {};
  return (
    <View ref={panel} {...(escape as object)}>
      <Card variant="danger">
        <Text
          ref={question}
          accessible
          {...({ tabIndex: -1 } as object)}
          style={styles.confirmText}
        >
          {text}
        </Text>
        {children}
        <View style={[styles.actions, stacked && styles.actionsStacked]}>
          <Button
            label={confirmLabel}
            variant="danger"
            busy={busy}
            // Nicht `disabled`: Der Button behält Fokus, Aussehen und Ansage.
            onPress={() => {
              if (earlySpace.current) {
                earlySpace.current = false;
                return;
              }
              if (!pressAllowed(shownAt)) return;
              noteConfirm();
              onConfirm();
            }}
          />
          <Button label={cancelLabel} variant="secondary" disabled={busy} onPress={onCancel} />
        </View>
        <ErrorText>{error}</ErrorText>
      </Card>
    </View>
  );
}

/** Balken mit Wert. Der Wert steht zusätzlich als Text daneben. */
export function ProgressBar({
  value,
  max,
  label,
  text,
  muted = false,
  raised = false,
}: {
  value: number;
  max: number;
  /** Zugänglicher Name; ohne ihn ist der Balken reiner Schmuck neben dem Text. */
  label?: string;
  text?: string;
  muted?: boolean;
  raised?: boolean;
}) {
  const ratio = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const a11y =
    label === undefined
      ? { 'aria-hidden': true }
      : {
          role: 'progressbar' as const,
          'aria-label': label,
          'aria-valuenow': value,
          'aria-valuemin': 0,
          'aria-valuemax': max,
        };
  return (
    <View style={styles.progressRow}>
      <View
        {...a11y}
        style={[
          styles.track,
          { borderColor: raised ? color.borderControlRaised : color.borderControl },
        ]}
      >
        <View
          style={[
            styles.fill,
            { width: `${String(Math.round(ratio * 100))}%` },
            muted && styles.fillMuted,
          ]}
        />
      </View>
      {text !== undefined && <Text style={styles.progressText}>{text}</Text>}
    </View>
  );
}

/** Kleines Abzeichen, nie goldgefüllt. */
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: string;
  tone?: 'neutral' | 'record' | 'danger';
}) {
  return (
    <View style={[styles.badge, tone === 'danger' && styles.badgeDanger]}>
      {tone === 'record' && <Icon name="trophy" color={color.accent} size={14} />}
      <Text
        style={[
          styles.badgeText,
          tone === 'record' && { color: color.textPrimary },
          tone === 'danger' && { color: color.error },
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[2],
    padding: space[3],
    borderWidth: stroke.thin,
    borderRadius: radius.sm,
  },
  noticeText: { ...type.bodySmall, color: color.textPrimary, flexGrow: 1, flexBasis: '60%' },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space[1],
  },
  savedText: { ...type.caption, color: color.textMuted },
  empty: { alignItems: 'center', gap: space[3] },
  // Die Datei hat breiten Rand: 96 ergibt eine Marke von rund 48, der Rand wird eingezogen.
  mark: { width: 96, height: 96, marginVertical: -space[5] },
  emptyText: { ...type.body, color: color.textSecondary, textAlign: 'center' },
  confirmText: { ...type.body, color: color.textSecondary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  actionsStacked: { flexDirection: 'column', flexWrap: 'nowrap' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  track: {
    flex: 1,
    height: space[2],
    backgroundColor: color.background,
    borderWidth: stroke.thin,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: color.accent, borderRadius: radius.pill },
  fillMuted: { backgroundColor: color.textMuted },
  progressText: { ...type.caption, color: color.textMuted, fontVariant: ['tabular-nums'] },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    minHeight: size.targetMin,
    paddingVertical: 2,
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
    borderWidth: stroke.thin,
    borderColor: color.borderControl,
  },
  badgeDanger: { borderColor: color.error },
  badgeText: { ...type.captionStrong, color: color.textSecondary },
});
