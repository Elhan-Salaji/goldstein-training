/**
 * Moderation (#105): Meldungen aus der Community abweisen, Kommentare
 * ausblenden oder Konten sperren. Sperren beendet alle Sitzungen der Person
 * sofort und verhindert neue Anmeldungen. Alles steht im Audit-Log.
 */
import type { Report } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import { Card } from '../../ui/Card.tsx';
import { Body, Button, Chip, Field, Heading, Loading, Row, Screen } from '../../ui/components.tsx';
import { Badge, EmptyState, LoadError } from '../../ui/feedback.tsx';
import { color, space, type } from '../../ui/theme.ts';

const STATUS = [
  ['open', 'Offen'],
  ['resolved', 'Erledigt'],
  ['dismissed', 'Abgewiesen'],
] as const;
type Status = (typeof STATUS)[number][0];

const TARGET_LABELS: Record<Report['targetType'], string> = {
  comment: 'Kommentar',
  workout: 'Workout',
  user: 'Profil',
};

const who = (person: Report['reporter']) =>
  person === null
    ? 'unbekannt'
    : person.username === ''
      ? person.displayName
      : `@${person.username}`;

export default function ReportsScreen() {
  const [status, setStatus] = useState<Status>('open');
  const [list, setList] = useState<Report[] | null>(null);
  // Ausblenden und Sperren brauchen eine Begründung, sie geht per Mail an die
  // betroffene Person (#115, Digital Services Act).
  const [pending, setPending] = useState<{ report: Report; decision: 'hide' | 'ban' } | null>(null);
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
        setPending(null);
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
      <Heading>Meldungen</Heading>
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
      {pending !== null && (
        <Card variant="danger" style={styles.confirm}>
          <Body>
            {pending.decision === 'ban'
              ? `${who(pending.report.targetUser)} sperren? Alle Sitzungen enden sofort, eine neue Anmeldung ist nicht möglich. Die Sperre lässt sich unter „Sperren“ wieder aufheben.`
              : 'Kommentar ausblenden? Andere sehen ihn danach nicht mehr, nur die Person, die ihn geschrieben hat.'}
          </Body>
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
          <Row>
            <Button
              label={pending.decision === 'ban' ? 'Konto sperren' : 'Kommentar ausblenden'}
              variant="danger"
              busy={busy === `${pending.report.id}:${pending.decision}`}
              onPress={() => {
                decide(pending.report, pending.decision, reason.trim());
              }}
            />
            <Button
              label="Abbrechen"
              variant="secondary"
              onPress={() => {
                setPending(null);
              }}
            />
          </Row>
        </Card>
      )}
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
            <Text style={styles.preview}>{report.preview}</Text>
            <Text style={styles.meta}>Grund: {report.reason}</Text>
            {report.status === 'open' && (
              <Row>
                <Button
                  label="Abweisen"
                  variant="secondary"
                  accessibilityLabel={`Meldung zu „${report.preview}“ abweisen`}
                  busy={busy === `${report.id}:dismiss`}
                  onPress={() => {
                    decide(report, 'dismiss');
                  }}
                />
                {report.targetType === 'comment' && (
                  <Button
                    label="Ausblenden"
                    variant="secondary"
                    accessibilityLabel={`Kommentar „${report.preview}“ ausblenden`}
                    onPress={() => {
                      setReason(report.reason);
                      setPending({ report, decision: 'hide' });
                    }}
                  />
                )}
                {report.targetUser !== null && !report.targetBanned && (
                  <Button
                    label="Sperren"
                    variant="danger"
                    accessibilityLabel={`${who(report.targetUser)} sperren`}
                    onPress={() => {
                      setReason(report.reason);
                      setPending({ report, decision: 'ban' });
                    }}
                  />
                )}
              </Row>
            )}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  confirm: { gap: space[3] },
  preview: { ...type.body, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
