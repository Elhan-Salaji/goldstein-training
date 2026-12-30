/**
 * Moderation (#105): Meldungen aus der Community abweisen, Kommentare
 * ausblenden oder Konten sperren. Sperren beendet alle Sitzungen der Person
 * sofort und verhindert neue Anmeldungen. Alles steht im Audit-Log.
 */
import type { Report } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, type TextInstance } from 'react-native';
import { excerpt, reportSubject, TARGET_LABELS, who } from '../../admin/report-subject.ts';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { Card } from '../../ui/Card.tsx';
import { ClampedText } from '../../ui/ClampedText.tsx';
import { Body, Button, Chip, Field, Heading, Loading, Row, Screen } from '../../ui/components.tsx';
import { SettledRows } from '../../ui/SettledRows.tsx';
import { moveFocus } from '../../ui/a11y.ts';
import { Badge, ConfirmPanel, EmptyState, LoadError } from '../../ui/feedback.tsx';
import { useConfirm } from '../../ui/use-confirm.ts';
import { color, space, type } from '../../ui/theme.ts';
import { longTextProps, longTextStyle } from '../../ui/long-text.ts';

const STATUS = [
  ['open', 'Offen'],
  ['resolved', 'Erledigt'],
  ['dismissed', 'Abgewiesen'],
] as const;
type Status = (typeof STATUS)[number][0];

