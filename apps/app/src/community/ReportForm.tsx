/**
 * Zweiter Schritt beim Melden, im selben Blatt wie die Gründe: freiwillige
 * Begründung, absenden, Eingangsbestätigung.
 */
import { REPORT_TARGETS, type ReportReceipt } from '@gt/contracts';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorText, network } from '../lib/api.ts';
import { announce, moveFocus } from '../ui/a11y.ts';
import { Body, Button, Field } from '../ui/components.tsx';
import { LoadError, Notice } from '../ui/feedback.tsx';
import { RevealContext, useRevealScope } from '../ui/reveal.ts';
import { space } from '../ui/theme.ts';
import { DETAILS_HINT, detailsLabel, receiptText, SUPPLEMENTED } from './report.ts';

export interface ReportTarget {
  targetType: (typeof REPORT_TARGETS)[number];
  targetId: string;
  reason: string;
}

export function ReportForm({ target, onClose }: { target: ReportTarget; onClose: () => void }) {
  const [details, setDetails] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<ReportReceipt | null>(null);
  // Eigener Bereich: Das Blatt liegt über der Seite, das Feld bekommt hier den Fokus.
  const scope = useRevealScope(undefined);

  const send = () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setFieldError('');
    network<ReportReceipt>('POST', '/reports', { ...target, details })
      .then(setReceipt)
      .catch((caught: unknown) => {
        const field =
          caught instanceof ApiError
            ? caught.fields.find((entry) => entry.field === 'details')
            : undefined;
        if (field === undefined) setError(errorText(caught));
        else {
          setFieldError(field.message);
          scope.reveal.request();
        }
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <ScrollView
      ref={scope.scroll}
      style={styles.scroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    >
      <View ref={scope.content} style={styles.content}>
        <RevealContext.Provider value={scope.reveal}>
          {receipt === null ? (
            <>
              <Body>Grund: {target.reason}</Body>
              <Field
                label={detailsLabel(target.reason)}
                value={details}
                onChangeText={setDetails}
                multiline
                raised
                autoFocus
                error={fieldError}
              />
              <Body muted>{DETAILS_HINT}</Body>
              <LoadError message={error} />
              <Button label="Meldung absenden" stretch busy={busy} onPress={send} />
              <Button label="Abbrechen" variant="secondary" stretch compact onPress={onClose} />
            </>
          ) : (
            <>
              {receipt.supplemented === true && <Body>{SUPPLEMENTED}</Body>}
              <Notice kind="success">{receiptText(receipt.receivedAt)}</Notice>
              <Button
                ref={(node) => {
                  if (node === null) return;
                  moveFocus(node);
                  // Ein neu eingefügter Status wird im Browser oft nicht vorgelesen.
                  if (Platform.OS === 'web') announce(receiptText(receipt.receivedAt));
                }}
                label="Schließen"
                stretch
                onPress={onClose}
              />
            </>
          )}
        </RevealContext.Provider>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { gap: space[3] },
});
