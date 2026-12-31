/**
 * Eine Übung im laufenden Workout: Tabelle der Sätze (Entwurf „Logging A“),
 * der aktuelle Satz hervorgehoben mit Satzart und Rekord-Vorschau („Logging B“).
 */
import type { TypeMetric } from '@gt/contracts';
import type { Bests, Candidate, SetType } from '@gt/domain';
import { useEffect, useState, type Ref } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { ExerciseThumb } from '../exercises/ExerciseSearch.tsx';
import { formatRecordValue, RECORD_SHORT } from '../lib/records.ts';
import { moveFocus, useReturnFocus } from '../ui/a11y.ts';
import { whenFocusFree } from '../ui/overlay.ts';
import { ActionSheet } from '../ui/ActionSheet.tsx';
import { Card, Divider } from '../ui/Card.tsx';
import { Button, Label, MenuChip } from '../ui/components.tsx';
import { CheckToggle, IconButton, SetCell } from '../ui/controls.tsx';
import { ConfirmPanel, Notice } from '../ui/feedback.tsx';
import { Icon } from '../ui/icons.tsx';
import { color, layout, size, space, stroke, type } from '../ui/theme.ts';
import {
  type DraftExercise,
  type DraftSet,
  formatPrevious,
  hasEntries,
  metricLabel,
  recordPreview,
  SET_LETTERS,
  setLabel,
  setLegend,
} from './draft.ts';

const SET_TYPE_LABELS: [SetType, string][] = [
  ['warmup', 'Aufwärmen'],
  ['normal', 'Normal'],
  ['drop', 'Drop'],
  ['failure', 'Versagen'],
];

const setTypeLabel = (type: SetType): string =>
  SET_TYPE_LABELS.find(([entry]) => entry === type)?.[1] ?? 'Normal';

export interface ExerciseBlockProps {
  /** Hülle der aktiven Satzzeile, damit die Seite sie ins Bild rollen kann. */
  currentRef?: Ref<ViewInstance>;
  exercise: DraftExercise;
  metrics: TypeMetric[];
  bests: Bests | undefined;
  /** Index des aktuellen Satzes in dieser Übung, sonst null. */
  currentSet: number | null;
  /** Fehler je Satz-Schlüssel, z. B. fehlende Wiederholungen beim Abhaken. */
  problems: Record<string, string>;
  /** Satz, dessen Fehler schon in der Fußleiste steht. */
  footerProblem: string | null;
  onValue: (setIndex: number, key: string, text: string) => void;
  onToggle: (setIndex: number) => void;
  onSetType: (setIndex: number, setType: SetType) => void;
  onAddSet: () => void;
  onRemoveSet: (setIndex: number) => void;
  /** Nummer des eben entfernten Satzes, der sich zurückholen lässt. */
  removedSet: number | null;
  onRestoreSet: () => void;
  /** Die Rückfrage zum Entfernen ist offen. */
  confirmRemove: boolean;
  onConfirmRemove: (asking: boolean) => void;
  /** Nach dem Entfernen der Nachbarübung: Fokus auf den Menüknopf. */
  takeFocus: boolean;
  onFocused: () => void;
  onRemove: () => void;
}

