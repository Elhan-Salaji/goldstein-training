/**
 * Eigene Übung anlegen oder bearbeiten (#143), angelehnt an „Übung erstellen“
 * bei Hevy: Name, Equipment, primärer Muskel, weitere Muskeln, Übungstyp.
 * Die Muskeln stehen nach Gruppen geordnet (#142).
 */
import { EXERCISE_TYPES, type ExerciseDetail, type MasterData } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api, ApiError, errorText, type FieldError } from '../lib/api.ts';
import { masterData } from '../lib/master-data.ts';
import { type Choice, ChoiceSheet } from '../ui/ChoiceSheet.tsx';
import { Card } from '../ui/Card.tsx';
import { Button, Field, Loading } from '../ui/components.tsx';
import { SelectRow } from '../ui/controls.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { useRequestReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';
import {
  emptyForm,
  type ExerciseForm,
  type ExerciseType,
  fromDetail,
  muscleSections,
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
  const requestReveal = useRequestReveal();

  useEffect(() => {
    masterData()
      .then(setMaster)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  if (master === null) return error === '' ? <Loading /> : <LoadError message={error} />;

  const errorFor = (prefix: string) =>
    fields.find((entry) => entry.field.startsWith(prefix))?.message;
  const muscleName = new Map(master.muscles.map((muscle) => [muscle.id, muscle.name]));
  const names = (ids: number[], lookup: Map<number, string>) =>
    ids
      .map((id) => lookup.get(id) ?? '')
      .filter((name) => name !== '')
      .join(', ');
  const muscleChoices = (primaryNote: boolean): Choice<number>[] =>
    muscleSections(master).flatMap((section) =>
      section.muscles.map((muscle) => {
        const choice: Choice<number> = {
          value: muscle.id,
          label: muscle.name,
          section: section.title,
        };
        if (primaryNote && form.primaryMuscles.includes(muscle.id)) choice.note = 'primär';
        return choice;
      }),
    );
  const equipmentName = new Map(master.equipment.map((item) => [item.id, item.name]));

  const save = () => {
    const problems = ownExerciseProblems(form);
    setFields(problems);
    if (problems.length > 0) {
      requestReveal();
      return;
    }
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
        requestReveal();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Card style={styles.form}>
      <Field
        label="Übungsname"
        required
        value={form.nameDe}
        onChangeText={(nameDe) => {
          setForm({ ...form, nameDe });
        }}
        placeholder="z. B. Beinpresse einbeinig"
        error={errorFor('translations')}
      />
      <SelectRow
        label="Equipment"
        value={names(form.equipment, equipmentName) || undefined}
        placeholder="Wählen (optional)"
        onPress={() => {
          setSheet('equipment');
        }}
      />
      <SelectRow
        label="Primärer Muskel"
        required
        value={names(form.primaryMuscles, muscleName) || undefined}
        error={errorFor('primaryMuscles')}
        onPress={() => {
          setSheet('primary');
        }}
      />
      <SelectRow
        label="Weitere Muskeln"
        value={names(form.secondaryMuscles, muscleName) || undefined}
        placeholder="Wählen (optional)"
        error={errorFor('secondaryMuscles')}
        onPress={() => {
          setSheet('secondary');
        }}
      />
      <SelectRow
        label="Übungstyp"
        value={TYPE_LABELS[form.exerciseType]}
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
      <LoadError message={error} />
      <View style={styles.actions}>
        <Button
          label={exercise === undefined ? 'Übung speichern' : 'Änderungen speichern'}
          busy={busy}
          stretch
          onPress={save}
        />
        {onCancel !== undefined && (
          <Button label="Abbrechen" variant="secondary" stretch compact onPress={onCancel} />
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
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  actions: { gap: space[2] },
});
