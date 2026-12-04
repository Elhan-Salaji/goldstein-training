/**
 * Moderation (#105): Meldungen aus der Community abweisen, Kommentare
 * ausblenden oder Konten sperren. Sperren beendet alle Sitzungen der Person
 * sofort und verhindert neue Anmeldungen. Alles steht im Audit-Log.
 */
import type { Report } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../lib/api.ts';
import { berlinDay, formatShortDay } from '../../lib/format.ts';
import {
  Body,
  Button,
  Chip,
  colors,
  ErrorText,
  Heading,
  Loading,
  Screen,
} from '../../ui/components.tsx';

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
  const [confirmBan, setConfirmBan] = useState<Report | null>(null);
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

  const decide = (report: Report, decision: 'dismiss' | 'hide' | 'ban') => {
    setBusy(`${report.id}:${decision}`);
    setError('');
    network('POST', `/admin/reports/${report.id}/decision`, { decision })
      .then(async () => {
        setConfirmBan(null);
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
      <View style={styles.header}>
        <Heading>Meldungen</Heading>
        <View style={styles.actions}>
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
        </View>
      </View>
      <View style={styles.actions}>
        {STATUS.map(([value, label]) => (
          <Chip
            key={value}
            label={label}
            selected={status === value}
            onPress={() => {
              setStatus(value);
            }}
          />
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      {confirmBan !== null && (
        <View style={styles.confirm}>
          <Body>
            {who(confirmBan.targetUser)} sperren? Alle Sitzungen enden sofort, eine neue Anmeldung
            ist nicht möglich. Die Sperre lässt sich unter „Sperren“ wieder aufheben.
          </Body>
          <View style={styles.actions}>
            <Button
              label="Konto sperren"
              variant="danger"
              busy={busy === `${confirmBan.id}:ban`}
              onPress={() => {
                decide(confirmBan, 'ban');
              }}
            />
            <Button
              label="Abbrechen"
              variant="secondary"
              onPress={() => {
                setConfirmBan(null);
              }}
            />
          </View>
        </View>
      )}
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Keine Meldungen.</Body>
      ) : (
        list.map((report) => (
          <View key={report.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.badge}>{TARGET_LABELS[report.targetType]}</Text>
              <Text style={styles.meta}>
                {formatShortDay(berlinDay(new Date(report.createdAt)))} · gemeldet von{' '}
                {who(report.reporter)} · betrifft {who(report.targetUser)}
              </Text>
              {report.targetBanned && <Text style={[styles.badge, styles.banned]}>gesperrt</Text>}
            </View>
            <Text style={styles.preview}>{report.preview}</Text>
            <Text style={styles.meta}>Grund: {report.reason}</Text>
            {report.status === 'open' && (
              <View style={styles.actions}>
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
                    accessibilityLabel={`Kommentar „${report.preview}“ ausblenden`}
                    busy={busy === `${report.id}:hide`}
                    onPress={() => {
                      decide(report, 'hide');
                    }}
                  />
                )}
                {report.targetUser !== null && !report.targetBanned && (
                  <Button
                    label="Sperren"
                    variant="danger"
                    accessibilityLabel={`${who(report.targetUser)} sperren`}
                    onPress={() => {
                      setConfirmBan(report);
                    }}
                  />
                )}
              </View>
            )}
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
  card: {
    gap: 8,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  badge: {
    color: colors.accent,
    fontSize: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textTransform: 'uppercase',
  },
  banned: { color: colors.danger, borderColor: colors.danger },
  preview: { color: colors.text, fontSize: 15 },
  meta: { color: colors.muted, fontSize: 13 },
});
