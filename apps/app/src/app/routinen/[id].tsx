/** Routine bearbeiten, starten oder löschen. */
import { useReturnFocus } from '../../ui/a11y.ts';
import type { RoutineDetail } from '@gt/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { api, ApiError, errorText, type FieldError } from '../../lib/api.ts';
import { metricsByType } from '../../lib/master-data.ts';
import { formProblems, fromRoutine, type RoutineForm, toInput } from '../../routines/form.ts';
import { RoutineEditor } from '../../routines/RoutineEditor.tsx';
import { Body, Button, Heading, Loading, Screen } from '../../ui/components.tsx';
import { NO_HEADER_TITLE } from '../../ui/header-title.tsx';
import { ConfirmPanel, LoadError, Notice } from '../../ui/feedback.tsx';
import { useReveal } from '../../ui/reveal.ts';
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
  const trigger = useReturnFocus(confirmDelete);
  const reveal = useReveal();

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
    return <Screen>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }

  const save = async (): Promise<boolean> => {
    const problems = formProblems(form, byType);
    setFields(problems);
    if (problems.length > 0) {
      setError('Bitte prüfe die markierten Felder.');
      reveal.request();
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
      reveal.request();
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
    <Screen reveal={reveal}>
      <Stack.Screen
        options={{ title: form.name === '' ? 'Routine' : form.name, ...NO_HEADER_TITLE }}
      />
      {/* Als Seitenüberschrift, die Kopfzeile würde lange Namen kürzen. */}
      <Heading>{form.name === '' ? 'Routine' : form.name}</Heading>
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
      <LoadError message={error} />
      {status === 'saved' && <Notice kind="success">Gespeichert.</Notice>}
      <Button
        label="Speichern und starten"
        stretch
        busy={status === 'starting'}
        onPress={() => void start()}
      />
      <Button
        label="Speichern"
        variant="secondary"
        stretch
        compact
        busy={status === 'saving'}
        onPress={() => void save()}
      />
      {confirmDelete ? (
        <ConfirmPanel
          text="Die Routine wird gelöscht. Deine bisherigen Workouts daraus bleiben im Verlauf."
          confirmLabel="Löschen"
          cancelLabel="Behalten"
          onConfirm={remove}
          onCancel={() => {
            setConfirmDelete(false);
          }}
        />
      ) : (
        <Button
          ref={trigger}
          label="Routine löschen"
          variant="danger"
          onPress={() => {
            setConfirmDelete(true);
          }}
        />
      )}
    </Screen>
  );
}
