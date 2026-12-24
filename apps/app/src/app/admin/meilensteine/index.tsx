import { type AdminMilestone, MILESTONE_METRIC_LABELS } from '@gt/contracts';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { api, errorText } from '../../../lib/api.ts';
import { CardList, ListRow } from '../../../ui/Card.tsx';
import { Button, Heading, Loading, Row, Screen } from '../../../ui/components.tsx';
import { Badge, EmptyState, LoadError } from '../../../ui/feedback.tsx';

const describe = (milestone: AdminMilestone): string => {
  const label = MILESTONE_METRIC_LABELS[milestone.rule.metric];
  const exercise = milestone.exerciseName === null ? '' : ` (${milestone.exerciseName})`;
  return `${label}${exercise} ≥ ${String(milestone.rule.threshold).replace('.', ',')}`;
};

export default function MilestoneListScreen() {
  const [list, setList] = useState<AdminMilestone[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<AdminMilestone[]>('GET', '/admin/milestones')
      .then(setList)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, []);

  return (
    <Screen wide>
      <Heading>Meilensteine</Heading>
      <Row>
        <Button label="Neuer Meilenstein" onPress={() => router.push('/admin/meilensteine/neu')} />
        <Button
          label="Übungen"
          variant="secondary"
          onPress={() => router.push('/admin/uebungen')}
        />
      </Row>
      <LoadError message={error} />
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon="star">Noch keine Meilensteine.</EmptyState>
      ) : (
        <CardList>
          {list.map((milestone) => (
            <ListRow
              key={milestone.id}
              href={`/admin/meilensteine/${milestone.id}`}
              title={milestone.name}
              meta={describe(milestone)}
              muted={!milestone.active}
              trailing={!milestone.active && <Badge>inaktiv</Badge>}
            />
          ))}
        </CardList>
      )}
    </Screen>
  );
}
