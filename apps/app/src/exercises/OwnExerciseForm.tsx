/**
 * Eigene Übung anlegen oder bearbeiten (#143), angelehnt an „Übung erstellen“
 * bei Hevy: Name, Equipment, primärer Muskel, weitere Muskeln, Übungstyp.
 * Die Muskeln stehen nach Gruppen geordnet (#142).
 */
import { EXERCISE_TYPES, type ExerciseDetail, type MasterData } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, errorText, type FieldError } from '../lib/api.ts';
import { masterData } from '../lib/master-data.ts';
import { type Choice, ChoiceSheet } from '../ui/ChoiceSheet.tsx';
import { Button, colors, ErrorText, Field, Label, Loading } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import {
  emptyForm,
  type ExerciseForm,
  type ExerciseType,
  fromDetail,
  ownExerciseProblems,
  setPrimaryMuscle,
  toCreatePayload,
  toggleEquipment,
  toggleSecondaryMuscle,
  toUpdatePayload,
  TYPE_LABELS,
} from './exercise-form.ts';

type Sheet = 'equipment' | 'primary' | 'secondary' | 'type';

export function OwnExerciseForm({
  exercise,
  onSaved,
  onCancel,
}: {
  /** Vorhanden: bearbeiten, sonst neu anlegen. */
  exercise?: ExerciseDetail;
  onSaved: (saved: ExerciseDetail) => void;
  onCancel?: () => void;
}) {
  const [master, setMaster] = useState<MasterData | null>(null);
  const [initial] = useState<ExerciseForm>(() =>
    exercise === undefined ? emptyForm() : fromDetail(exercise),
  );
  const [form, setForm] = useState<ExerciseForm>(initial);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    masterData()
      .then(setMaster)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  if (master === null) return error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>;

  const errorFor = (prefix: string) =>
    fields.find((entry) => entry.field.startsWith(prefix))?.message;
  // Ein Zwischenspeicher von vor #142 kennt noch keine Gruppen.
  const groups = (master.muscleGroups as MasterData['muscleGroups'] | undefined) ?? [];
  const position = new Map(groups.map((group, index) => [group.id, index]));
  const groupName = new Map(groups.map((group) => [group.id, group.name]));
  const muscles = [...master.muscles].sort(
    (a, b) =>
      (position.get(a.groupId) ?? 99) - (position.get(b.groupId) ?? 99) ||
      a.name.localeCompare(b.name, 'de'),
  );
  const muscleName = new Map(master.muscles.map((muscle) => [muscle.id, muscle.name]));
  const names = (ids: number[], lookup: Map<number, string>) =>
    ids
      .map((id) => lookup.get(id) ?? '')
      .filter((name) => name !== '')
      .join(', ');
  const muscleChoices = (primaryNote: boolean): Choice<number>[] =>
    muscles.map((muscle) => {
      const choice: Choice<number> = { value: muscle.id, label: muscle.name };
      const section = groupName.get(muscle.groupId);
      if (section !== undefined) choice.section = section;
      if (primaryNote && form.primaryMuscles.includes(muscle.id)) choice.note = 'primär';
      return choice;
    });
  const equipmentName = new Map(master.equipment.map((item) => [item.id, item.name]));

  const save = () => {
    const problems = ownExerciseProblems(form);
    setFields(problems);
    if (problems.length > 0) return;
    setBusy(true);
    setError('');
    const patch = exercise === undefined ? null : toUpdatePayload(initial, form);
    const request =
      exercise === undefined
        ? api<ExerciseDetail>('POST', '/exercises', toCreatePayload(form))
        : patch === null
          ? Promise.resolve(exercise)
          : api<ExerciseDetail>('PATCH', `/exercises/${exercise.id}`, patch);
    request
      .then(onSaved)
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <View style={styles.form}>
      <Field
        label="Übungsname"
        value={form.nameDe}
        onChangeText={(nameDe) => {
          setForm({ ...form, nameDe });
        }}
        placeholder="z. B. Beinpresse einbeinig"
        error={errorFor('translations')}
      />
      <ChoiceRow
        label="Equipment"
        value={names(form.equipment, equipmentName)}
        placeholder="Wählen (optional)"
        onPress={() => {
          setSheet('equipment');
        }}
      />
      <ChoiceRow
        label="Primärer Muskel"
        value={names(form.primaryMuscles, muscleName)}
        placeholder="Wählen"
        error={errorFor('primaryMuscles')}
        onPress={() => {
          setSheet('primary');
        }}
      />
      <ChoiceRow
        label="Weitere Muskeln"
        value={names(form.secondaryMuscles, muscleName)}
        placeholder="Wählen (optional)"
        error={errorFor('secondaryMuscles')}
        onPress={() => {
          setSheet('secondary');
        }}
      />
      <ChoiceRow
        label="Übungstyp"
        value={TYPE_LABELS[form.exerciseType]}
        placeholder="Wählen"
        onPress={() => {
          setSheet('type');
        }}
      />
      <Field
        label="Anleitung (optional)"
        value={form.instructionsDe}
        onChangeText={(instructionsDe) => {
          setForm({ ...form, instructionsDe });
        }}
        multiline
      />
      <ErrorText>{error}</ErrorText>
      <View style={styles.actions}>
        <Button
          label={exercise === undefined ? 'Übung speichern' : 'Änderungen speichern'}
          busy={busy}
          onPress={save}
        />
        {onCancel !== undefined && (
          <Button label="Abbrechen" variant="secondary" onPress={onCancel} />
        )}
      </View>

      <ChoiceSheet
        title="Equipment"
        visible={sheet === 'equipment'}
        multiple
        choices={master.equipment.map((item) => ({ value: item.id, label: item.name }))}
        selected={form.equipment}
        onSelect={(id) => {
          setForm((current) => toggleEquipment(current, id));
        }}
        onClose={() => {
          setSheet(null);
        }}
      />
      <ChoiceSheet
        title="Primärer Muskel"
        visible={sheet === 'primary'}
        choices={muscleChoices(false)}
        selected={form.primaryMuscles}
        onSelect={(id) => {
          setForm((current) => setPrimaryMuscle(current, id));
        }}
        onClose={() => {
          setSheet(null);
        }}
      />
      <ChoiceSheet
        title="Weitere Muskeln"
        visible={sheet === 'secondary'}
        multiple
        choices={muscleChoices(true)}
        selected={form.secondaryMuscles}
        onSelect={(id) => {
          setForm((current) => toggleSecondaryMuscle(current, id));
        }}
        onClose={() => {
          setSheet(null);
        }}
      />
      <ChoiceSheet<ExerciseType>
        title="Übungstyp"
        visible={sheet === 'type'}
        choices={EXERCISE_TYPES.map((type) => ({ value: type, label: TYPE_LABELS[type] }))}
        selected={[form.exerciseType]}
        onSelect={(exerciseType) => {
          setForm((current) => ({ ...current, exerciseType }));
        }}
        onClose={() => {
          setSheet(null);
        }}
      />
    </View>
  );
}

/** Zeile wie bei Hevy: Bezeichnung, darunter die Auswahl oder „Wählen“, rechts ein Pfeil. */
function ChoiceRow({
  label,
  value,
  placeholder,
  error,
  onPress,
}: {
  label: string;
  value: string;
  placeholder: string;
  error?: string | undefined;
  onPress: () => void;
}) {
  return (
    <View>
      <Pressable
        role="button"
        aria-label={`${label}: ${value === '' ? placeholder : value}`}
        onPress={onPress}
        style={styles.row}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Label>{label}</Label>
          <Text style={value === '' ? styles.placeholder : styles.value}>
            {value === '' ? placeholder : value}
          </Text>
        </View>
        <Icon name="forward" color={colors.muted} size={20} />
      </Pressable>
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  value: { color: colors.text, fontSize: 15 },
  placeholder: { color: colors.accent, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 12, flexWrap: 'wrap', paddingTop: 8 },
});
