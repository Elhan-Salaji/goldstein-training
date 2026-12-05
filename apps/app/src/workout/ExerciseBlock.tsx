/**
 * Eine Übung im laufenden Workout: Tabelle der Sätze (Entwurf „Logging A“),
 * der aktuelle Satz hervorgehoben mit Satzart und Rekord-Vorschau („Logging B“).
 */
import type { TypeMetric } from '@gt/contracts';
import type { Bests, Candidate, SetType } from '@gt/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRecordValue, RECORD_SHORT } from '../lib/records.ts';
import { colors, corner, ErrorText, Label } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { ExerciseThumb } from '../exercises/ExerciseSearch.tsx';
import {
  type DraftExercise,
  type DraftSet,
  formatPrevious,
  metricLabel,
  recordPreview,
  setLabel,
} from './draft.ts';

const SET_TYPE_LABELS: [SetType, string][] = [
  ['warmup', 'Aufwärmen'],
  ['normal', 'Normal'],
  ['drop', 'Drop'],
  ['failure', 'Versagen'],
];

export interface ExerciseBlockProps {
  exercise: DraftExercise;
  metrics: TypeMetric[];
  bests: Bests | undefined;
  /** Index des aktuellen Satzes in dieser Übung, sonst null. */
  currentSet: number | null;
  /** Fehler je Satz-Schlüssel, z. B. fehlende Wiederholungen beim Abhaken. */
  problems: Record<string, string>;
  onValue: (setIndex: number, key: string, text: string) => void;
  onToggle: (setIndex: number) => void;
  onSetType: (setIndex: number, setType: SetType) => void;
  onAddSet: () => void;
  onRemoveSet: (setIndex: number) => void;
  onRemove: () => void;
}

