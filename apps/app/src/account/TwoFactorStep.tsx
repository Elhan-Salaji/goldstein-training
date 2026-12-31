/**
 * Zweiter Schritt der Anmeldung: Code aus der Authenticator-App oder einer der
 * Ersatzcodes. Gleich in Web und App.
 */
import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { api, ApiError, errorText } from '../lib/api.ts';
import { Card } from '../ui/Card.tsx';
import { Button, Field } from '../ui/components.tsx';
import { LoadError } from '../ui/feedback.tsx';
import { useRequestReveal } from '../ui/reveal.ts';
import { color, space, type } from '../ui/theme.ts';
import {
  backupCode,
  type CodeKind,
  codeProblem,
  totpInput,
  VERIFY_PATHS,
  verifyFailure,
} from './two-factor.ts';

const BACKUP_HELP =
  'Gib einen der Ersatzcodes ein, die du beim Einrichten bekommen hast. Jeder gilt einmal. ' +
  'Er hat zehn Zeichen in zwei Fünfergruppen mit Bindestrich, Groß- und Kleinschreibung zählen.';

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
  const input = useRef<{ focus: () => void }>(null);

  // Nach einer Meldung ohne Feld (offline, Server, Sperre) zurück ins Feld.
  useEffect(() => {
    if (error !== '') input.current?.focus();
  }, [error]);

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
        else if (failure.where === 'field') {
          // Ein falscher Code hilft nicht weiter, der nächste braucht ein leeres Feld.
          setValue('');
          atField(failure.message);
        } else setError(failure.message);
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
            <Field
              key="totp"
              focusRef={input}
              description="Gib den sechsstelligen Code aus deiner Authenticator-App ein."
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
            <Field
              key="backup"
              focusRef={input}
              description={BACKUP_HELP}
              label="Ersatzcode"
              required
              value={value}
              onChangeText={setValue}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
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
        <Text style={styles.help}>
          Kein Zugriff auf App und Ersatzcodes? Schreib an{' '}
          <Link href="mailto:info@goldsteinpt.de" style={styles.mail}>
            info@goldsteinpt.de
          </Link>
          . Wir prüfen zuerst, ob das Konto dir gehört.
        </Text>
      </Card>
      <Button
        label="Zurück zur Anmeldung"
        variant="quiet"
        onPress={() => {
          onRestart('');
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4] },
  help: { ...type.bodySmall, color: color.textSecondary },
  mail: { color: color.accent, textDecorationLine: 'underline' },
});
