/** Kontoname ändern (Art. 16 DSGVO). Er steht in den Mails an die Person. */
import { userNameSchema } from '@gt/contracts';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, type ViewInstance } from 'react-native';
import { api, ApiError, errorText } from '../lib/api.ts';
import { announce, moveFocus } from '../ui/a11y.ts';
import { Card, CardList, ListRow } from '../ui/Card.tsx';
import { Button, Field } from '../ui/components.tsx';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { useRequestReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';
import { nameProblem } from './forms.ts';

export function NameForm({
  current,
  onSaved,
}: {
  current: string;
  onSaved: () => Promise<unknown>;
}) {
  // null: unverändert, das Feld zeigt den gespeicherten Namen.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [nameError, setNameError] = useState('');
  const [error, setError] = useState('');
  const requestReveal = useRequestReveal();
  const button = useRef<ViewInstance>(null);
  // Der Button ist beim Speichern gesperrt, im Browser fällt der Fokus dabei auf die Seite.
  const refocus = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    moveFocus(button.current);
  }, [busy]);
  const value = draft ?? current;

  const showNameError = (message: string) => {
    // Dieselbe Meldung noch einmal: erneut ansagen, sonst bliebe der Druck stumm.
    if (message === nameError) announce(message);
    setNameError(message);
    requestReveal();
  };

  const save = (fromButton = false) => {
    if (busy) return;
    setSaved(false);
    setError('');
    const problem = nameProblem(value);
    if (problem !== null) {
      showNameError(problem);
      return;
    }
    const name = userNameSchema.parse(value);
    setNameError('');
    setBusy(true);
    // Nur im Web: Am Gerät würde der Fokussprung die Erfolgsmeldung übertönen.
    refocus.current = fromButton && Platform.OS === 'web';
    api('POST', '/api/auth/update-user', { name })
      .then(async () => {
        setDraft(name);
        setSaved(true);
        // Gespeichert ist er; ohne Netz zeigt die Seite den neuen Stand beim nächsten Laden.
        await onSaved().catch(() => undefined);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.code === 'INVALID_NAME') {
          refocus.current = false;
          showNameError(caught.message);
        } else setError(errorText(caught));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <>
      <Card style={styles.form}>
        <Field
          label="Name"
          required
          value={value}
          onChangeText={(text) => {
            setDraft(text);
            setSaved(false);
          }}
          autoComplete="name"
          // Enter speichert, der Fokus bleibt im Feld. React Native Web kennt nur `blurOnSubmit`.
          submitBehavior="submit"
          blurOnSubmit={false}
          onSubmitEditing={() => {
            save();
          }}
          error={nameError === '' ? undefined : nameError}
          hint="Steht in E-Mails an dich. Ab einer Trainer-Anfrage sehen Trainer und Kunde gegenseitig Kontoname und E-Mail-Adresse. Den Community-Namen änderst du im Community-Profil."
          quietHint
        />
        {saved && <Notice kind="success">Dein Name ist gespeichert.</Notice>}
        <LoadError message={error} />
        <Button
          ref={button}
          label="Speichern"
          stretch
          onPress={() => {
            save(true);
          }}
          busy={busy}
        />
      </Card>
      <CardList>
        <ListRow role="link" href="/community/profil" title="Zum Community-Profil" />
      </CardList>
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
