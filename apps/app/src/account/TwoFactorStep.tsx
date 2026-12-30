/**
 * Zweiter Schritt der Anmeldung: Code aus der Authenticator-App oder einer der
 * Ersatzcodes. Gleich in Web und App.
 */
import { useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { api, ApiError, errorText } from '../lib/api.ts';
import { Card } from '../ui/Card.tsx';
import { Body, Button, Field } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { useRequestReveal } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';
import {
  backupCode,
  type CodeKind,
  codeProblem,
  totpInput,
  VERIFY_PATHS,
  verifyFailure,
} from './two-factor.ts';

export function TwoFactorStep({
  onDone,
  onRestart,
}: {
  onDone: (kind: CodeKind) => Promise<void>;
  /** Zurück zum ersten Schritt, mit Hinweis, wenn der Vorgang verfallen ist. */
  onRestart: (notice: string) => void;
}) {
  const [kind, setKind] = useState<CodeKind>('totp');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const reveal = useRequestReveal();

  const atField = (message: string) => {
    setFieldError(message);
    reveal();
  };

  const submit = () => {
    if (busy) return;
    setError('');
    setFieldError('');
    const problem = codeProblem(kind, value);
    if (problem !== null) {
      atField(problem);
      return;
    }
    setBusy(true);
    api('POST', VERIFY_PATHS[kind], { code: kind === 'totp' ? value : backupCode(value) })
      .then(() => onDone(kind))
      .catch((caught: unknown) => {
        const failure = verifyFailure(
          caught instanceof ApiError ? caught : { message: errorText(caught) },
        );
        if (failure.where === 'restart') onRestart(failure.message);
        else if (failure.where === 'field') atField(failure.message);
        else setError(failure.message);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const change = (next: CodeKind) => {
    setKind(next);
    setValue('');
    setFieldError('');
    setError('');
  };

  return (
    <>
      <Card style={styles.form}>
        {kind === 'totp' ? (
          <>
            <Body muted>Gib den sechsstelligen Code aus deiner Authenticator-App ein.</Body>
            <Field
              key="totp"
              label="Code"
              required
              value={value}
              onChangeText={(text) => {
                setValue(totpInput(text));
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              onSubmitEditing={submit}
              submitBehavior="submit"
              blurOnSubmit={false}
              autoFocus
              error={fieldError}
            />
          </>
        ) : (
          <>
            <Body muted>
              Gib einen der Ersatzcodes ein, die du beim Einrichten bekommen hast. Jeder gilt
              einmal.
            </Body>
            <Field
              key="backup"
              label="Ersatzcode"
              required
              value={value}
              onChangeText={setValue}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={Platform.OS === 'web' ? 'off' : undefined}
              spellCheck={false}
              onSubmitEditing={submit}
              submitBehavior="submit"
              blurOnSubmit={false}
              autoFocus
              error={fieldError}
            />
          </>
        )}
        <LoadError message={error} />
        <Button label="Bestätigen" stretch onPress={submit} busy={busy} />
        <Button
          label={kind === 'totp' ? 'Ersatzcode verwenden' : 'Code aus der App verwenden'}
          variant="secondary"
          stretch
          onPress={() => {
            change(kind === 'totp' ? 'backup' : 'totp');
          }}
        />
      </Card>
      <Button
        label="Zurück zur Anmeldung"
        variant="quiet"
        role="link"
        onPress={() => {
          onRestart('');
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
});
