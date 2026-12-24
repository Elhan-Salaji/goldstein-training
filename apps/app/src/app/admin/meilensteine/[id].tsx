import { type AdminMilestone, milestoneUpdateSchema } from '@gt/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { MilestoneEditor } from '../../../admin/MilestoneEditor.tsx';
import {
  fromMilestone,
  type MilestoneForm,
  toUpdatePayload,
} from '../../../admin/milestone-form.ts';
import { api, ApiError, errorText, type FieldError } from '../../../lib/api.ts';
import { Button, Heading, Loading, Row, Screen } from '../../../ui/components.tsx';
import { LoadError, Notice } from '../../../ui/feedback.tsx';
import { useReveal } from '../../../ui/reveal.ts';

export default function EditMilestone() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [original, setOriginal] = useState<MilestoneForm | null>(null);
  const [form, setForm] = useState<MilestoneForm | null>(null);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const reveal = useReveal();

  useEffect(() => {
    api<AdminMilestone>('GET', `/admin/milestones/${id}`)
      .then((milestone) => {
        const loaded = fromMilestone(milestone);
        setOriginal(loaded);
        setForm(loaded);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  if (form === null || original === null) {
    return <Screen wide>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }

  const save = () => {
    const payload = toUpdatePayload(form, original);
    if (Object.keys(payload).length === 0) {
      setSaved(true);
      return;
    }
    const check = milestoneUpdateSchema.safeParse(payload);
    if (!check.success) {
      setFields(check.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
      reveal.request();
      return;
    }
    setBusy(true);
    setError('');
    setSaved(false);
    api<AdminMilestone>('PATCH', `/admin/milestones/${id}`, payload)
      .then((updated) => {
        const loaded = fromMilestone(updated);
        setOriginal(loaded);
        setForm(loaded);
        setFields([]);
        setSaved(true);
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
      <Heading>{original.name}</Heading>
      <MilestoneEditor
        form={form}
        onChange={(next) => {
          setForm(next);
          setSaved(false);
        }}
        errors={fields}
        isNew={false}
      />
      <LoadError message={error} />
      {saved && <Notice kind="success">Gespeichert.</Notice>}
      <Row>
        <Button label="Speichern" onPress={save} busy={busy} />
        <Button
          label="Zur Liste"
          variant="secondary"
          onPress={() => router.replace('/admin/meilensteine')}
        />
      </Row>
    </Screen>
  );
}
