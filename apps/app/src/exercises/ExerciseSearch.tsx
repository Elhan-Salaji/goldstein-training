/**
 * Übungssuche mit Vorschaubild. Wird im Reiter „Übungen“ und beim Hinzufügen
 * von Übungen zu Workout und Routine verwendet.
 */
import type { ExerciseList, ExerciseSummary, MasterData } from '@gt/contracts';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, API_URL, errorText } from '../lib/api.ts';
import { masterData } from '../lib/master-data.ts';
import { Body, Button, Chip, colors, ErrorText, Field, Loading } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import { color as theme, radius, space } from '../ui/theme.ts';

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
    <View style={{ gap: 12 }}>
      <Field
        label="Übung suchen"
        value={query}
        onChangeText={setQuery}
        placeholder="z. B. Bankdrücken"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {groups.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          aria-label="Muskelgruppe"
          // Sonst wächst die Leiste in die Höhe, solange die Liste lädt.
          style={styles.groupBar}
          contentContainerStyle={styles.groups}
        >
          <Chip
            label="Alle"
            selected={group === null}
            onPress={() => {
              setGroup(null);
            }}
          />
          {groups.map((entry) => (
            <Chip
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
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.items.length === 0 ? (
        <Body muted>Keine Übung gefunden.</Body>
      ) : (
        <View>
          {list.items.map((exercise) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              trailing={trailing?.(exercise)}
              {...(onSelect === undefined
                ? {}
                : {
                    onPress: () => {
                      onSelect(exercise);
                    },
                  })}
            />
          ))}
          {list.items.length < list.total && (
            <View style={{ paddingTop: 12 }}>
              <Button
                label="Mehr laden"
                variant="secondary"
                onPress={() => {
                  load(list.items.length).catch((caught: unknown) => {
                    setError(errorText(caught));
                  });
                }}
              />
            </View>
          )}
        </View>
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
        <Icon name="exercises" color={theme.textMuted} size={Math.round(size * 0.55)} />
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
  onPress?: () => void;
  trailing?: ReactNode;
}) {
  const muscles = exercise.primaryMuscles.map((muscle) => muscle.name);
  const equipment = exercise.equipment.map((item) => item.name);
  const content = (
    <>
      <ExerciseThumb path={exercise.thumbnail} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.name}>
          {exercise.name}
          {exercise.own ? ' · eigene' : ''}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[...muscles, ...equipment].join(' · ')}
        </Text>
      </View>
      {exercise.favorite && (
        <View role="img" aria-label="Favorit">
          <Icon name="star" color={colors.accent} size={18} filled />
        </View>
      )}
      {trailing}
    </>
  );
  if (onPress === undefined) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  groupBar: { flexGrow: 0 },
  groups: { gap: 8, paddingRight: 8, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  // Weißer Grund: Viele Übungsbilder sind Strichzeichnungen ohne Hintergrund.
  thumb: { backgroundColor: theme.imageBackdrop, borderRadius: radius.sm, padding: space[1] },
  thumbImage: { width: '100%', height: '100%' },
  placeholder: {
    backgroundColor: theme.surface2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
});
