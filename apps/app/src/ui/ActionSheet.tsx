/** Auswahl von unten: Titel, Aktionen, Abbrechen. Für „…“-Menüs in Listen. */
import { Fragment, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { spaceKey } from './a11y.ts';
import { Button } from './components.tsx';
import { Icon } from './icons.tsx';
import { Sheet } from './Sheet.tsx';
import { pressState } from './states.ts';
import { color, radius, space, stroke, type } from './theme.ts';

export interface SheetAction {
  label: string;
  onPress: () => void;
  danger?: boolean;
  /** Aktueller Zustand, z. B. der Ordner, in dem die Routine liegt. */
  selected?: boolean;
}

export function ActionSheet({
  title,
  actions,
  onClose,
  children,
}: {
  /** null: geschlossen. */
  title: string | null;
  actions: readonly SheetAction[];
  onClose: () => void;
  /** Zweiter Schritt im selben Blatt, ersetzt Aktionen und „Abbrechen“. */
  children?: ReactNode;
}) {
  return (
    <Sheet visible={title !== null} title={title} animation="fade" onClose={onClose}>
      {children ?? (
        <>
          <ScrollView
            style={styles.list}
            {...(actions.some((action) => action.selected !== undefined)
              ? { role: 'radiogroup' as const, 'aria-label': title ?? undefined }
              : {})}
          >
            {actions.map((action, index) => {
              const choice = action.selected !== undefined;
              return (
                <Fragment key={action.label}>
                  {index > 0 && <View style={styles.divider} />}
                  <Pressable
                    {...(choice
                      ? spaceKey(() => {
                          onClose();
                          action.onPress();
                        })
                      : {})}
                    role={choice ? 'radio' : 'button'}
                    aria-checked={choice ? action.selected : undefined}
                    onPress={() => {
                      onClose();
                      action.onPress();
                    }}
                    {...({ dataSet: { focus: 'inner' } } as object)}
                    style={(state) => {
                      const { pressed, hovered } = pressState(state);
                      return [
                        styles.action,
                        (pressed || hovered === true) && styles.pressed,
                        action.selected === true && styles.selected,
                      ];
                    }}
                  >
                    {action.danger === true && <Icon name="alert" color={color.error} size={20} />}
                    <Text
                      style={[
                        styles.actionText,
                        action.danger === true && { color: color.error },
                        action.selected === true && styles.selectedText,
                      ]}
                    >
                      {action.label}
                    </Text>
                    {action.selected === true && (
                      <Icon name="check" color={color.textPrimary} size={20} />
                    )}
                  </Pressable>
                </Fragment>
              );
            })}
          </ScrollView>
          <Button label="Abbrechen" variant="secondary" stretch compact onPress={onClose} />
        </>
      )}
    </Sheet>
  );
}

/** Höhe einer Zeile in Überlagerungen. */
const ROW = 52;

const styles = StyleSheet.create({
  list: { flexGrow: 0 },
  divider: { height: stroke.thin, backgroundColor: color.dividerRaised },
  action: {
    minHeight: ROW,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[2],
    borderRadius: radius.sm,
  },
  pressed: { backgroundColor: color.background },
  selected: { backgroundColor: color.accentSurface },
  actionText: { ...type.body, color: color.textPrimary, flex: 1 },
  selectedText: { ...type.bodyStrong },
});
