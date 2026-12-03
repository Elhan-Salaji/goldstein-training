import { type AdminMilestone, milestoneUpdateSchema } from '@gt/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { MilestoneEditor } from '../../../admin/MilestoneEditor.tsx';
import {
  fromMilestone,
  type MilestoneForm,
  toUpdatePayload,
} from '../../../admin/milestone-form.ts';
import { api, ApiError, errorText, type FieldError } from '../../../lib/api.ts';
import { Body, Button, ErrorText, Heading, Loading, Screen } from '../../../ui/components.tsx';

export default function EditMilestone() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [original, setOriginal] = useState<MilestoneForm | null>(null);
  const [form, setForm] = useState<MilestoneForm | null>(null);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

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
    return <Screen wide>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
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
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <Screen wide>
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
      <ErrorText>{error}</ErrorText>
      {saved && <Body muted>Gespeichert.</Body>}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button label="Speichern" onPress={save} busy={busy} />
        <Button
          label="Zur Liste"
          variant="secondary"
          onPress={() => router.replace('/admin/meilensteine')}
        />
      </View>
    </Screen>
  );
}
