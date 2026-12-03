import { type AdminMilestone, MILESTONE_METRIC_LABELS } from '@gt/contracts';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, errorText } from '../../../lib/api.ts';
import {
  Body,
  Button,
  colors,
  ErrorText,
  Heading,
  Loading,
  Screen,
} from '../../../ui/components.tsx';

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
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}
      >
        <Heading>Meilensteine</Heading>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button
            label="Neuer Meilenstein"
            onPress={() => router.push('/admin/meilensteine/neu')}
          />
          <Button
            label="Übungen"
            variant="secondary"
            onPress={() => router.push('/admin/uebungen')}
          />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 ? (
        <Body muted>Noch keine Meilensteine.</Body>
      ) : (
        list.map((milestone) => (
          <Link key={milestone.id} href={`/admin/meilensteine/${milestone.id}`} asChild>
            <Pressable
              role="link"
              style={{
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderBottomColor: colors.surface,
                opacity: milestone.active ? 1 : 0.55,
              }}
            >
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
                {milestone.name}
                {milestone.active ? '' : ' · inaktiv'}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 14 }}>{describe(milestone)}</Text>
            </Pressable>
          </Link>
        ))
      )}
    </Screen>
  );
}