export function ExerciseBlock(props: ExerciseBlockProps) {
  const { exercise, metrics, bests, currentSet } = props;
  const [menu, setMenu] = useState(false);
  // Satz, dessen Satzart gerade gewählt wird.
  const [typeMenu, setTypeMenu] = useState<number | null>(null);
  const { confirmRemove, takeFocus, onFocused } = props;
  const menuButton = useReturnFocus(confirmRemove);
  useEffect(() => {
    if (!takeFocus) return undefined;
    // Aus dem Menü heraus entfernt: erst wenn das Blatt zu ist.
    let frame = 0;
    const cancel = whenFocusFree(() => {
      frame = requestAnimationFrame(() => {
        moveFocus(menuButton.current);
        onFocused();
      });
    });
    return () => {
      cancel();
      cancelAnimationFrame(frame);
    };
  }, [takeFocus, onFocused, menuButton]);
  const shown = metrics.filter((metric) => metric.required);
  const best = bests === undefined ? undefined : headline(bests);
  // Schmal steht „Letztes Mal“ unter der Zeile, sonst werden die Zahlenfelder zu eng.
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < layout.narrow;
  const legend = setLegend(exercise.sets);

  const sheet = (
    <ActionSheet
      title={menu ? exercise.name : null}
      actions={[
        {
          label: 'Übung entfernen',
          danger: true,
          onPress: () => {
            if (hasEntries(exercise)) props.onConfirmRemove(true);
            else props.onRemove();
          },
        },
        ...(exercise.sets.length > 0
          ? [
              {
                label: 'Letzten Satz entfernen',
                onPress: () => {
                  props.onRemoveSet(exercise.sets.length - 1);
                },
              },
            ]
          : []),
      ]}
      onClose={() => {
        setMenu(false);
      }}
    />
  );

  // Die Rückfrage ersetzt die ganze Karte: Karten stecken nie in Karten.
  if (confirmRemove) {
    return (
      <View>
        {sheet}
        <ConfirmPanel
          text={`„${exercise.name}“ entfernen? Die eingetragenen Sätze werden gelöscht.`}
          confirmLabel="Entfernen"
          cancelLabel="Behalten"
          onConfirm={() => {
            props.onRemove();
          }}
          onCancel={() => {
            props.onConfirmRemove(false);
          }}
        />
      </View>
    );
  }

  return (
    <Card variant="list">
      <View style={styles.header}>
        <ExerciseThumb path={exercise.thumbnail} />
        <View style={styles.headerText}>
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
          {exercise.supersetGroup !== null && (
            <Label>Supersatz {String.fromCharCode(64 + exercise.supersetGroup)}</Label>
          )}
        </View>
        <IconButton
          ref={menuButton}
          icon="more"
          label={`Optionen für ${exercise.name}`}
          expanded={menu}
          onPress={() => {
            setMenu(true);
          }}
        />
      </View>
      {sheet}
      <ActionSheet
        title={typeMenu === null ? null : 'Satzart'}
        actions={SET_TYPE_LABELS.map(([setType, label]) => ({
          label,
          selected: typeMenu !== null && exercise.sets[typeMenu]?.setType === setType,
          onPress: () => {
            if (typeMenu !== null) props.onSetType(typeMenu, setType);
          },
        }))}
        onClose={() => {
          setTypeMenu(null);
        }}
      />

      <View style={[styles.row, narrow && styles.rowNarrow, styles.columns]}>
        <Text style={[styles.colSet, styles.columnLabel]}>Satz</Text>
        {!narrow && (
          <Text style={[styles.colPrevious, styles.columnLabel]}>
            {fontScale >= 1.3 ? 'Zuletzt' : 'Letztes Mal'}
          </Text>
        )}
        {shown.map((metric) => (
          <Text key={metric.key} style={[styles.colInput, styles.columnLabel, styles.center]}>
            {metricLabel(metric)}
          </Text>
        ))}
        <View style={styles.colCheck} />
      </View>

      {exercise.sets.map((set, index) => {
        const isCurrent = index === currentSet;
        const problem = props.problems[set.key];
        const shownProblem = set.key === props.footerProblem ? undefined : problem;
        const preview =
          !isCurrent || bests === undefined ? [] : recordPreview(exercise, index, metrics, bests);
        return (
          <View key={set.key}>
            <Divider />
            <View
              ref={isCurrent ? props.currentRef : undefined}
              // Sonst fehlt die Ansicht unter Android und lässt sich nicht messen.
              collapsable={false}
              style={isCurrent && styles.current}
            >
              {isCurrent && <View style={styles.accentBar} />}
              <SetRow
                label={setLabel(exercise.sets, index)}
                set={set}
                previous={exercise.previousSets[index]}
                metrics={shown}
                allMetrics={metrics}
                current={isCurrent}
                narrow={narrow}
                invalid={problem !== undefined}
                exerciseName={exercise.name}
                number={index + 1}
                onValue={(key, text) => {
                  props.onValue(index, key, text);
                }}
                onToggle={() => {
                  props.onToggle(index);
                }}
              />
              {isCurrent && (
                <View style={styles.chips}>
                  <MenuChip
                    label={`Satzart: ${setTypeLabel(set.setType)}`}
                    expanded={typeMenu === index}
                    onPress={() => {
                      setTypeMenu(index);
                    }}
                  />
                </View>
              )}
              {preview.length > 0 && (
                <View style={styles.preview}>
                  <Icon name="trophy" color={color.accent} size={16} />
                  <Text style={styles.previewText}>
                    Mit diesem Satz: neuer Rekord ({previewText(preview)})
                  </Text>
                </View>
              )}
              {shownProblem !== undefined && (
                <View style={styles.problem}>
                  <Notice kind="error">{shownProblem}</Notice>
                </View>
              )}
            </View>
          </View>
        );
      })}

      {legend !== '' && <Text style={styles.legend}>{legend}</Text>}
      {props.removedSet !== null && (
        <View style={styles.restore}>
          <Text style={styles.restoreText}>Satz {props.removedSet} entfernt.</Text>
          <Button
            label="Rückgängig"
            variant="quiet"
            accessibilityLabel={`Rückgängig: Satz ${String(props.removedSet)} ${exercise.name} wiederherstellen`}
            onPress={props.onRestoreSet}
          />
        </View>
      )}
      <Divider />
      <View style={styles.cardFooter}>
        <Button label="+ Satz hinzufügen" variant="quiet" stretch onPress={props.onAddSet} />
      </View>
    </Card>
  );
}

