/**
 * Routine bearbeiten: Name, Notiz, Übungen mit Zielwerten, Pausen und
 * Supersätzen. Speichern übernimmt der Screen (neu oder vorhanden).
 */
import type { FieldError } from '../lib/api.ts';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useState } from 'react';
import { ExercisePicker } from '../exercises/ExercisePicker.tsx';
import { ExerciseThumb } from '../exercises/ExerciseSearch.tsx';
import { Card, Divider } from '../ui/Card.tsx';
import { Button, ErrorText, Field, Label } from '../ui/components.tsx';
import { IconButton, SetCell } from '../ui/controls.tsx';
import { EmptyState } from '../ui/feedback.tsx';
import { Icon } from '../ui/icons.tsx';
import { pressState } from '../ui/states.ts';
import { color, layout, radius, size, space, stroke, type } from '../ui/theme.ts';
import { metricLabel, type MetricsByType } from '../workout/draft.ts';
import {
  addExercise,
  addSet,
  cycleSetType,
  type FormExercise,
  moveExercise,
  removeExercise,
  type RoutineForm,
  toggleSuperset,
  updateExercise,
} from './form.ts';

const SET_TYPE_SHORT = { warmup: 'A', drop: 'D', failure: 'V' } as const;
const SET_TYPE_NAMES = {
  warmup: 'Aufwärmsatz',
  normal: 'Satz',
  drop: 'Dropsatz',
  failure: 'Satz bis zum Versagen',
} as const;

export function RoutineEditor({
  form,
  byType,
  errors,
  onChange,
  exerciseScope = 'all',
}: {
  form: RoutineForm;
  byType: MetricsByType;
  errors: FieldError[];
  onChange: (form: RoutineForm) => void;
  /**
   * Trainer planen nur mit gemeinsamen Übungen. Eigene Übungen des Trainers
   * sieht der Kunde nicht, die API würde sie ablehnen.
   */
  exerciseScope?: 'all' | 'global';
}) {
  const [picking, setPicking] = useState(false);
  const errorFor = (field: string) => errors.find((error) => error.field === field)?.message;

  return (
    <View style={styles.editor}>
      <Card style={styles.fields}>
        <Field
          label="Name"
          required
          value={form.name}
          onChangeText={(name) => {
            onChange({ ...form, name });
          }}
          placeholder="z. B. Oberkörper Push"
          error={errorFor('name')}
        />
        <Field
          label="Notiz (optional)"
          value={form.notes}
          onChangeText={(notes) => {
            onChange({ ...form, notes });
          }}
          multiline
        />
      </Card>
      {form.exercises.length === 0 ? (
        <EmptyState icon="exercises">Noch keine Übung. Füge unten die erste hinzu.</EmptyState>
      ) : (
        <Text style={styles.legend}>A Aufwärmen · D Drop · V Versagen, antippen zum Wechseln</Text>
      )}
      {form.exercises.map((exercise, index) => (
        <View key={exercise.key} style={styles.group}>
          <ExerciseCard
            exercise={exercise}
            index={index}
            count={form.exercises.length}
            byType={byType}
            errorFor={errorFor}
            onChange={(change) => {
              onChange(updateExercise(form, index, change));
            }}
            onMove={(direction) => {
              onChange(moveExercise(form, index, direction));
            }}
            onRemove={() => {
              onChange(removeExercise(form, index));
            }}
          />
          {index < form.exercises.length - 1 && (
            <Button
              label={
                exercise.supersetGroup !== null &&
                exercise.supersetGroup === form.exercises[index + 1]?.supersetGroup
                  ? 'Supersatz trennen'
                  : 'Mit nächster Übung als Supersatz verbinden'
              }
              variant="quiet"
              stretch
              onPress={() => {
                onChange(toggleSuperset(form, index));
              }}
            />
          )}
        </View>
      ))}
      <Button
        label="+ Übung hinzufügen"
        variant="secondary"
        stretch
        onPress={() => {
          setPicking(true);
        }}
      />
      <ExercisePicker
        visible={picking}
        scope={exerciseScope}
        onClose={() => {
          setPicking(false);
        }}
        onSelect={(exercise) => {
          setPicking(false);
          onChange(
            addExercise(form, {
              exerciseId: exercise.id,
              name: exercise.name,
              exerciseType: exercise.exerciseType,
              thumbnail: exercise.thumbnail,
            }),
          );
        }}
      />
    </View>
  );
}

