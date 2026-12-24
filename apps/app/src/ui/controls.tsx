/** Kleine Bedienelemente: Symbolbutton, Zahlenfeld im Satz, Haken, Auswahlfeld und Reiter. */
import { type ComponentRef, type Ref, useId, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewInstance,
} from 'react-native';
import { spaceKey } from './a11y.ts';
import { ErrorText, fieldHint } from './components.tsx';
import { Icon, type IconName } from './icons.tsx';
import { useRevealTarget } from './reveal.ts';
import { type SelectableField, selectUnlessTyped } from './select-on-focus.ts';
import { fieldLook, pressState } from './states.ts';
import { color, radius, size, space, stroke, type } from './theme.ts';

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  bordered = false,
  expanded,
  toggled,
  danger = false,
  ref,
}: {
  ref?: Ref<ViewInstance>;
  icon: IconName;
  /** Zugänglicher Name, Pflicht, weil kein Text sichtbar ist. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  bordered?: boolean;
  expanded?: boolean;
  /** Umschalter: an heißt gefülltes Symbol in Gold. */
  toggled?: boolean;
  /** Entfernen: Symbol in der Fehlerfarbe. */
  danger?: boolean;
}) {
  return (
    <Pressable
      {...(ref === undefined ? {} : { ref })}
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      aria-pressed={toggled}
      // aria-pressed kennen iOS und Android nicht.
      {...(toggled === undefined ? {} : { accessibilityState: { selected: toggled, disabled } })}
      disabled={disabled}
      onPress={onPress}
      style={(state) => {
        const { pressed, hovered } = pressState(state);
        return [
          styles.iconButton,
          bordered && styles.bordered,
          !disabled && (pressed || hovered === true) && styles.pressed,
        ];
      }}
    >
      <Icon
        name={icon}
        color={
          disabled
            ? color.textMuted
            : danger
              ? color.error
              : toggled === true
                ? color.accent
                : color.textPrimary
        }
        filled={toggled === true}
      />
    </Pressable>
  );
}

/** Zahlenfeld in einer Satzzeile. Jedes Feld hat in jedem Zustand einen Rahmen. */
export function SetCell({
  invalid = false,
  raised = false,
  done = false,
  style,
  ...input
}: TextInputProps & {
  invalid?: boolean;
  /** In der aktiven Zeile (accentSurface). */
  raised?: boolean;
  done?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const disabled = input.editable === false;
  const ref = useRef<ComponentRef<typeof TextInput>>(null);
  useRevealTarget(invalid, ref);
  return (
    <View
      style={styles.cellBox}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      <TextInput
        ref={ref}
        placeholderTextColor={color.textMuted}
        // Im Web übernimmt das `selectUnlessTyped`, damit keine Ziffer verloren geht.
        selectTextOnFocus={Platform.OS !== 'web'}
        {...({ 'aria-invalid': invalid } as object)}
        {...input}
        onFocus={(event) => {
          setFocused(true);
          if (Platform.OS === 'web') {
            selectUnlessTyped(event.target as unknown as SelectableField);
          }
          input.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          input.onBlur?.(event);
        }}
        style={[
          styles.cell,
          fieldLook({ error: invalid, focused, hovered, disabled, raised }),
          done && styles.cellDone,
          disabled && styles.cellDisabled,
          style,
        ]}
      />
    </View>
  );
}

/**
 * Satzhaken (32 px, Trefferfläche 44) oder Checkbox mit Text (20 px, die ganze
 * Zeile ist Trefferfläche). Offen ist der Kasten leer.
 */
export function CheckToggle({
  checked,
  onPress,
  label,
  text,
  busy = false,
  disabled = false,
  invalid = false,
  raised = false,
}: {
  checked: boolean;
  onPress: () => void;
  /** Zugänglicher Name. */
  label: string;
  /** Sichtbarer Text: macht aus dem Haken eine Checkbox-Zeile. */
  text?: string;
  busy?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  raised?: boolean;
}) {
  const row = text !== undefined;
  return (
    <Pressable
      {...spaceKey(disabled || busy ? () => undefined : onPress)}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || busy}
      aria-busy={busy}
      disabled={disabled || busy}
      onPress={onPress}
      style={row ? styles.checkRow : styles.checkTarget}
    >
      {(state) => {
        const { pressed, hovered } = pressState(state);
        const filled = checked && !busy;
        return (
          <>
            <View
              style={[
                styles.box,
                row ? styles.boxSmall : styles.boxLarge,
                { borderColor: raised ? color.borderControlRaised : color.borderControl },
                !filled && !disabled && (pressed || hovered === true) && styles.pressed,
                filled && styles.boxChecked,
                disabled && styles.boxDisabled,
                disabled && checked && styles.boxDisabledChecked,
                invalid && styles.boxInvalid,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={color.accent} size="small" />
              ) : (
                checked && (
                  <Icon
                    name="check"
                    color={disabled ? color.textMuted : color.onAccent}
                    size={row ? 14 : 20}
                    strokeWidth={2.6}
                  />
                )
              )}
            </View>
            {row && <Text style={styles.checkText}>{text}</Text>}
          </>
        );
      }}
    </Pressable>
  );
}

