/**
 * Routine bearbeiten: Name, Notiz, Übungen mit Zielwerten, Pausen und
 * Supersätzen. Speichern übernimmt der Screen (neu oder vorhanden).
 */
import type { FieldError } from '../lib/api.ts';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useState } from 'react';
import { ExercisePicker } from '../exercises/ExercisePicker.tsx';
import { ExerciseThumb } from '../exercises/ExerciseSearch.tsx';
import { colors, corner, ErrorText, Field, Label } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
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
    <View style={{ gap: 18 }}>
      <Field
        label="Name"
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
      {form.exercises.length === 0 && (
        <Text style={styles.meta}>Noch keine Übung. Füge unten die erste hinzu.</Text>
      )}
      {form.exercises.map((exercise, index) => (
        <View key={exercise.key} style={{ gap: 10 }}>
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
            <Pressable
              role="button"
              onPress={() => {
                onChange(toggleSuperset(form, index));
              }}
              style={styles.superset}
            >
              <Text style={styles.supersetText}>
                {exercise.supersetGroup !== null &&
                exercise.supersetGroup === form.exercises[index + 1]?.supersetGroup
                  ? 'Supersatz trennen'
                  : 'Mit nächster Übung als Supersatz verbinden'}
              </Text>
            </Pressable>
          )}
        </View>
      ))}
      <Pressable
        role="button"
        onPress={() => {
          setPicking(true);
        }}
        style={styles.addExercise}
      >
        <Text style={styles.addExerciseText}>+ Übung hinzufügen</Text>
      </Pressable>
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

  return (
    <View
      style={[styles.card, exercise.supersetGroup !== null && styles.cardSuperset]}
      aria-label={`Übung ${String(index + 1)}: ${exercise.name}`}
    >
      <View style={styles.cardHeader}>
        <ExerciseThumb path={exercise.thumbnail} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name}>{exercise.name}</Text>
          {exercise.supersetGroup !== null && (
            <Label>Supersatz {String.fromCharCode(64 + exercise.supersetGroup)}</Label>
          )}
        </View>
        <SmallIcon
          label={`${exercise.name} nach oben`}
          disabled={index === 0}
          onPress={() => {
            onMove(-1);
          }}
        >
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name="down" color={colors.text} size={18} />
          </View>
        </SmallIcon>
        <SmallIcon
          label={`${exercise.name} nach unten`}
          disabled={index === count - 1}
          onPress={() => {
            onMove(1);
          }}
        >
          <Icon name="down" color={colors.text} size={18} />
        </SmallIcon>
        <SmallIcon label={`${exercise.name} entfernen`} onPress={onRemove}>
          <Icon name="close" color={colors.danger} size={18} />
        </SmallIcon>
      </View>

      <View style={styles.row}>
        <Text style={[styles.colSet, styles.columnLabel]}>Satz</Text>
        {metrics.map((metric) => (
          <Text key={metric.key} style={[styles.colInput, styles.columnLabel]}>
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
            <View style={styles.row}>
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
                style={styles.colSet}
              >
                <Text
                  style={[
                    styles.setLabel,
                    set.setType !== 'normal' && { color: colors.accent, fontWeight: '700' },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
              {metrics.map((metric) => (
                <TextInput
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
                  placeholder={metric.unitDimension === 'time' ? 'm:ss' : '–'}
                  placeholderTextColor="#747474"
                  keyboardType={metric.valueType === 'integer' ? 'number-pad' : 'decimal-pad'}
                  style={[styles.colInput, styles.cell]}
                />
              ))}
              <SmallIcon
                label={`Satz ${String(setIndex + 1)} von ${exercise.name} entfernen`}
                onPress={() => {
                  onChange((current) => ({
                    ...current,
                    sets: current.sets.filter((_, position) => position !== setIndex),
                  }));
                }}
              >
                <Text style={styles.minus}>−</Text>
              </SmallIcon>
            </View>
            {metrics.map((metric) => (
              <ErrorText key={metric.key}>
                {errorFor(`${prefix}.sets.${String(setIndex)}.targetMetrics.${metric.key}`)}
              </ErrorText>
            ))}
          </View>
        );
      })}
      <View style={styles.cardFooter}>
        <Pressable
          role="button"
          onPress={() => {
            onChange(addSet);
          }}
          style={styles.addSet}
        >
          <Text style={styles.addSetText}>+ Satz</Text>
        </Pressable>
        <View style={styles.rest}>
          <Text style={styles.columnLabel}>Pause (Sek.)</Text>
          <TextInput
            aria-label={`Pause in Sekunden für ${exercise.name}`}
            value={exercise.rest}
            onChangeText={(rest) => {
              onChange((current) => ({ ...current, rest }));
            }}
            placeholder="120"
            placeholderTextColor="#747474"
            keyboardType="number-pad"
            style={[styles.cell, { width: 64 }]}
          />
        </View>
      </View>
      <ErrorText>{errorFor(`${prefix}.restSeconds`)}</ErrorText>
    </View>
  );
}

function SmallIcon({
  label,
  disabled = false,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      role="button"
      aria-label={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.small, disabled && { opacity: 0.3 }]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  meta: { color: colors.muted, fontSize: 13 },
  card: { backgroundColor: 'rgba(37, 41, 43, 0.5)', padding: 12, gap: 8 },
  cardSuperset: { borderLeftWidth: 3, borderLeftColor: colors.accent },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { color: colors.accent, fontSize: 15, fontWeight: '700', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  columnLabel: { color: colors.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 },
  colSet: { width: 40, height: 40, justifyContent: 'center' },
  colInput: { flex: 1, minWidth: 0 },
  colRemove: { width: 36 },
  setLabel: { color: colors.text, textAlign: 'center', fontSize: 15 },
  cell: {
    height: 40,
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: colors.background,
    color: colors.text,
    textAlign: 'center',
    fontSize: 15,
  },
  small: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  minus: { color: colors.muted, fontSize: 20 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  addSet: {
    backgroundColor: colors.surface,
    borderRadius: corner.button,
    height: 36,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addSetText: { color: colors.text, fontSize: 13, textTransform: 'uppercase' },
  rest: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  superset: { alignSelf: 'center', paddingVertical: 4 },
  supersetText: { color: colors.accent, fontSize: 13 },
  addExercise: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: corner.button,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addExerciseText: { color: colors.accent, fontSize: 15, textTransform: 'uppercase' },
});