/** Höchstens zwei Rekorde nennen, 1RM zuerst wie im Entwurf. */
function previewText(preview: Candidate[]): string {
  const order = ['best_e1rm', 'heaviest_weight', 'most_reps', 'best_set_volume'];
  const sorted = [...preview].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const shown = sorted.slice(0, 2).map((entry) => {
    const value = formatRecordValue(entry.type, entry.value);
    // Die Einheit „Wdh.“ sagt schon alles, sonst stünde sie doppelt da.
    return entry.type === 'most_reps' ? value : `${RECORD_SHORT[entry.type]} ${value}`;
  });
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
  narrow,
  invalid,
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
  narrow: boolean;
  invalid: boolean;
  exerciseName: string;
  number: number;
  onValue: (key: string, text: string) => void;
  onToggle: () => void;
}) {
  // Ein Satz ohne Werte vom letzten Mal ergibt keinen Text: dann keine Zeile.
  const last = (previous && formatPrevious(allMetrics, previous.metrics)) || null;
  const row = (
    <View style={[styles.row, narrow && styles.rowNarrow]}>
      <Text
        aria-label={SET_LETTERS[label]?.name}
        style={[
          styles.colSet,
          styles.number,
          (current || set.setType !== 'normal') && styles.numberStrong,
        ]}
      >
        {label}
      </Text>
      {!narrow && <Text style={[styles.colPrevious, styles.previous]}>{last ?? '–'}</Text>}
      {metrics.map((metric) => (
        <SetCell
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
          keyboardType={
            metric.unitDimension === 'time'
              ? 'numbers-and-punctuation'
              : metric.valueType === 'integer'
                ? 'number-pad'
                : 'decimal-pad'
          }
          raised={current}
          done={set.completed}
          invalid={invalid && (set.values[metric.key] ?? '') === ''}
        />
      ))}
      <View style={styles.colCheck}>
        <CheckToggle
          checked={set.completed}
          // Das Kürzel liest im Web niemand vor, deshalb steht die Satzart auch hier.
          label={`Satz ${String(number)} ${exerciseName} erledigt${
            SET_LETTERS[label] === undefined ? '' : `, ${SET_LETTERS[label].name}`
          }`}
          raised={current}
          onPress={onToggle}
        />
      </View>
    </View>
  );
  // Immer dieselbe Hülle: Trifft „Letztes Mal“ später ein, bleiben die Felder
  // eingehängt und behalten Fokus und Tastatur.
  return (
    <View>
      {row}
      {narrow && last !== null && (
        <Text style={[styles.previous, styles.previousBelow]}>Letztes Mal: {last}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3] },
  headerText: { flex: 1, gap: space[1] },
  name: { ...type.h3, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
  },
  rowNarrow: { gap: space[1] },
  columns: { paddingBottom: space[2] },
  // Bündig mit dem ersten Zahlenfeld.
  previousBelow: {
    paddingLeft: space[3] + 32 + space[1],
    paddingRight: space[3],
    paddingBottom: space[1],
  },
  legend: {
    ...type.caption,
    color: color.textMuted,
    paddingHorizontal: space[3],
    paddingBottom: space[2],
  },
  // Ohne Versalien: „Letztes Mal“ bräche bei 360 px sonst um.
  columnLabel: { ...type.caption, color: color.textMuted },
  colSet: { minWidth: 32 },
  colPrevious: { flex: 1.2 },
  colInput: { flex: 1, minWidth: 0 },
  colCheck: { width: size.target, alignItems: 'center' },
  center: { textAlign: 'center' },
  number: { ...type.data, color: color.textPrimary, textAlign: 'center' },
  numberStrong: { fontFamily: type.bodyStrong.fontFamily },
  previous: { ...type.bodySmall, color: color.textMuted, fontVariant: ['tabular-nums'] },
  current: { backgroundColor: color.accentSurface, paddingVertical: space[2], gap: space[2] },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: stroke.accentBar,
    backgroundColor: color.accent,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space[2],
    paddingHorizontal: space[3],
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[3],
  },
  previewText: { ...type.bodySmall, color: color.textPrimary, flex: 1 },
  problem: { paddingHorizontal: space[3] },
  restore: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space[4],
  },
  restoreText: { ...type.bodySmall, color: color.textMuted },
  cardFooter: { padding: space[1] },
});
