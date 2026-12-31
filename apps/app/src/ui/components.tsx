/**
 * Grundbausteine nach den Design-Vorgaben „Schärfen“: Seite, Überschriften,
 * Buttons, Felder und Chips. Farben und Maße kommen aus ui/theme.ts.
 */
import { type Href, Link } from 'expo-router';
import {
  type ComponentRef,
  type ReactNode,
  type Ref,
  type RefObject,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  type PressableStateCallbackType,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewInstance,
  type TextInstance,
} from 'react-native';
import { pressAllowed } from './press-guard.ts';
import { spaceKey, useAnnounce } from './a11y.ts';
import { Icon, type IconName } from './icons.tsx';
import { longTextProps, longTextStyle } from './long-text.ts';
import { type Reveal, RevealContext, useRevealScope, useRevealTarget } from './reveal.ts';
import { type ButtonVariant, buttonLook, fieldLook, pressState, spinnerColor } from './states.ts';
import { color, layout, radius, size, space, stroke, type } from './theme.ts';

export function Screen({
  children,
  wide = false,
  reveal,
}: {
  children: ReactNode;
  wide?: boolean;
  /** Von `useReveal`, wenn das Formular außerhalb der Seite prüft. */
  reveal?: Reveal;
}) {
  const scope = useRevealScope(reveal);
  return (
    <ScrollView
      ref={scope.scroll}
      keyboardShouldPersistTaps="handled"
      // iOS: Die Tastatur verdeckt sonst den Knopf unter dem Feld.
      automaticallyAdjustKeyboardInsets
      style={styles.screen}
      contentContainerStyle={styles.screenContent}
    >
      <View ref={scope.content} style={[styles.column, wide && styles.columnWide]}>
        <RevealContext.Provider value={scope.reveal}>{children}</RevealContext.Provider>
      </View>
    </ScrollView>
  );
}

/** Zeile aus Buttons oder Chips, die auf schmalen Bildschirmen umbricht. */
export function Row({
  children,
  label,
}: {
  children: ReactNode;
  /** Mit Namen: Gruppe zur Einfachauswahl. */
  label?: string;
}) {
  const group = label === undefined ? {} : { role: 'radiogroup' as const, 'aria-label': label };
  return (
    <View {...group} style={styles.row}>
      {children}
    </View>
  );
}