export default function ReportsScreen() {
  const [status, setStatus] = useState<Status>('open');
  const [list, setList] = useState<Report[] | null>(null);
  // Jede Entscheidung fragt nach. Ausblenden und Sperren brauchen eine Begründung, sie
  // geht per Mail an die betroffene Person (#115, Digital Services Act).
  const confirm = useConfirm(
    (entry: { report: Report; decision: 'dismiss' | 'hide' | 'ban' }) =>
      `${entry.report.id}:${entry.decision}`,
  );
  const heading = useRef<TextInstance>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setList(await network<Report[]>('GET', `/admin/reports?status=${status}`));
  }, [status]);

  useEffect(() => {
    setList(null);
    load().catch((caught: unknown) => {
      setError(errorText(caught));
    });
  }, [load]);

  const decide = (report: Report, decision: 'dismiss' | 'hide' | 'ban', why = '') => {
    setBusy(`${report.id}:${decision}`);
    setError('');
    network(
      'POST',
      `/admin/reports/${report.id}/decision`,
      decision === 'dismiss' ? { decision } : { decision, reason: why },
    )
      .then(async () => {
        // Die Buttons der Meldung verschwinden: Fokus auf die Überschrift.
        confirm.done();
        moveFocus(heading.current);
        await load();
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  return (
    <Screen wide>
      <Heading ref={heading}>Meldungen</Heading>
      <Row>
        <Button
          label="Sperren"
          variant="secondary"
          onPress={() => {
            router.push('/admin/sperren');
          }}
        />
        <Button
          label="Übungen"
          variant="secondary"
          onPress={() => {
            router.push('/admin/uebungen');
          }}
        />
      </Row>
      <Row label="Status">
        {STATUS.map(([value, label]) => (
          <Chip
            key={value}
            single
            label={label}
            selected={status === value}
            onPress={() => {
              setStatus(value);
            }}
          />
        ))}
      </Row>
      <LoadError
        message={error}
        onRetry={
          list === null
            ? () => {
                setError('');
                load().catch((caught: unknown) => {
                  setError(errorText(caught));
                });
              }
            : undefined
        }
      />
      {confirm.target !== null && (
        <ConfirmPanel
          key={confirm.round}
          text={`${
            confirm.target.decision === 'dismiss'
              ? `Meldung zu ${reportSubject(confirm.target.report)} abweisen? Sie lässt sich nicht wieder öffnen, die meldende Person bekommt eine E-Mail.`
              : confirm.target.decision === 'ban'
                ? `${who(confirm.target.report.targetUser)} sperren? Alle Sitzungen enden sofort, eine neue Anmeldung ist nicht möglich. Die Sperre lässt sich unter „Sperren“ wieder aufheben.`
                : 'Kommentar ausblenden? Andere sehen ihn danach nicht mehr, nur die Person, die ihn geschrieben hat.'
          } Gemeldet: „${excerpt(confirm.target.report.preview)}“`}
          confirmLabel={
            {
              dismiss: 'Meldung abweisen',
              hide: 'Kommentar ausblenden',
              ban: 'Konto sperren',
            }[confirm.target.decision]
          }
          cancelLabel="Abbrechen"
          busy={busy === `${confirm.target.report.id}:${confirm.target.decision}`}
          onConfirm={() => {
            if (confirm.target === null) return;
            decide(confirm.target.report, confirm.target.decision, reason.trim());
          }}
          onCancel={confirm.cancel}
        >
          {confirm.target.decision !== 'dismiss' && (
            <>
              <Field
                label="Begründung"
                value={reason}
                onChangeText={setReason}
                multiline
                maxLength={1000}
              />
              <Body muted>
                Die Begründung geht per E-Mail an die betroffene Person. Nenne den Verstoß gegen die
                Community-Regeln, keine Daten der meldenden Person.
              </Body>
            </>
          )}
        </ConfirmPanel>
      )}
      <SettledRows count={list?.length} style={styles.reports}>
        {list === null ? (
          error === '' && <Loading />
        ) : list.length === 0 ? (
          <EmptyState icon="check">Keine Meldungen.</EmptyState>
        ) : (
          list.map((report) => (
            <Card key={report.id}>
              <Row>
                <Badge>{TARGET_LABELS[report.targetType]}</Badge>
                {report.targetBanned && <Badge tone="danger">gesperrt</Badge>}
              </Row>
              <Text style={styles.meta}>
                {formatShortDay(berlinDay(new Date(report.createdAt)))} · gemeldet von{' '}
                {who(report.reporter)} · betrifft {who(report.targetUser)}
              </Text>
              {/* Bei Profilen und Workouts mehrzeilig: Name, Anzeigename, Text, Übungen. */}
              <ClampedText
                text={report.preview}
                subject={reportSubject(report)}
                style={styles.preview}
              />
              <Text {...longTextProps} style={[styles.meta, longTextStyle]}>
                Grund: {report.reason}
              </Text>
              {report.status === 'open' && (
                <Row>
                  <Button
                    label="Abweisen"
                    variant="secondary"
                    accessibilityLabel={`Meldung zu ${reportSubject(report)} abweisen`}
                    {...(confirm.isAsked(`${report.id}:dismiss`) ? { ref: confirm.trigger } : {})}
                    onPress={() => {
                      confirm.ask({ report, decision: 'dismiss' });
                    }}
                  />
                  {report.targetType === 'comment' && (
                    <Button
                      label="Ausblenden"
                      variant="secondary"
                      accessibilityLabel={`${reportSubject(report)} ausblenden`}
                      {...(confirm.isAsked(`${report.id}:hide`) ? { ref: confirm.trigger } : {})}
                      onPress={() => {
                        setReason(report.reason);
                        confirm.ask({ report, decision: 'hide' });
                      }}
                    />
                  )}
                  {report.targetUser !== null && !report.targetBanned && (
                    <Button
                      label="Sperren"
                      variant="danger"
                      accessibilityLabel={`${who(report.targetUser)} sperren (${reportSubject(report)})`}
                      {...(confirm.isAsked(`${report.id}:ban`) ? { ref: confirm.trigger } : {})}
                      onPress={() => {
                        setReason(report.reason);
                        confirm.ask({ report, decision: 'ban' });
                      }}
                    />
                  )}
                </Row>
              )}
            </Card>
          ))
        )}
      </SettledRows>
    </Screen>
  );
}

const styles = StyleSheet.create({
  reports: { gap: space[4] },
  preview: { ...type.body, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
