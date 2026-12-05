import { adminExerciseUpdateSchema, type ExerciseDetail, type MasterData } from '@gt/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { ExerciseEditor } from '../../../admin/ExerciseEditor.tsx';
import {
  type ExerciseForm,
  fromDetail,
  toUpdatePayload,
} from '../../../exercises/exercise-form.ts';
import { api, API_URL, ApiError, errorText, type FieldError } from '../../../lib/api.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Heading,
  Loading,
  Screen,
} from '../../../ui/components.tsx';

export default function EditExercise() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<ExerciseDetail | null>(null);
  const [masterData, setMasterData] = useState<MasterData | null>(null);
  const [initial, setInitial] = useState<ExerciseForm | null>(null);
  const [form, setForm] = useState<ExerciseForm | null>(null);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const show = (loaded: ExerciseDetail) => {
    setDetail(loaded);
    setInitial(fromDetail(loaded));
    setForm(fromDetail(loaded));
    setFields([]);
  };

  useEffect(() => {
    Promise.all([
      api<ExerciseDetail>('GET', `/exercises/${id}`),
      api<MasterData>('GET', '/master-data'),
    ])
      .then(([loaded, master]) => {
        show(loaded);
        setMasterData(master);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [id]);

  const send = (payload: object, message: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    api<ExerciseDetail>('PATCH', `/admin/exercises/${id}`, payload)
      .then((saved) => {
        show(saved);
        setNotice(message);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const save = () => {
    if (initial === null || form === null) return;
    const payload = toUpdatePayload(initial, form);
    if (payload === null) {
      setNotice('Keine Änderungen.');
      return;
    }
    const check = adminExerciseUpdateSchema.safeParse(payload);
    if (!check.success) {
      setFields(check.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
      return;
    }
    send(payload, 'Gespeichert.');
  };

  if (detail === null || masterData === null || form === null) {
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }

  const hidden = detail.status === 'hidden';
  return (
    <Screen wide>
      <Heading>{detail.name === '' ? 'Übung' : detail.name}</Heading>
      {detail.license !== null && (
        <Body muted>
          {`Quelle: wger.de, Lizenz ${detail.license.name ?? 'unbekannt'}` +
            (detail.license.author !== null && detail.license.author !== ''
              ? `, Autor: ${detail.license.author}`
              : '') +
            (detail.modified ? '. Von uns bearbeitet.' : '.') +
            ' Änderungen an Texten bleiben unter derselben Lizenz.'}
        </Body>
      )}
      {hidden && <Body>Diese Übung ist ausgeblendet. Nutzer sehen sie nicht.</Body>}
      {detail.images.length > 0 && (
        <View style={styles.images}>
          {detail.images.map((image) => (
            <View key={image.id} style={styles.image}>
              <Image
                source={{ uri: `${API_URL}${image.thumbnail}` }}
                style={styles.picture}
                resizeMode="contain"
                alt=""
              />
              <Text style={styles.credit}>
                {[
                  image.main ? 'Hauptbild' : null,
                  `Bild: ${image.license.author ?? 'wger.de'}`,
                  image.license.name,
                  image.aiGenerated ? 'KI-generiert' : null,
                ]
                  .filter((part) => part !== null && part !== '')
                  .join(' · ')}
              </Text>
            </View>
          ))}
        </View>
      )}
      <ExerciseEditor form={form} onChange={setForm} masterData={masterData} errors={fields} />
      <ErrorText>{error}</ErrorText>
      {notice !== '' && <Body>{notice}</Body>}
      <View style={styles.actions}>
        <Button label="Speichern" onPress={save} busy={busy} />
        <Button
          label={hidden ? 'Einblenden' : 'Ausblenden'}
          variant="secondary"
          busy={busy}
          onPress={() => {
            send(
              { status: hidden ? 'active' : 'hidden' },
              hidden ? 'Eingeblendet.' : 'Ausgeblendet.',
            );
          }}
        />
        <Button
          label="Zur Liste"
          variant="secondary"
          onPress={() => router.navigate('/admin/uebungen')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  image: { width: 200, gap: 6 },
  // Weiß: Viele wger-Bilder sind Strichzeichnungen mit transparentem Hintergrund.
  picture: { width: 200, height: 200, backgroundColor: '#ffffff' },
  credit: { color: colors.muted, fontSize: 12 },
});
