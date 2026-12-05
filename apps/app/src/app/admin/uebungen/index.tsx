import type { ExerciseList, ExerciseSummary } from '@gt/contracts';
import { Link, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { TYPE_LABELS } from '../../../exercises/exercise-form.ts';
import { api, API_URL, errorText } from '../../../lib/api.ts';
import { useSession } from '../../../lib/session.tsx';
import {
  Body,
  Button,
  Chip,
  colors,
  ErrorText,
  Field,
  Heading,
  Loading,
  Screen,
} from '../../../ui/components.tsx';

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
      <View style={styles.header}>
        <Heading>Übungen</Heading>
        <View style={styles.actions}>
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
        </View>
      </View>
      <Field
        label="Suche"
        value={query}
        onChangeText={setQuery}
        placeholder="Name, deutsch oder englisch"
      />
      <View style={styles.chips}>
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
      {list === null ? (
        error === '' && <Loading />
      ) : (
        <>
          <Body muted>{`${String(list.total)} Übungen`}</Body>
          <View>
            {list.items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </View>
          {list.items.length < list.total && (
            <Button
              label="Mehr laden"
              variant="secondary"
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

function Row({ item }: { item: ExerciseSummary }) {
  return (
    <Link href={`/admin/uebungen/${item.id}`} asChild>
      <Pressable style={styles.row}>
        {item.thumbnail === null ? (
          <View style={[styles.thumb, styles.thumbEmpty]} />
        ) : (
          <Image source={{ uri: `${API_URL}${item.thumbnail}` }} style={styles.thumb} alt="" />
        )}
        <View style={styles.rowMain}>
          <Text style={styles.name}>{item.name === '' ? '(ohne Namen)' : item.name}</Text>
          <Text style={styles.meta}>
            {[
              TYPE_LABELS[item.exerciseType],
              item.category?.name,
              item.primaryMuscles.map((m) => m.name).join(', '),
            ]
              .filter((part) => part !== undefined && part !== '')
              .join(' · ')}
          </Text>
        </View>
        <Text style={styles.badge}>{item.source === 'wger' ? 'wger' : 'eigene'}</Text>
        {item.status === 'hidden' && (
          <Text style={[styles.badge, styles.hidden]}>ausgeblendet</Text>
        )}
      </Pressable>
    </Link>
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chips: { flexDirection: 'row', gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowMain: { flex: 1, gap: 2 },
  // Weiß: Viele wger-Bilder sind Strichzeichnungen mit transparentem Hintergrund.
  thumb: { width: 48, height: 48, backgroundColor: '#ffffff' },
  thumbEmpty: { backgroundColor: colors.surface },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  badge: {
    color: colors.muted,
    fontSize: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  hidden: { color: colors.danger, borderColor: colors.danger },
});