function ExerciseCard({
  exercise,
  index,
  count,
  byType,
  errorFor,
  onChange,
  onMove,
  onRemove,
}: {
  exercise: FormExercise;
  index: number;
  count: number;
  byType: MetricsByType;
  errorFor: (field: string) => string | undefined;
  onChange: (change: (exercise: FormExercise) => FormExercise) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const metrics = (byType[exercise.exerciseType] ?? []).filter((metric) => metric.required);
  const prefix = `exercises.${String(index)}`;
  let normal = 0;
  // Schmal engere Lücken, sonst ragt „222,25“ bei 320 px in den Innenabstand.
  const narrow = useWindowDimensions().width < layout.narrow;

  return (
    <View aria-label={`Übung ${String(index + 1)}: ${exercise.name}`}>
      <Card
        variant="list"
        style={exercise.supersetGroup !== null ? styles.cardSuperset : undefined}
      >
        <View style={styles.cardHeader}>
          <ExerciseThumb path={exercise.thumbnail} />
          <View style={styles.headerText}>
            <Text style={styles.name}>{exercise.name}</Text>
            {exercise.supersetGroup !== null && (
              <Label>Supersatz {String.fromCharCode(64 + exercise.supersetGroup)}</Label>
            )}
          </View>
        </View>
        <View style={styles.actions}>
          <IconButton
            icon="up"
            bordered
            label={`${exercise.name} nach oben`}
            disabled={index === 0}
            onPress={() => {
              onMove(-1);
            }}
          />
          <IconButton
            icon="down"
            bordered
            label={`${exercise.name} nach unten`}
            disabled={index === count - 1}
            onPress={() => {
              onMove(1);
            }}
          />
          <View style={styles.removeExercise}>
            <IconButton
              icon="close"
              danger
              label={`${exercise.name} entfernen`}
              onPress={onRemove}
            />
          </View>
        </View>

        <Divider />
        <View style={[styles.row, narrow && styles.rowNarrow, styles.columns]}>
          <Text style={[styles.colSet, styles.columnLabel]}>Satz</Text>
          {metrics.map((metric) => (
            <Text key={metric.key} style={[styles.colInput, styles.columnLabel, styles.center]}>
              Ziel {metricLabel(metric)}
            </Text>
          ))}
          <View style={styles.colRemove} />
        </View>
        {exercise.sets.map((set, setIndex) => {
          if (set.setType === 'normal') normal += 1;
          const label = set.setType === 'normal' ? String(normal) : SET_TYPE_SHORT[set.setType];
          return (
            <View key={set.key}>
              <View style={[styles.row, narrow && styles.rowNarrow]}>
                <Pressable
                  role="button"
                  aria-label={`${SET_TYPE_NAMES[set.setType]} ${String(setIndex + 1)} ${exercise.name}, Satzart wechseln`}
                  onPress={() => {
                    onChange((current) => ({
                      ...current,
                      sets: current.sets.map((entry, position) =>
                        position === setIndex
                          ? { ...entry, setType: cycleSetType(entry.setType) }
                          : entry,
                      ),
                    }));
                  }}
                  style={(state) => {
                    const { pressed, hovered } = pressState(state);
                    return [
                      styles.colSet,
                      styles.setButton,
                      (pressed || hovered === true) && styles.pressed,
                    ];
                  }}
                >
                  <Text style={[styles.setLabel, set.setType !== 'normal' && styles.setSpecial]}>
                    {label}
                  </Text>
                  <Icon name="swap" color={color.textMuted} size={14} />
                </Pressable>
                {metrics.map((metric) => (
                  <SetCell
                    key={metric.key}
                    aria-label={`Ziel ${metricLabel(metric)} Satz ${String(setIndex + 1)} ${exercise.name}`}
                    value={set.values[metric.key] ?? ''}
                    onChangeText={(text) => {
                      onChange((current) => ({
                        ...current,
                        sets: current.sets.map((entry, position) =>
                          position === setIndex
                            ? { ...entry, values: { ...entry.values, [metric.key]: text } }
                            : entry,
                        ),
                      }));
                    }}
                    invalid={
                      errorFor(`${prefix}.sets.${String(setIndex)}.targetMetrics.${metric.key}`) !==
                      undefined
                    }
                    placeholder={metric.unitDimension === 'time' ? 'm:ss' : '–'}
                    keyboardType={metric.valueType === 'integer' ? 'number-pad' : 'decimal-pad'}
                  />
                ))}
                <IconButton
                  icon="minus"
                  bordered
                  label={`Satz ${String(setIndex + 1)} von ${exercise.name} entfernen`}
                  onPress={() => {
                    onChange((current) => ({
                      ...current,
                      sets: current.sets.filter((_, position) => position !== setIndex),
                    }));
                  }}
                />
              </View>
              {metrics.map((metric) => {
                const message = errorFor(
                  `${prefix}.sets.${String(setIndex)}.targetMetrics.${metric.key}`,
                );
                return message === undefined ? null : (
                  <View key={metric.key} style={styles.inset}>
                    <ErrorText>{message}</ErrorText>
                  </View>
                );
              })}
            </View>
          );
        })}
        <Divider />
        <View style={styles.cardFooter}>
          <Button
            label="+ Satz"
            variant="quiet"
            onPress={() => {
              onChange(addSet);
            }}
          />
          <View style={styles.rest}>
            <Text style={styles.columnLabel}>Pause (Sek.)</Text>
            <View style={styles.restCell}>
              <SetCell
                aria-label={`Pause in Sekunden für ${exercise.name}`}
                value={exercise.rest}
                onChangeText={(rest) => {
                  onChange((current) => ({ ...current, rest }));
                }}
                invalid={errorFor(`${prefix}.restSeconds`) !== undefined}
                placeholder="120"
                keyboardType="number-pad"
              />
            </View>
          </View>
        </View>
        {errorFor(`${prefix}.restSeconds`) !== undefined && (
          <View style={[styles.inset, styles.restError]}>
            <ErrorText>{errorFor(`${prefix}.restSeconds`)}</ErrorText>
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: space[4] },
  fields: { gap: space[4] },
  group: { gap: space[2] },
  legend: { ...type.caption, color: color.textMuted },
  cardSuperset: { borderLeftWidth: stroke.accentBar, borderLeftColor: color.accent },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3] },
  headerText: { flex: 1, gap: space[1] },
  name: { ...type.h3, color: color.textPrimary },
  actions: {
    flexDirection: 'row',
    gap: space[2],
    paddingHorizontal: space[3],
    paddingBottom: space[3],
  },
  // Abstand zu den Verschiebepfeilen, damit man nicht aus Versehen entfernt.
  removeExercise: { marginLeft: space[4] - space[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
  },
  rowNarrow: { gap: space[1] },
  columns: { paddingTop: space[2] },
  columnLabel: { ...type.caption, color: color.textMuted },
  center: { textAlign: 'center' },
  colSet: { minWidth: 52 },
  colInput: { flex: 1, minWidth: 0 },
  colRemove: { width: size.target },
  setButton: {
    minHeight: size.target,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[1],
    borderWidth: stroke.thin,
    borderColor: color.borderControl,
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: color.surface2 },
  setLabel: { ...type.data, color: color.textPrimary },
  setSpecial: { fontFamily: type.bodyStrong.fontFamily },
  inset: { paddingHorizontal: space[3] },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: space[3],
    padding: space[2],
    paddingRight: space[3],
  },
  rest: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  restCell: { width: 72, flexDirection: 'row' },
  restError: { paddingBottom: space[2] },
});
