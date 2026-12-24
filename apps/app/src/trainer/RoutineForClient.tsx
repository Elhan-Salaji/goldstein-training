/**
 * Routine für einen Kunden anlegen oder eine zugewiesene ändern. Nur mit
 * gemeinsamen Übungen, der Ordner bleibt beim Kunden.
 */
import type { RoutineDetail } from '@gt/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ApiError, errorText, type FieldError, network } from '../lib/api.ts';
import { metricsByType } from '../lib/master-data.ts';
import {
  emptyForm,
  formProblems,
  fromRoutine,
  type RoutineForm,
  toInput,
} from '../routines/form.ts';
import { RoutineEditor } from '../routines/RoutineEditor.tsx';
import { Body, Button, Heading, Loading, Screen, TextLink } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { useReveal } from '../ui/reveal.ts';
import type { MetricsByType } from '../workout/draft.ts';

export function RoutineForClient({
  clientId,
  routineId,
}: {
  clientId: string;
  /** Ohne ID: neue Routine zuweisen. */
  routineId?: string;
}) {
  const base = `/trainer/clients/${clientId}/routines`;
  const back = `/trainer/kunde/${clientId}` as const;
  const [byType, setByType] = useState<MetricsByType | null>(null);
  const [form, setForm] = useState<RoutineForm | null>(null);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reveal = useReveal();

  useEffect(() => {
    Promise.all([
      metricsByType(),
      routineId === undefined
        ? Promise.resolve(null)
        : network<RoutineDetail>('GET', `${base}/${routineId}`),
    ])
      .then(([types, detail]) => {
        setByType(types);
        setForm(detail === null ? emptyForm() : fromRoutine(detail, types));
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [base, routineId]);

  if (form === null || byType === null) {
    return <Screen wide>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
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
    const input = toInput(form, byType);
    (routineId === undefined
      ? network<RoutineDetail>('POST', base, input)
      : network<RoutineDetail>('PUT', `${base}/${routineId}`, input)
    )
      .then(() => {
        router.replace(back);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
        reveal.request();
        setBusy(false);
      });
  };

  return (
    <Screen wide reveal={reveal}>
      <TextLink href={back}>← Zum Kunden</TextLink>
      <Heading>{routineId === undefined ? 'Routine zuweisen' : 'Zugewiesene Routine'}</Heading>
      <Body muted>
        Der Kunde sieht die Routine sofort in seiner App, markiert als „vom Trainer“.
      </Body>
      <RoutineEditor
        form={form}
        byType={byType}
        errors={fields}
        onChange={setForm}
        exerciseScope="global"
      />
      <LoadError message={error} />
      <Button
        label={routineId === undefined ? 'Zuweisen' : 'Änderungen speichern'}
        stretch
        busy={busy}
        onPress={save}
      />
    </Screen>
  );
}
