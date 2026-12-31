/** Unter der Sperrmeldung der Anmeldung: das gesperrte Konto löschen. */
import { useState } from 'react';
import { errorText } from '../lib/api.ts';
import { rememberFocus, useReturnFocus } from '../ui/a11y.ts';
import { Button, Field } from '../ui/components.tsx';
import { ConfirmPanel } from '../ui/feedback.tsx';
import { PRESS_DELAY_MS } from '../ui/press-guard.ts';
import { deleteBannedAccount } from './banned.ts';

export function BannedAccount({
  email,
  onDeleted,
}: {
  email: string;
  onDeleted: (localDataRemoved: boolean) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  // Neu abgefragt, nicht aus der Anmeldung übernommen; nur bis zum Schließen im Speicher.
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trigger = useReturnFocus(confirming);

  const remove = () => {
    if (busy) return;
    if (password === '') {
      setMissing(true);
      return;
    }
    const restoreFocus = rememberFocus();
    setBusy(true);
    setError('');
    deleteBannedAccount(email, password)
      .then(async (localDataRemoved) => {
        // Folgetipps treffen noch den gesperrten Button, nicht das, was nachrückt.
        await new Promise((done) => setTimeout(done, PRESS_DELAY_MS));
        onDeleted(localDataRemoved);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        setBusy(false);
        restoreFocus();
      });
  };

  if (!confirming) {
    return (
      <Button
        ref={trigger}
        label="Konto löschen"
        variant="danger"
        onPress={() => {
          setConfirming(true);
        }}
      />
    );
  }
  return (
    <ConfirmPanel
      text={`Das löscht das Konto ${email} mit deinen Trainingsdaten sofort und endgültig. Möchtest du vorher eine Kopie deiner Daten, schreib an info@goldsteinpt.de.`}
      confirmLabel="Konto endgültig löschen"
      cancelLabel="Abbrechen"
      stacked
      busy={busy}
      error={error}
      onConfirm={remove}
      onCancel={() => {
        setConfirming(false);
        setPassword('');
        setMissing(false);
        setError('');
      }}
    >
      <Field
        label="Passwort zur Bestätigung"
        required
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          setMissing(false);
        }}
        secureTextEntry
        autoComplete="current-password"
        maxLength={128}
        error={missing ? 'Bitte gib dein Passwort ein.' : undefined}
      />
    </ConfirmPanel>
  );
}
