/**
 * Ein Kunde im Trainer-Bereich: Statistik, Routinen (zuweisen, bearbeiten)
 * und Verlauf. Beenden der Verbindung nimmt dem Trainer den Einblick.
 */
import { useReturnFocus } from '../../../../ui/a11y.ts';
import type { RoutineSummary, TrainerLink, WorkoutSummary } from '@gt/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { errorText, network } from '../../../../lib/api.ts';
import { berlinDay, countLabel } from '../../../../lib/format.ts';
import { MonthReport } from '../../../../stats/MonthReport.tsx';
import { StatsView } from '../../../../stats/StatsView.tsx';
import { activeClient, type ClientLink } from '../../../../trainer/links.ts';
import { CardList, ListRow } from '../../../../ui/Card.tsx';
import {
  Body,
  Button,
  Heading,
  Loading,
  Screen,
  Section,
  TextLink,
} from '../../../../ui/components.tsx';
import { Badge, ConfirmPanel, EmptyState, LoadError } from '../../../../ui/feedback.tsx';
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
  const trigger = useReturnFocus(confirmEnd);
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
    return <Screen wide>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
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
      <View>
        <Heading>{link.partner.name}</Heading>
        <Body muted>{link.partner.email}</Body>
      </View>

      <MonthReport
        month={month}
        refreshKey={0}
        path={`${base}/stats/month`}
        onMonthChange={setMonth}
      />

      <Section title="Statistik">
        <StatsView path={`${base}/stats`} />
      </Section>

      <Section
        title="Routinen"
        action={
          <Button
            label="Routine zuweisen"
            onPress={() => {
              router.push(`/trainer/kunde/${clientId}/routine/neu`);
            }}
          />
        }
      >
        {routines.length === 0 ? (
          <EmptyState icon="exercises">Noch keine Routinen.</EmptyState>
        ) : (
          <CardList>
            {routines.map((routine) => (
              <RoutineRow key={routine.id} clientId={clientId} routine={routine} />
            ))}
          </CardList>
        )}
      </Section>

      <Section title="Verlauf">
        {workouts.length === 0 ? (
          <EmptyState icon="history">Noch keine abgeschlossenen Workouts.</EmptyState>
        ) : (
          <CardList>
            {workouts.map((workout) => (
              <WorkoutRow
                key={workout.id}
                workout={workout}
                href={`/trainer/kunde/${clientId}/workout/${workout.id}`}
              />
            ))}
          </CardList>
        )}
        {more && last !== undefined && (
          <Button
            label="Ältere laden"
            variant="secondary"
            stretch
            compact
            onPress={() => {
              loadWorkouts(last.startedAt).catch((caught: unknown) => {
                setError(errorText(caught));
              });
            }}
          />
        )}
      </Section>

      <LoadError message={error} />
      {confirmEnd ? (
        <ConfirmPanel
          text={`Danach siehst du keine Daten von ${link.partner.name} mehr. Zugewiesene Routinen bleiben beim Kunden.`}
          confirmLabel="Beenden"
          cancelLabel="Abbrechen"
          onConfirm={end}
          onCancel={() => {
            setConfirmEnd(false);
          }}
        />
      ) : (
        <Button
          ref={trigger}
          label="Verbindung beenden"
          variant="danger"
          onPress={() => {
            setConfirmEnd(true);
          }}
        />
      )}
    </Screen>
  );
}

function RoutineRow({ clientId, routine }: { clientId: string; routine: RoutineSummary }) {
  return (
    <ListRow
      role="link"
      title={routine.name}
      meta={[countLabel(routine.exerciseCount, 'Übung', 'Übungen'), ...routine.exerciseNames].join(
        ' · ',
      )}
      trailing={<Badge>{routine.assignedByTrainer ? 'zugewiesen' : 'eigene'}</Badge>}
      // Eigene Routinen des Kunden kann der Trainer nur ansehen, nicht ändern.
      onPress={
        routine.assignedByTrainer
          ? () => {
              router.push(`/trainer/kunde/${clientId}/routine/${routine.id}`);
            }
          : undefined
      }
    />
  );
}
