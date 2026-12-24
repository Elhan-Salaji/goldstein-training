/** Neue Routine anlegen. */
import type { RoutineDetail } from '@gt/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { api, ApiError, errorText, type FieldError } from '../../lib/api.ts';
import { metricsByType } from '../../lib/master-data.ts';
import { emptyForm, formProblems, type RoutineForm, toInput } from '../../routines/form.ts';
import { RoutineEditor } from '../../routines/RoutineEditor.tsx';
import { Button, Loading, Screen } from '../../ui/components.tsx';
import { LoadError } from '../../ui/feedback.tsx';
import { useReveal } from '../../ui/reveal.ts';
import type { MetricsByType } from '../../workout/draft.ts';

export default function NewRoutineScreen() {
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [form, setForm] = useState<RoutineForm>(emptyForm);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reveal = useReveal();

  useEffect(() => {
    metricsByType()
      .then(setByType)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  if (byType === null) {
    return <Screen>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }

  const save = () => {
    const problems = formProblems(form, byType);
    setFields(problems);
    if (problems.length > 0) {
      setError('Bitte prüfe die markierten Felder.');
      reveal.request();
      return;
    }
    setBusy(true);
    setError('');
    api<RoutineDetail>('POST', '/routines', toInput(form, byType))
      .then((created) => {
        router.replace(`/routinen/${created.id}`);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
        reveal.request();
        setBusy(false);
      });
  };

  return (
    <Screen reveal={reveal}>
      <Stack.Screen options={{ title: 'Neue Routine' }} />
      <RoutineEditor form={form} byType={byType} errors={fields} onChange={setForm} />
      <LoadError message={error} />
      <Button label="Routine speichern" stretch busy={busy} onPress={save} />
    </Screen>
  );
}
