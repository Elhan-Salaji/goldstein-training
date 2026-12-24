import type { ExerciseList, ExerciseSummary } from '@gt/contracts';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TYPE_LABELS } from '../../../exercises/exercise-form.ts';
import { ExerciseThumb } from '../../../exercises/ExerciseSearch.tsx';
import { api, errorText } from '../../../lib/api.ts';
import { useSession } from '../../../lib/session.tsx';
import { CardList, ListRow } from '../../../ui/Card.tsx';
import {
  Body,
  Button,
  Chip,
  Field,
  Heading,
  Loading,
  Row,
  Screen,
} from '../../../ui/components.tsx';
import { Badge, LoadError } from '../../../ui/feedback.tsx';
import { space } from '../../../ui/theme.ts';

const PAGE = 50;
const STATUS = [
  ['active', 'Aktiv'],
  ['hidden', 'Ausgeblendet'],
  ['all', 'Alle'],
] as const;
type Status = (typeof STATUS)[number][0];

/** Admins sehen nur gemeinsame Übungen. Eigene Übungen der Nutzer bleiben privat. */
export default function ExerciseListScreen() {
  const { signOut } = useSession();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('active');
  const [list, setList] = useState<ExerciseList | null>(null);
  const [error, setError] = useState('');

  // Nummer der neuesten Abfrage: Antworten älterer Suchen kommen manchmal später an (#165).
  const latest = useRef(0);
  const load = useCallback(
    async (offset: number) => {
      latest.current += 1;
      const mine = latest.current;
      const params = new URLSearchParams({
        scope: 'global',
        status,
        limit: String(PAGE),
        offset: String(offset),
      });
      if (query.trim() !== '') params.set('q', query.trim());
      const page = await api<ExerciseList>('GET', `/exercises?${params.toString()}`);
      if (mine !== latest.current) return;
      setList((previous) =>
        offset === 0 || previous === null
          ? page
          : { total: page.total, items: [...previous.items, ...page.items] },
      );
    },
    [query, status],
  );

  useEffect(() => {
    // Erst laden, wenn das Tippen kurz pausiert.
    const timer = setTimeout(() => {
      setError('');
      load(0).catch((caught: unknown) => {
        setError(errorText(caught));
      });
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [load]);

  return (
    <Screen wide>
      <Heading>Übungen</Heading>
      <Row>
        <Button label="Neue Übung" onPress={() => router.push('/admin/uebungen/neu')} />
        <Button
          label="Meilensteine"
          variant="secondary"
          onPress={() => router.push('/admin/meilensteine')}
        />
        <Button
          label="Meldungen"
          variant="secondary"
          onPress={() => router.push('/admin/meldungen')}
        />
        <Button
          label="Funktionen"
          variant="secondary"
          onPress={() => router.push('/admin/funktionen')}
        />
        <Button label="Abmelden" variant="secondary" onPress={() => void signOut()} />
      </Row>
      <Field
        label="Suche"
        value={query}
        onChangeText={setQuery}
        placeholder="Name, deutsch oder englisch"
      />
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
                load(0).catch((caught: unknown) => {
                  setError(errorText(caught));
                });
              }
            : undefined
        }
      />
      {list === null ? (
        error === '' && <Loading />
      ) : (
        <>
          <Body muted>{`${String(list.total)} Übungen`}</Body>
          {list.items.length > 0 && (
            <CardList>
              {list.items.map((item) => (
                <ExerciseRow key={item.id} item={item} />
              ))}
            </CardList>
          )}
          {list.items.length < list.total && (
            <Button
              label="Mehr laden"
              variant="secondary"
              stretch
              compact
              onPress={() => {
                load(list.items.length).catch((caught: unknown) => {
                  setError(errorText(caught));
                });
              }}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function ExerciseRow({ item }: { item: ExerciseSummary }) {
  return (
    <ListRow
      href={`/admin/uebungen/${item.id}`}
      title={item.name === '' ? '(ohne Namen)' : item.name}
      meta={[
        TYPE_LABELS[item.exerciseType],
        item.category?.name,
        item.primaryMuscles.map((m) => m.name).join(', '),
      ]
        .filter((part) => part !== undefined && part !== '')
        .join(' · ')}
      leading={<ExerciseThumb path={item.thumbnail} />}
    >
      <View style={styles.badges}>
        <Badge>{item.source === 'wger' ? 'wger' : 'eigene'}</Badge>
        {item.status === 'hidden' && <Badge tone="danger">ausgeblendet</Badge>}
      </View>
    </ListRow>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});