export function ExerciseBlock(props: ExerciseBlockProps) {
  const { exercise, metrics, bests, currentSet } = props;
  const [menu, setMenu] = useState(false);
  const shown = metrics.filter((metric) => metric.required);
  const best = bests === undefined ? undefined : headline(bests);

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <ExerciseThumb path={exercise.thumbnail} />
        <View style={{ flex: 1 }}>
          <Text role="heading" aria-level={2} style={styles.name}>
            {exercise.name}
          </Text>
          {(best !== undefined || exercise.notes !== '') && (
            <Text style={styles.meta}>
              {[best, exercise.notes === '' ? undefined : `Notiz: ${exercise.notes}`]
                .filter((part) => part !== undefined)
                .join(' · ')}
            </Text>
          )}
        </View>
        {exercise.supersetGroup !== null && (
          <Label>Supersatz {String.fromCharCode(64 + exercise.supersetGroup)}</Label>
        )}
        <Pressable
          role="button"
          aria-label={`Optionen für ${exercise.name}`}
          aria-expanded={menu}
          onPress={() => {
            setMenu(!menu);
          }}
          style={styles.iconButton}
        >
          <Icon name="more" color={colors.text} />
        </Pressable>
      </View>
      {menu && (
        <View style={styles.menu}>
          <Pressable role="button" onPress={props.onRemove} style={styles.menuItem}>
            <Text style={{ color: colors.danger }}>Übung entfernen</Text>
          </Pressable>
          {exercise.sets.length > 0 && (
            <Pressable
              role="button"
              onPress={() => {
                props.onRemoveSet(exercise.sets.length - 1);
              }}
              style={styles.menuItem}
            >
              <Text style={{ color: colors.text }}>Letzten Satz entfernen</Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.row}>
        <Text style={[styles.colSet, styles.columnLabel]}>Satz</Text>
        <Text style={[styles.colPrevious, styles.columnLabel]}>Letztes Mal</Text>
        {shown.map((metric) => (
          <Text key={metric.key} style={[styles.colInput, styles.columnLabel, styles.center]}>
            {metricLabel(metric)}
          </Text>
        ))}
        <View style={styles.colCheck} />
      </View>

      {exercise.sets.map((set, index) => {
        const isCurrent = index === currentSet;
        const row = (
          <SetRow
            label={setLabel(exercise.sets, index)}
            set={set}
            previous={exercise.previousSets[index]}
            metrics={shown}
            allMetrics={metrics}
            current={isCurrent}
            exerciseName={exercise.name}
            number={index + 1}
            onValue={(key, text) => {
              props.onValue(index, key, text);
            }}
            onToggle={() => {
              props.onToggle(index);
            }}
          />
        );
        const problem = props.problems[set.key];
        if (!isCurrent) {
          return (
            <View key={set.key}>
              {row}
              <ErrorText>{problem}</ErrorText>
            </View>
          );
        }
        const preview = bests === undefined ? [] : recordPreview(exercise, index, metrics, bests);
        return (
          <View key={set.key} style={styles.current}>
            {row}
            <View style={styles.chips}>
              {SET_TYPE_LABELS.map(([type, label]) => (
                <Pressable
                  key={type}
                  role="radio"
                  aria-checked={set.setType === type}
                  onPress={() => {
                    props.onSetType(index, type);
                  }}
                  style={[styles.chip, set.setType === type && styles.chipOn]}
                >
                  <Text style={[styles.chipText, set.setType === type && styles.chipTextOn]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {preview.length > 0 && (
              <View style={styles.preview}>
                <Icon name="trophy" color={colors.accent} size={16} />
                <Text style={styles.previewText}>
                  Mit diesem Satz: neuer Rekord ({previewText(preview)})
                </Text>
              </View>
            )}
            <View style={{ paddingHorizontal: 8 }}>
              <ErrorText>{problem}</ErrorText>
            </View>
          </View>
        );
      })}

      <Pressable role="button" onPress={props.onAddSet} style={styles.addSet}>
        <Text style={styles.addSetText}>+ Satz hinzufügen</Text>
      </Pressable>
    </View>
  );
}

/** Höchstens zwei Rekorde nennen, 1RM zuerst wie im Entwurf. */
function previewText(preview: Candidate[]): string {
  const order = ['best_e1rm', 'heaviest_weight', 'most_reps', 'best_set_volume'];
  const sorted = [...preview].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const shown = sorted
    .slice(0, 2)
    .map((entry) => `${RECORD_SHORT[entry.type]} ${formatRecordValue(entry.type, entry.value)}`);
  const more = sorted.length - shown.length;
  return more > 0 ? `${shown.join(', ')} und ${String(more)} weitere` : shown.join(', ');
}

function headline(bests: Bests): string | undefined {
  if (bests.heaviest_weight !== undefined) {
    return `Rekord ${formatRecordValue('heaviest_weight', bests.heaviest_weight)}`;
  }
  if (bests.most_reps !== undefined) {
    return `Rekord ${formatRecordValue('most_reps', bests.most_reps)}`;
  }
  return undefined;
}

function SetRow({
  label,
  set,
  previous,
  metrics,
  allMetrics,
  current,
  exerciseName,
  number,
  onValue,
  onToggle,
}: {
  label: string;
  set: DraftSet;
  previous: DraftExercise['previousSets'][number] | undefined;
  metrics: TypeMetric[];
  allMetrics: TypeMetric[];
  current: boolean;
  exerciseName: string;
  number: number;
  onValue: (key: string, text: string) => void;
  onToggle: () => void;
}) {
  return (
    <View style={styles.row}>
      <Text
        style={[
          styles.colSet,
          styles.center,
          { color: set.setType === 'normal' ? colors.text : colors.accent },
          (current || set.setType !== 'normal') && { fontWeight: '700' },
        ]}
      >
        {label}
      </Text>
      <Text style={[styles.colPrevious, styles.previous]}>
        {previous === undefined ? '–' : formatPrevious(allMetrics, previous.metrics)}
      </Text>
      {metrics.map((metric) => (
        <TextInput
          key={metric.key}
          aria-label={`${metricLabel(metric)} Satz ${String(number)} ${exerciseName}`}
          value={set.values[metric.key] ?? ''}
          onChangeText={(text) => {
            onValue(metric.key, text);
          }}
          placeholder={
            previous?.metrics[metric.key] === undefined
              ? metric.unitDimension === 'time'
                ? 'm:ss'
                : ''
              : formatPrevious([metric], previous.metrics)
          }
          placeholderTextColor="#747474"
          keyboardType={
            metric.unitDimension === 'time'
              ? 'numbers-and-punctuation'
              : metric.valueType === 'integer'
                ? 'number-pad'
                : 'decimal-pad'
          }
          selectTextOnFocus
          style={[
            styles.colInput,
            styles.cell,
            current && styles.cellCurrent,
            set.completed && styles.cellDone,
          ]}
        />
      ))}
      <Pressable
        role="checkbox"
        aria-checked={set.completed}
        aria-label={`Satz ${String(number)} ${exerciseName} erledigt`}
        onPress={onToggle}
        style={[styles.colCheck, styles.check, set.completed && styles.checkDone]}
      >
        <Icon
          name="check"
          color={set.completed ? colors.background : colors.muted}
          size={18}
          strokeWidth={2.4}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  meta: { color: colors.muted, fontSize: 13 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  menu: { backgroundColor: colors.surface },
  menuItem: { paddingVertical: 12, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 0 },
  columnLabel: { color: colors.muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 },
  colSet: { width: 34 },
  colPrevious: { flex: 1.3 },
  colInput: { flex: 1, minWidth: 0 },
  colCheck: { width: 40 },
  center: { textAlign: 'center' },
  previous: { color: colors.muted, fontSize: 13 },
  cell: {
    height: 40,
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: 'rgba(37, 41, 43, 0.5)',
    color: colors.text,
    textAlign: 'center',
    fontSize: 15,
  },
  cellCurrent: { borderColor: colors.accent },
  cellDone: { borderColor: 'transparent', backgroundColor: 'transparent' },
  check: {
    height: 40,
    borderRadius: corner.check,
    borderWidth: 1,
    borderColor: '#747474',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  current: {
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: 'rgba(249, 162, 43, 0.10)',
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#747474',
    borderRadius: corner.pill,
    height: 30,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  chipOn: { borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 12, textTransform: 'uppercase' },
  chipTextOn: { color: colors.accent },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  previewText: { color: colors.accent, fontSize: 13, flex: 1 },
  addSet: {
    backgroundColor: colors.surface,
    borderRadius: corner.button,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSetText: { color: colors.text, fontSize: 13, textTransform: 'uppercase' },
});
