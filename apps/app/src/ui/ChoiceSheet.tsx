/**
 * Auswahl von unten mit Abschnitten, einfach oder mehrfach, z. B. Muskeln nach
 * Gruppen beim Anlegen einer Übung (#143). Bei einfacher Auswahl schließt ein
 * Tipp, bei mehrfacher der Button „Fertig“.
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from './components.tsx';
import { Icon } from './icons.tsx';
import { Sheet } from './Sheet.tsx';
import { pressState } from './states.ts';
import { color, radius, size, space, stroke, type } from './theme.ts';

export interface Choice<T> {
  value: T;
  label: string;
  /** Überschrift, unter der die Option steht. Gleiche Abschnitte stehen beieinander. */
  section?: string;
  /** Sichtbar, aber nicht wählbar, z. B. der primäre Muskel bei den weiteren. */
  note?: string;
}

export function ChoiceSheet<T>({
  title,
  visible,
  choices,
  selected,
  multiple = false,
  onSelect,
  onClose,
}: {
  title: string;
  visible: boolean;
  choices: readonly Choice<T>[];
  selected: readonly T[];
  multiple?: boolean;
  /** Bei einfacher Auswahl der gewählte Wert, bei mehrfacher der angetippte. */
  onSelect: (value: T) => void;
  onClose: () => void;
}) {
  const sections: { title: string | undefined; items: Choice<T>[] }[] = [];
  for (const choice of choices) {
    const last = sections.at(-1);
    if (last !== undefined && last.title === choice.section) last.items.push(choice);
    else sections.push({ title: choice.section, items: [choice] });
  }
  return (
    <Sheet visible={visible} title={title} animation="slide" onClose={onClose}>
      <ScrollView style={styles.list}>
        {sections.map((section) => (
          <View key={section.title ?? ''} style={styles.section}>
            {section.title !== undefined && (
              <Text style={styles.sectionTitle}>{section.title}</Text>
            )}
            {section.items.map((choice) => {
              const isSelected = selected.includes(choice.value);
              const disabled = choice.note !== undefined;
              return (
                <Pressable
                  key={`${String(choice.value)}`}
                  role={multiple ? 'checkbox' : 'radio'}
                  aria-checked={isSelected}
                  aria-disabled={disabled}
                  disabled={disabled}
                  onPress={() => {
                    onSelect(choice.value);
                    if (!multiple) onClose();
                  }}
                  {...({ dataSet: { focus: 'inner' } } as object)}
                  style={(state) => {
                    const { pressed, hovered } = pressState(state);
                    return [
                      styles.option,
                      (pressed || hovered === true) && styles.pressed,
                      isSelected && styles.selected,
                    ];
                  }}
                >
                  <Text
                    style={[
                      styles.optionText,
                      isSelected && styles.optionSelected,
                      disabled && styles.optionDisabled,
                    ]}
                  >
                    {choice.label}
                    {choice.note === undefined ? '' : ` (${choice.note})`}
                  </Text>
                  {isSelected && <Icon name="check" color={color.textPrimary} size={20} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
      {multiple && <Button label="Fertig" stretch onPress={onClose} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 0 },
  section: { paddingBottom: space[2] },
  sectionTitle: {
    ...type.overline,
    color: color.textMuted,
    paddingTop: space[3],
    paddingBottom: space[1],
  },
  option: {
    minHeight: size.target,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[2],
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
    borderBottomWidth: stroke.thin,
    borderBottomColor: color.dividerRaised,
  },
  pressed: { backgroundColor: color.background },
  selected: { backgroundColor: color.accentSurface },
  optionText: { ...type.body, color: color.textPrimary, flex: 1 },
  optionSelected: { ...type.bodyStrong },
  optionDisabled: { color: color.textMuted },
});
