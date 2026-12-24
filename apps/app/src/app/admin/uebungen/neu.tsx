import { exerciseCreateSchema, type ExerciseDetail, type MasterData } from '@gt/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ExerciseEditor } from '../../../admin/ExerciseEditor.tsx';
import { emptyForm, toCreatePayload } from '../../../exercises/exercise-form.ts';
import { api, ApiError, errorText, type FieldError } from '../../../lib/api.ts';
import { Button, Heading, Loading, Row, Screen } from '../../../ui/components.tsx';
import { LoadError } from '../../../ui/feedback.tsx';
import { useReveal } from '../../../ui/reveal.ts';

export default function NewExercise() {
  const [masterData, setMasterData] = useState<MasterData | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reveal = useReveal();

  useEffect(() => {
    api<MasterData>('GET', '/master-data')
      .then(setMasterData)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  const save = () => {
    const payload = toCreatePayload(form);
    const check = exerciseCreateSchema.safeParse(payload);
    if (!check.success) {
      setFields(check.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
      reveal.request();
      return;
    }
    setBusy(true);
    setError('');
    api<ExerciseDetail>('POST', '/admin/exercises', payload)
      .then((created) => {
        router.replace(`/admin/uebungen/${created.id}`);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
        reveal.request();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen wide reveal={reveal}>
      <Heading>Neue Übung</Heading>
      {masterData === null ? (
        error === '' ? (
          <Loading />
        ) : (
          <LoadError message={error} />
        )
      ) : (
        <>
          <ExerciseEditor form={form} onChange={setForm} masterData={masterData} errors={fields} />
          <LoadError message={error} />
          <Row>
            <Button label="Anlegen" onPress={save} busy={busy} />
            <Button label="Abbrechen" variant="secondary" onPress={() => router.back()} />
          </Row>
        </>
      )}
    </Screen>
  );
}