/** Seitenüberschrift eines Reiters, rechts höchstens eine Symbol-Aktion. */
export function Heading({
  children,
  action,
  ref,
}: {
  children: ReactNode;
  action?: ReactNode;
  /** Für die Überschrift als Fokusziel, z. B. wenn die letzte Zeile gelöscht ist. */
  ref?: Ref<TextInstance>;
}) {
  const title = (
    <Text
      {...(ref === undefined ? {} : { ref, accessible: true, ...({ tabIndex: -1 } as object) })}
      role="heading"
      aria-level={1}
      {...longTextProps}
      style={[styles.heading, longTextStyle]}
    >
      {children}
    </Text>
  );
  if (action === undefined) return title;
  return (
    <View style={styles.headingRow}>
      <View style={styles.flex}>{title}</View>
      {action}
    </View>
  );
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function ErrorText({ children, id }: { children: ReactNode; id?: string }) {
  useAnnounce(children);
  if (children === null || children === undefined || children === '') return null;
  return (
    <View style={styles.errorRow}>
      <Icon name="alert" color={color.error} size={16} />
      <Text role="alert" nativeID={id} style={styles.error}>
        {children}
      </Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  href,
  busy = false,
  disabled = false,
  variant = 'primary',
  stretch = false,
  compact = false,
  icon,
  accessibilityLabel,
  expanded,
  ref,
}: {
  label: string;
  /** Aufklappen: Der Zustand gehört auch zum Button, nicht nur in seinen Namen. */
  expanded?: boolean;
  /** Z. B. damit eine Rückfrage den Fokus zurückgeben kann. */
  ref?: Ref<ViewInstance>;
  busy?: boolean;
  disabled?: boolean;
  variant?: ButtonVariant;
  /** Volle Breite bzw. restlicher Platz in einer Zeile. */
  stretch?: boolean;
  /** 44 statt 52 hoch, auch wenn der Button die volle Breite hat. */
  compact?: boolean;
  icon?: IconName;
  accessibilityLabel?: string;
} & (
  | { onPress: () => void; href?: undefined }
  /** Führt zu einer anderen Seite: im Browser ein echter Link. */
  | { href: Href; onPress?: undefined }
)) {
  const name = accessibilityLabel ?? label;
  const locked = busy || disabled;
  // Stille Buttons sind unterstrichen, außer ein Symbol oder „+“ kennzeichnet sie.
  const underline =
    variant === 'quiet' && icon === undefined && !label.startsWith('+') && !label.endsWith('›');
  const tall = stretch && !compact && variant !== 'quiet';
  const content = (state: PressableStateCallbackType) => {
    const look = buttonLook(variant, { ...pressState(state), disabled });
    return (
      <>
        <View style={[styles.buttonContent, busy && styles.hidden]}>
          {icon !== undefined && <Icon name={icon} color={look.text} size={20} />}
          <Text
            style={[
              variant === 'quiet' ? styles.buttonTextQuiet : styles.buttonText,
              { color: look.text },
              underline && styles.underline,
            ]}
          >
            {label}
          </Text>
        </View>
        {busy && (
          <View style={styles.spinner}>
            <ActivityIndicator color={spinnerColor[variant]} />
          </View>
        )}
      </>
    );
  };
  const appearance = (state: PressableStateCallbackType) => {
    const look = buttonLook(variant, { ...pressState(state), disabled });
    return [
      styles.button,
      tall && styles.buttonTall,
      stretch && styles.buttonStretch,
      { backgroundColor: look.background, borderColor: look.border },
      look.shrink && styles.shrink,
    ];
  };
  if (href !== undefined && !locked) {
    return (
      <Link href={href} push asChild>
        {/* Link reicht keine Stilfunktion durch, deshalb liegt das Aussehen innen. */}
        <Pressable
          aria-label={name}
          testID={`button:${name}`}
          // Slot nimmt kein Style-Array.
          style={StyleSheet.flatten([styles.buttonLink, stretch && styles.buttonStretch])}
        >
          {(state) => (
            <View style={[appearance(state), styles.buttonLinkFill]}>{content(state)}</View>
          )}
        </Pressable>
      </Link>
    );
  }
  return (
    <Pressable
      {...(ref === undefined ? {} : { ref })}
      role="button"
      aria-label={name}
      aria-disabled={locked}
      aria-busy={busy}
      aria-expanded={expanded}
      // Feste Kennung für UI-Tests (Maestro), auch wenn eine Überschrift gleich lautet.
      testID={`button:${name}`}
      disabled={locked}
      onPress={
        variant === 'danger'
          ? () => {
              if (pressAllowed()) onPress?.();
            }
          : onPress
      }
      style={appearance}
    >
      {content}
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

/** Weiterführender Link neben einer Überschrift oder unter Zahlen: Pfeil statt Unterstrich. */
export function MoreLink({ href, children }: { href: Href; children: string }) {
  return (
    <Link href={href} style={[styles.link, styles.moreLink]}>
      {children}
      <Text aria-hidden> ›</Text>
    </Link>
  );
}

/** Höhe eines einzeiligen Felds, zugleich Mindesthöhe mehrzeiliger Felder. */
const FIELD_HEIGHT = size.field;
/** Bis hierhin wächst ein mehrzeiliges Feld mit dem Text, danach scrollt es (#140). */
const MULTILINE_MAX_HEIGHT = 200;

export function Field({
  label,
  error,
  required = false,
  raised = false,
  description,
  hint,
  quietHint = false,
  focusRef,
  ...input
}: TextInputProps & {
  label: string;
  error?: string | undefined;
  /** Erklärung unter dem Feld, mit ihm verknüpft. */
  hint?: string | undefined;
  /** Erklärung klein und leise, damit sie nicht größer wirkt als das, was sie erklärt. */
  quietHint?: boolean;
  /** Um nach einer Aktion in das Feld zurückzukehren. */
  focusRef?: Ref<{ focus: () => void }> | undefined;
  required?: boolean;
  /** Feld auf surface2, z. B. in einer Überlagerung. */
  raised?: boolean;
  /** Anleitung über dem Feld, für Screenreader mit ihm verknüpft. */
  description?: string | undefined;
}) {
  const multiline = input.multiline === true;
  const disabled = input.editable === false;
  const invalid = error !== undefined && error !== '';
  const errorId = useId();
  const descriptionId = useId();
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  useGrowInBrowser(ref, multiline, input.value);
  useRevealTarget(invalid, ref);
  useImperativeHandle(focusRef, () => ({ focus: () => ref.current?.focus() }), []);
  const hintId = useId();
  const describedBy = [
    description === undefined ? '' : descriptionId,
    invalid ? errorId : '',
    hint === undefined ? '' : hintId,
  ]
    .filter((id) => id !== '')
    .join(' ');
  const look = fieldLook({ error: invalid, focused, hovered, disabled, raised });
  // Der breitere Rahmen darf den Text nicht verschieben.
  const extra = look.borderWidth - stroke.thin;
  return (
    <View style={styles.field}>
      {description !== undefined && (
        <Text nativeID={descriptionId} style={[styles.body, styles.muted]}>
          {description}
        </Text>
      )}
      <View style={styles.labelRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {required && <Text style={styles.required}>Pflicht</Text>}
      </View>
      <View
        onPointerEnter={() => {
          setHovered(true);
        }}
        onPointerLeave={() => {
          setHovered(false);
        }}
      >
        <TextInput
          ref={ref}
          aria-label={label}
          testID={`field:${label}`}
          placeholderTextColor={color.textMuted}
          // Eine Textarea im Browser ist ohne Angabe zwei Zeilen hoch.
          {...(multiline && Platform.OS === 'web' ? { rows: 1 } : {})}
          {...ariaForField({ invalid, required, describedBy })}
          accessibilityHint={fieldHint(required, invalid ? error : undefined, description, hint)}
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
          style={[
            styles.input,
            multiline ? styles.inputMultiline : null,
            look,
            { paddingHorizontal: space[3] - extra },
            disabled && styles.muted,
          ]}
        />
      </View>
      <ErrorText id={errorId}>{error}</ErrorText>
      {hint !== undefined && (
        <Text nativeID={hintId} style={quietHint ? styles.quietHint : [styles.body, styles.muted]}>
          {hint}
        </Text>
      )}
    </View>
  );
}

/** Nativ gehören „Pflicht“ und Fehlertext nur über den Hinweis zum Feld. */
export function fieldHint(
  required: boolean,
  error: string | undefined,
  ...texts: (string | undefined)[]
): string | undefined {
  const parts = [required ? 'Pflichtfeld' : undefined, error, ...texts].filter(
    (part) => part !== undefined,
  );
  return parts.length === 0 ? undefined : parts.join('. ');
}

/** Die Zustände eines Felds fehlen in den Typen von React Native, das Web kennt sie. */
function ariaForField({
  invalid,
  required,
  describedBy,
}: {
  invalid: boolean;
  required: boolean;
  describedBy: string;
}): object {
  return {
    'aria-invalid': invalid,
    'aria-required': required,
    ...(describedBy === '' ? {} : { 'aria-describedby': describedBy }),
  };
}

/** Was vom DOM-Element einer Textarea gebraucht wird, ohne die DOM-Typen einzubinden. */
interface GrowingTextarea {
  style: { height: string };
  scrollHeight: number;
  offsetHeight: number;
  clientHeight: number;
}

/**
 * Unter iOS und Android wächst ein mehrzeiliges Feld von selbst mit dem Text.
 * Im Browser bleibt die Textarea so hoch, wie sie ist. Deshalb wird die Höhe
 * dort nach jeder Änderung aus scrollHeight gesetzt, auch nach dem Löschen.
 */
function useGrowInBrowser(
  ref: RefObject<ComponentRef<typeof TextInput> | null>,
  enabled: boolean,
  value: string | undefined,
) {
  useLayoutEffect(() => {
    if (!enabled || Platform.OS !== 'web') return;
    const node = ref.current as unknown as GrowingTextarea | null;
    if (node === null) return;
    node.style.height = 'auto';
    const borders = node.offsetHeight - node.clientHeight;
    const height = Math.min(
      MULTILINE_MAX_HEIGHT,
      Math.max(FIELD_HEIGHT, node.scrollHeight + borders),
    );
    node.style.height = `${String(height)}px`;
  }, [ref, enabled, value]);
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'accent',
  single = false,
  check = true,
  raised = false,
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** „muted“ kennzeichnet die zweitrangige Wahl, z. B. den Hilfsmuskel. */
  tone?: 'accent' | 'muted';
  /** Einfachauswahl (radio) statt Mehrfachauswahl (checkbox). */
  single?: boolean;
  /** Häkchen vor der Auswahl; Zeitraum-Chips kommen ohne aus. */
  check?: boolean;
  /** Chip auf surface2 oder accentSurface. */
  raised?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const primary = selected && tone === 'accent';
  const secondary = selected && tone === 'muted';
  const text = secondary ? `${label} (Hilfsmuskel)` : label;
  return (
    <Pressable
      {...spaceKey(disabled ? () => undefined : onPress)}
      role={single ? 'radio' : 'checkbox'}
      aria-label={accessibilityLabel}
      aria-checked={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={styles.chipTarget}
    >
      {(state) => {
        const { pressed, hovered } = pressState(state);
        const active = !disabled && (pressed || hovered === true);
        const textColor = disabled
          ? color.textMuted
          : selected || active
            ? color.textPrimary
            : color.textSecondary;
        return (
          <View
            style={[
              styles.chip,
              { borderColor: raised ? color.borderControlRaised : color.borderControl },
              active && styles.chipActive,
              primary && {
                backgroundColor: raised ? color.background : color.accentSurface,
                borderColor: color.accent,
              },
              secondary && styles.chipSecondary,
              disabled && { borderColor: color.divider },
            ]}
          >
            {primary && check && <Icon name="check" color={color.textPrimary} size={16} />}
            <Text
              style={[selected ? styles.chipTextSelected : styles.chipText, { color: textColor }]}
            >
              {text}
            </Text>
          </View>
        );
      }}
    </Pressable>
  );
}

/** Chip, der eine Auswahl öffnet, z. B. „Satzart: Normal“. */
export function MenuChip({
  label,
  onPress,
  expanded,
}: {
  label: string;
  onPress: () => void;
  expanded: boolean;
}) {
  return (
    <Pressable
      role="button"
      aria-expanded={expanded}
      testID={`button:${label}`}
      onPress={onPress}
      style={styles.menuChipTarget}
    >
      {(state) => {
        const { pressed, hovered } = pressState(state);
        return (
          <View
            style={[
              styles.chip,
              { borderColor: color.borderControlRaised },
              (pressed || hovered === true) && styles.chipActive,
            ]}
          >
            <Text style={[styles.chipText, { color: color.textPrimary }]}>{label}</Text>
            <Icon name="down" color={color.textMuted} size={16} />
          </View>
        );
      }}
    </Pressable>
  );
}

/** Kleine Überschrift in Großbuchstaben (höchstens drei Wörter), z. B. „Diese Woche“. */
export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.overline}>{children}</Text>;
}

/** Abschnittsüberschrift innerhalb eines Screens. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text role="heading" aria-level={2} style={styles.sectionTitle}>
      {children}
    </Text>
  );
}

/** Abschnitt mit Überschrift: 32 px zum vorigen Block, 8 px zum Inhalt. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  /** Rechts neben der Überschrift, z. B. ein Textlink. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        {/* Passt die Aktion nicht daneben, bricht sie um statt das Wort zu teilen. */}
        <View style={styles.sectionHead}>
          <SectionTitle>{title}</SectionTitle>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator aria-label="Lädt" color={color.accent} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({
  moreLink: { textDecorationLine: 'none' },
  quietHint: { ...type.bodySmall, color: color.textMuted, marginTop: space[1] },
  screen: { flex: 1, backgroundColor: color.background },
  screenContent: { padding: space[4], alignItems: 'center' },
  column: { width: '100%', maxWidth: layout.appColumn, gap: space[4] },
  columnWide: { maxWidth: layout.appColumnWide },
  flex: { flex: 1 },
  sectionHead: { flexGrow: 1, flexShrink: 1 },
  heading: { ...type.h1, color: color.textPrimary, marginBottom: space[2] },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  headingRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space[3] },
  body: { ...type.body, color: color.textSecondary },
  muted: { color: color.textMuted },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1] },
  error: { ...type.bodySmall, color: color.error, flexShrink: 1 },
  button: {
    minHeight: size.buttonCompact,
    minWidth: size.target,
    borderRadius: radius.md,
    borderWidth: stroke.thin,
    paddingVertical: space[2],
    paddingHorizontal: space[4],
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  buttonLink: { alignSelf: 'flex-start', borderRadius: radius.md },
  // Der Link außen bestimmt den Platz, die Fläche innen füllt ihn.
  buttonLinkFill: { alignSelf: 'stretch', flexGrow: 1 },
  buttonTall: { minHeight: size.button },
  buttonStretch: { alignSelf: 'stretch', flexGrow: 1 },
  buttonContent: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  buttonText: { ...type.button, textAlign: 'center', flexShrink: 1 },
  buttonTextQuiet: { ...type.bodySmallStrong, textAlign: 'center', flexShrink: 1 },
  underline: { textDecorationLine: 'underline' },
  shrink: { transform: [{ scale: 0.98 }] },
  hidden: { opacity: 0 },
  spinner: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  link: {
    ...type.bodySmallStrong,
    color: color.accent,
    textDecorationLine: 'underline',
    paddingVertical: space[3],
  },
  field: { gap: space[2] },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  fieldLabel: { ...type.bodySmallStrong, color: color.textSecondary, flexShrink: 1 },
  required: { ...type.caption, color: color.textMuted },
  overline: { ...type.overline, color: color.textMuted },
  section: { gap: space[2], marginTop: space[4] },
  sectionTitle: { ...type.h2, color: color.textPrimary },
  input: {
    // Ohne Zeilenhöhe, sonst sitzt einzeiliger Text unter iOS zu tief.
    fontFamily: type.body.fontFamily,
    fontSize: type.body.fontSize,
    color: color.textPrimary,
    borderRadius: radius.sm,
    minHeight: FIELD_HEIGHT,
  },
  inputMultiline: {
    maxHeight: MULTILINE_MAX_HEIGHT,
    paddingVertical: space[3],
    textAlignVertical: 'top',
  },
  chipTarget: { minHeight: size.target, maxWidth: '100%', justifyContent: 'center' },
  chip: {
    minHeight: size.chip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[1],
    borderWidth: stroke.thin,
    borderRadius: radius.pill,
    paddingHorizontal: space[3],
  },
  chipActive: { backgroundColor: color.surface2 },
  menuChipTarget: { minHeight: size.target, alignSelf: 'flex-start', justifyContent: 'center' },
  chipSecondary: { borderWidth: stroke.strong, borderColor: color.accent },
  chipText: { ...type.bodySmall, flexShrink: 1 },
  chipTextSelected: { ...type.bodySmallStrong, flexShrink: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space[7] },
});
