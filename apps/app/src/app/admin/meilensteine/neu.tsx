import { type AdminMilestone, milestoneCreateSchema } from '@gt/contracts';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { MilestoneEditor } from '../../../admin/MilestoneEditor.tsx';
import { emptyMilestoneForm, toCreatePayload } from '../../../admin/milestone-form.ts';
import { api, ApiError, errorText, type FieldError } from '../../../lib/api.ts';
import { Button, ErrorText, Heading, Screen } from '../../../ui/components.tsx';

export default function NewMilestone() {
  const [form, setForm] = useState(emptyMilestoneForm);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = () => {
    const payload = toCreatePayload(form);
    const check = milestoneCreateSchema.safeParse(payload);
    if (!check.success) {
      setFields(check.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
      return;
    }
    setBusy(true);
    setError('');
    api<AdminMilestone>('POST', '/admin/milestones', payload)
      .then((created) => {
        router.replace(`/admin/meilensteine/${created.id}`);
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
      <Heading>Neuer Meilenstein</Heading>
      <MilestoneEditor form={form} onChange={setForm} errors={fields} isNew />
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button label="Anlegen" onPress={save} busy={busy} />
        <Button label="Abbrechen" variant="secondary" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}
