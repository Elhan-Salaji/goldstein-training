/**
 * Auswahl von unten mit Abschnitten, einfach oder mehrfach, z. B. Muskeln nach
 * Gruppen beim Anlegen einer Übung (#143). Bei einfacher Auswahl schließt ein
 * Tipp, bei mehrfacher der Button „Fertig“.
 */
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, colors } from './components.tsx';
import { Icon } from './icons.tsx';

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
  const insets = useSafeAreaInsets();
  const sections: { title: string | undefined; items: Choice<T>[] }[] = [];
  for (const choice of choices) {
    const last = sections.at(-1);
    if (last !== undefined && last.title === choice.section) last.items.push(choice);
    else sections.push({ title: choice.section, items: [choice] });
  }
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable aria-label="Schließen" style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <Text role="heading" style={styles.title}>
          {title}
        </Text>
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
                    style={styles.option}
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
                    {isSelected && <Icon name="check" color={colors.accent} size={20} />}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </ScrollView>
        {multiple && <Button label="Fertig" stretch onPress={onClose} />}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 16,
    paddingHorizontal: 16,
    gap: 12,
    maxHeight: '80%',
  },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  list: { flexGrow: 0 },
  section: { paddingBottom: 8 },
  sectionTitle: {
    color: colors.muted,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1.4,
    paddingTop: 10,
    paddingBottom: 4,
  },
  option: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  optionText: { color: colors.text, fontSize: 15, flex: 1 },
  optionSelected: { color: colors.accent, fontWeight: '700' },
  optionDisabled: { color: colors.muted },
});
