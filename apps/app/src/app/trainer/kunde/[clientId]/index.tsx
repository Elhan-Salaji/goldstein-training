/**
 * Ein Kunde im Trainer-Bereich: Statistik, Routinen (zuweisen, bearbeiten)
 * und Verlauf. Beenden der Verbindung nimmt dem Trainer den Einblick.
 */
import type { RoutineSummary, TrainerLink, WorkoutSummary } from '@gt/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { errorText, network } from '../../../../lib/api.ts';
import { berlinDay, countLabel } from '../../../../lib/format.ts';
import { MonthReport } from '../../../../stats/MonthReport.tsx';
import { StatsView } from '../../../../stats/StatsView.tsx';
import { activeClient, type ClientLink } from '../../../../trainer/links.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Heading,
  Loading,
  Screen,
  SectionTitle,
  TextLink,
} from '../../../../ui/components.tsx';
import { WorkoutRow } from '../../../../workout/WorkoutRow.tsx';

const PAGE = 20;

export default function ClientScreen() {
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const base = `/trainer/clients/${clientId}`;
  const [link, setLink] = useState<ClientLink | null | undefined>(undefined);
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([]);
  const [month, setMonth] = useState(() => berlinDay(new Date()).slice(0, 7));
  const [more, setMore] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState('');

  const loadWorkouts = useCallback(
    async (before?: string) => {
      const query = new URLSearchParams({ limit: String(PAGE) });
      if (before !== undefined) query.set('before', before);
      const page = await network<WorkoutSummary[]>('GET', `${base}/workouts?${query.toString()}`);
      setWorkouts((previous) => (before === undefined ? page : [...previous, ...page]));
      setMore(page.length === PAGE);
    },
    [base],
  );

  useEffect(() => {
    network<TrainerLink[]>('GET', '/trainer-links')
      .then(async (links) => {
        const found = activeClient(links, clientId) ?? null;
        setLink(found);
        if (found === null) return;
        const [list] = await Promise.all([
          network<RoutineSummary[]>('GET', `${base}/routines`),
          loadWorkouts(),
        ]);
        setRoutines(list);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [base, clientId, loadWorkouts]);

  if (link === undefined) {
    return <Screen wide>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
  }
  if (link === null) {
    return (
      <Screen wide>
        <Heading>Kein aktiver Kunde</Heading>
        <Body muted>Die Verbindung besteht nicht oder wurde beendet.</Body>
        <TextLink href="/trainer">Zur Kundenliste</TextLink>
      </Screen>
    );
  }

  const end = () => {
    network('POST', `/trainer-links/${link.id}/end`)
      .then(() => {
        router.replace('/trainer');
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  const last = workouts.at(-1);

  return (
    <Screen wide>
      <TextLink href="/trainer">← Alle Kunden</TextLink>
      <View style={{ gap: 2 }}>
        <Heading>{link.partner.name}</Heading>
        <Body muted>{link.partner.email}</Body>
      </View>

      <MonthReport
        month={month}
        refreshKey={0}
        path={`${base}/stats/month`}
        onMonthChange={setMonth}
      />

      <View style={{ gap: 12 }}>
        <SectionTitle>Statistik</SectionTitle>
        <StatsView path={`${base}/stats`} />
      </View>

      <View style={{ gap: 8 }}>
        <View style={styles.spread}>
          <SectionTitle>Routinen</SectionTitle>
          <Button
            label="Routine zuweisen"
            onPress={() => {
              router.push(`/trainer/kunde/${clientId}/routine/neu`);
            }}
          />
        </View>
        {routines.length === 0 ? (
          <Body muted>Noch keine Routinen.</Body>
        ) : (
          routines.map((routine) => (
            <RoutineRow key={routine.id} clientId={clientId} routine={routine} />
          ))
        )}
      </View>

      <View style={{ gap: 4 }}>
        <SectionTitle>Verlauf</SectionTitle>
        {workouts.length === 0 ? (
          <Body muted>Noch keine abgeschlossenen Workouts.</Body>
        ) : (
          workouts.map((workout) => (
            <WorkoutRow
              key={workout.id}
              workout={workout}
              href={`/trainer/kunde/${clientId}/workout/${workout.id}`}
            />
          ))
        )}
        {more && last !== undefined && (
          <Button
            label="Ältere laden"
            variant="secondary"
            onPress={() => {
              loadWorkouts(last.startedAt).catch((caught: unknown) => {
                setError(errorText(caught));
              });
            }}
          />
        )}
      </View>

      <ErrorText>{error}</ErrorText>
      {confirmEnd ? (
        <View style={styles.confirm}>
          <Text style={styles.meta}>
            Danach siehst du keine Daten von {link.partner.name} mehr. Zugewiesene Routinen bleiben
            beim Kunden.
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Beenden" variant="danger" onPress={end} />
            <Button
              label="Abbrechen"
              variant="secondary"
              onPress={() => {
                setConfirmEnd(false);
              }}
            />
          </View>
        </View>
      ) : (
        <Button
          label="Verbindung beenden"
          variant="quiet"
          onPress={() => {
            setConfirmEnd(true);
          }}
        />
      )}
    </Screen>
  );
}

function RoutineRow({ clientId, routine }: { clientId: string; routine: RoutineSummary }) {
  const content = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>{routine.name}</Text>
        <Text style={styles.meta}>
          {[countLabel(routine.exerciseCount, 'Übung', 'Übungen'), ...routine.exerciseNames].join(
            ' · ',
          )}
        </Text>
      </View>
      <Text style={[styles.badge, routine.assignedByTrainer && styles.badgeAssigned]}>
        {routine.assignedByTrainer ? 'zugewiesen' : 'eigene'}
      </Text>
    </>
  );
  // Eigene Routinen des Kunden kann der Trainer nur ansehen, nicht ändern.
  if (!routine.assignedByTrainer) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      role="link"
      onPress={() => {
        router.push(`/trainer/kunde/${clientId}/routine/${routine.id}`);
      }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  spread: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  badge: {
    color: colors.muted,
    fontSize: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeAssigned: { color: colors.accent, borderColor: colors.accent },
  confirm: { gap: 10, backgroundColor: colors.surface, padding: 14 },
});
