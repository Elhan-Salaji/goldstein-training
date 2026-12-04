/** Routine bearbeiten, starten oder löschen. */
import type { RoutineDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, ApiError, errorText, type FieldError } from '../../lib/api.ts';
import { metricsByType } from '../../lib/master-data.ts';
import { formProblems, fromRoutine, type RoutineForm, toInput } from '../../routines/form.ts';
import { RoutineEditor } from '../../routines/RoutineEditor.tsx';
import { Body, Button, colors, ErrorText, Loading, Screen } from '../../ui/components.tsx';
import type { MetricsByType } from '../../workout/draft.ts';
import { startWorkout } from '../../workout/start.ts';

export default function EditRoutineScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [form, setForm] = useState<RoutineForm | null>(null);
  const [fromTrainer, setFromTrainer] = useState(false);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'starting'>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    Promise.all([api<RoutineDetail>('GET', `/routines/${id}`), metricsByType()])
      .then(([detail, types]) => {
        setByType(types);
        setForm(fromRoutine(detail, types));
        setFromTrainer(detail.assignedByTrainer);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  if (form === null || byType === null) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }

  const save = async (): Promise<boolean> => {
    const problems = formProblems(form, byType);
    setFields(problems);
    if (problems.length > 0) {
      setError('Bitte prüfe die markierten Felder.');
      return false;
    }
    setStatus('saving');
    setError('');
    try {
      const saved = await api<RoutineDetail>('PUT', `/routines/${id}`, toInput(form, byType));
      setForm(fromRoutine(saved, byType));
      setFields([]);
      setStatus('saved');
      return true;
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError) setFields(caught.fields);
      setStatus('idle');
      return false;
    }
  };

  const start = async () => {
    if (!(await save())) return;
    setStatus('starting');
    try {
      await startWorkout(id);
    } catch (caught) {
      setError(errorText(caught));
      setStatus('idle');
    }
  };

  const remove = () => {
    api('DELETE', `/routines/${id}`)
      .then(() => {
        router.replace('/routinen');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: form.name === '' ? 'Routine' : form.name }} />
      {fromTrainer && <Body muted>Diese Routine hat dein Trainer für dich angelegt.</Body>}
      <RoutineEditor
        form={form}
        byType={byType}
        errors={fields}
        onChange={(next) => {
          setForm(next);
          if (status === 'saved') setStatus('idle');
        }}
      />
      <ErrorText>{error}</ErrorText>
      {status === 'saved' && <Body muted>Gespeichert.</Body>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label="Speichern"
          variant="secondary"
          busy={status === 'saving'}
          onPress={() => void save()}
        />
        <Button
          label="Speichern und starten"
          stretch
          busy={status === 'starting'}
          onPress={() => void start()}
        />
      </View>
      {confirmDelete ? (
        <View style={{ gap: 10, backgroundColor: colors.surface, padding: 14 }}>
          <Body muted>
            Die Routine wird gelöscht. Deine bisherigen Workouts daraus bleiben im Verlauf.
          </Body>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Löschen" variant="danger" onPress={remove} />
            <Button
              label="Behalten"
              variant="secondary"
              onPress={() => {
                setConfirmDelete(false);
              }}
            />
          </View>
        </View>
      ) : (
        <Pressable
          role="button"
          onPress={() => {
            setConfirmDelete(true);
          }}
        >
          <Text style={{ color: colors.danger, fontSize: 14, paddingVertical: 8 }}>
            Routine löschen
          </Text>
        </Pressable>
      )}
    </Screen>
  );
}