/** Auswahlfeld, das eine Überlagerung öffnet. */
export function SelectRow({
  label,
  value,
  onPress,
  error,
  required = false,
  disabled = false,
  placeholder = 'Wählen',
}: {
  label: string;
  value: string | undefined;
  /** Sichtbar, solange nichts gewählt ist. */
  placeholder?: string;
  onPress: () => void;
  error?: string | undefined;
  required?: boolean;
  disabled?: boolean;
}) {
  const invalid = error !== undefined && error !== '';
  const ref = useRef<ViewInstance>(null);
  useRevealTarget(invalid, ref);
  const requiredId = useId();
  const errorId = useId();
  const describedBy = [required ? requiredId : '', invalid ? errorId : ''].join(' ').trim();
  return (
    <View style={styles.select}>
      <View style={styles.selectLabel}>
        <Text style={styles.label}>{label}</Text>
        {required && (
          <Text nativeID={requiredId} style={styles.required}>
            Pflicht
          </Text>
        )}
      </View>
      <Pressable
        ref={ref}
        accessibilityHint={fieldHint(required, invalid ? error : undefined)}
        {...({
          'aria-required': required,
          'aria-invalid': invalid,
          ...(describedBy === '' ? {} : { 'aria-describedby': describedBy }),
        } as object)}
        role="button"
        aria-label={`${label}: ${value ?? placeholder}`}
        aria-disabled={disabled}
        disabled={disabled}
        onPress={onPress}
        style={(state) => {
          const { pressed, hovered } = pressState(state);
          return [
            styles.selectField,
            fieldLook({ error: invalid, hovered: hovered === true, disabled }),
            pressed && styles.pressed,
          ];
        }}
      >
        <Text style={[styles.selectValue, (value === undefined || disabled) && styles.placeholder]}>
          {value ?? placeholder}
        </Text>
        <Icon name="forward" color={color.textMuted} size={20} />
      </Pressable>
      <ErrorText id={errorId}>{error}</ErrorText>
    </View>
  );
}

/** Ansichts-Reiter innerhalb einer Seite. */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Name der Reiterleiste. */
  label: string;
}) {
  return (
    <View role="tablist" aria-label={label} style={styles.tabs}>
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            {...spaceKey(() => {
              onChange(tab.value);
            })}
            role="tab"
            aria-selected={active}
            onPress={() => {
              onChange(tab.value);
            }}
            {...({ dataSet: { focus: 'inner' } } as object)}
            style={(state) => {
              const { pressed, hovered } = pressState(state);
              return [styles.tab, (pressed || hovered === true) && styles.pressed];
            }}
          >
            <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
            {active && <View style={styles.tabBar} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: size.target,
    height: size.target,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bordered: { borderWidth: stroke.thin, borderColor: color.borderControl },
  pressed: { backgroundColor: color.surface2 },
  cellBox: { flex: 1, minWidth: 0 },
  cell: {
    ...type.data,
    width: '100%',
    minHeight: size.cell,
    borderRadius: radius.sm,
    paddingHorizontal: space[1],
    // Die Zeilenhöhe verschiebt den Text in einzeiligen Feldern unter iOS.
    lineHeight: undefined,
    color: color.textPrimary,
    textAlign: 'center',
  },
  cellDone: { color: color.textSecondary },
  cellDisabled: { color: color.textMuted },
  checkTarget: {
    width: size.target,
    height: size.target,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRow: { minHeight: size.target, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  box: { borderWidth: stroke.thin, alignItems: 'center', justifyContent: 'center' },
  boxLarge: { width: 32, height: 32, borderRadius: radius.sm },
  boxSmall: { width: size.checkbox, height: size.checkbox, borderRadius: radius.xs },
  boxChecked: { backgroundColor: color.accent, borderColor: color.accent },
  boxDisabled: { borderColor: color.divider },
  boxDisabledChecked: { backgroundColor: color.surface2 },
  boxInvalid: { borderWidth: stroke.strong, borderColor: color.error },
  checkText: { ...type.body, color: color.textPrimary, flexShrink: 1 },
  select: { gap: space[2] },
  selectLabel: { flexDirection: 'row', justifyContent: 'space-between', gap: space[2] },
  label: { ...type.bodySmallStrong, color: color.textSecondary, flexShrink: 1 },
  required: { ...type.caption, color: color.textMuted },
  selectField: {
    minHeight: size.field,
    borderRadius: radius.sm,
    paddingHorizontal: space[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  selectValue: { ...type.body, color: color.textPrimary, flex: 1 },
  placeholder: { color: color.textMuted },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.divider,
  },
  tab: { flex: 1, minHeight: size.field, alignItems: 'center', justifyContent: 'center' },
  tabText: { ...type.bodySmall, color: color.textMuted },
  tabTextActive: { ...type.bodySmallStrong, color: color.textPrimary },
  tabBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: stroke.accentBar,
    backgroundColor: color.accent,
  },
});
