/**
 * Übungssuche mit Vorschaubild. Wird im Reiter „Übungen“ und beim Hinzufügen
 * von Übungen zu Workout und Routine verwendet.
 */
import type { ExerciseList, ExerciseSummary, MasterData } from '@gt/contracts';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View, ScrollView } from 'react-native';
import { api, API_URL, errorText } from '../lib/api.ts';
import { masterData } from '../lib/master-data.ts';
import { CardList, ListRow } from '../ui/Card.tsx';
import { Button, Chip, Field, Loading } from '../ui/components.tsx';
import { EmptyState, LoadError } from '../ui/feedback.tsx';
import { Icon } from '../ui/icons.tsx';
import { color, radius, space } from '../ui/theme.ts';

const PAGE = 30;

export function ExerciseSearch({
  onSelect,
  trailing,
  scope = 'all',
}: {
  onSelect?: (exercise: ExerciseSummary) => void;
  /** Zusatz rechts in jeder Zeile, z. B. ein Haken bei Mehrfachauswahl. */
  trailing?: (exercise: ExerciseSummary) => ReactNode;
  /** global: nur gemeinsame Übungen, z. B. wenn ein Trainer für Kunden plant. */
  scope?: 'all' | 'global';
}) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<number | null>(null);
  const [groups, setGroups] = useState<MasterData['muscleGroups']>([]);
  const [list, setList] = useState<ExerciseList | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    masterData()
      .then((data) => {
        // Ein Zwischenspeicher von vor #142 kennt noch keine Gruppen.
        setGroups((data.muscleGroups as MasterData['muscleGroups'] | undefined) ?? []);
      })
      .catch(() => {
        // Ohne Stammdaten gibt es nur keinen Filter nach Muskelgruppe.
      });
  }, []);

  // Nummer der neuesten Abfrage: Antworten älterer Suchen kommen manchmal später an (#165).
  const latest = useRef(0);
  const load = useCallback(
    async (offset: number) => {
      latest.current += 1;
      const mine = latest.current;
      const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
      if (scope !== 'all') params.set('scope', scope);
      if (query.trim() !== '') params.set('q', query.trim());
      if (group !== null) params.set('group', String(group));
      const page = await api<ExerciseList>('GET', `/exercises?${params.toString()}`);
      if (mine !== latest.current) return;
      setList((previous) =>
        offset === 0 || previous === null
          ? page
          : { total: page.total, items: [...previous.items, ...page.items] },
      );
    },
    [query, scope, group],
  );

  const reload = useCallback(
    (offset: number) => {
      setError('');
      load(offset).catch((caught: unknown) => {
        setError(errorText(caught));
      });
    },
    [load],
  );

  useEffect(() => {
    // Erst laden, wenn das Tippen kurz pausiert.
    const timer = setTimeout(() => {
      reload(0);
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [reload]);

  return (
    <View style={styles.search}>
      <Field
        label="Übung suchen"
        value={query}
        onChangeText={setQuery}
        placeholder="z. B. Bankdrücken"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {/* Eine Zeile zum Wischen; am Rand bleibt der nächste Chip angeschnitten. */}
      {groups.length > 0 && (
        <ScrollView
          horizontal
          role="radiogroup"
          aria-label="Muskelgruppe"
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.groupScroll}
          contentContainerStyle={styles.groups}
        >
          <Chip
            single
            label="Alle"
            selected={group === null}
            onPress={() => {
              setGroup(null);
            }}
          />
          {groups.map((entry) => (
            <Chip
              single
              key={entry.id}
              label={entry.name}
              selected={group === entry.id}
              onPress={() => {
                setGroup(group === entry.id ? null : entry.id);
              }}
            />
          ))}
        </ScrollView>
      )}
      <LoadError
        message={error}
        onRetry={() => {
          reload(list?.items.length ?? 0);
        }}
      />
      {list === null ? (
        error === '' && <Loading />
      ) : list.items.length === 0 ? (
        <EmptyState icon="search">Keine Übung gefunden.</EmptyState>
      ) : (
        <>
          <CardList>
            {list.items.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                trailing={trailing?.(exercise)}
                onPress={
                  onSelect === undefined
                    ? undefined
                    : () => {
                        onSelect(exercise);
                      }
                }
              />
            ))}
          </CardList>
          {list.items.length < list.total && (
            <Button
              label="Mehr laden"
              variant="secondary"
              stretch
              compact
              onPress={() => {
                reload(list.items.length);
              }}
            />
          )}
        </>
      )}
    </View>
  );
}

export function ExerciseThumb({ path, size = 44 }: { path: string | null; size?: number }) {
  // Viele Übungen aus wger haben kein Bild. Eine dunkle Kachel mit Hantel statt
  // eines weißen Kastens, der wie ein fehlendes Bild aussieht (#123).
  if (path === null) {
    return (
      <View style={[styles.placeholder, { width: size, height: size }]} aria-hidden>
        <Icon name="exercises" color={color.textMuted} size={Math.round(size * 0.55)} />
      </View>
    );
  }
  return (
    <View style={[styles.thumb, { width: size, height: size }]} aria-hidden>
      <Image source={{ uri: `${API_URL}${path}` }} style={styles.thumbImage} alt="" />
    </View>
  );
}

function ExerciseRow({
  exercise,
  onPress,
  trailing,
}: {
  exercise: ExerciseSummary;
  onPress: (() => void) | undefined;
  trailing?: ReactNode;
}) {
  const muscles = exercise.primaryMuscles.map((muscle) => muscle.name);
  const equipment = exercise.equipment.map((item) => item.name);
  return (
    <ListRow
      title={exercise.own ? `${exercise.name} · eigene` : exercise.name}
      meta={[...muscles, ...equipment].join(' · ')}
      leading={<ExerciseThumb path={exercise.thumbnail} />}
      trailing={
        <>
          {exercise.favorite && (
            <View role="img" aria-label="Favorit">
              <Icon name="star" color={color.accent} size={18} filled />
            </View>
          )}
          {trailing}
        </>
      }
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  search: { gap: space[4] },
  // Bis an den Seitenrand, der erste Chip bleibt bündig mit dem Feld.
  groupScroll: { flexGrow: 0, marginHorizontal: -space[4] },
  groups: { gap: space[2], paddingHorizontal: space[4] },
  // Weißer Grund: Viele Übungsbilder sind Strichzeichnungen ohne Hintergrund.
  thumb: { backgroundColor: color.imageBackdrop, borderRadius: radius.sm, padding: space[1] },
  thumbImage: { width: '100%', height: '100%' },
  placeholder: {
    backgroundColor: color.surface2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
