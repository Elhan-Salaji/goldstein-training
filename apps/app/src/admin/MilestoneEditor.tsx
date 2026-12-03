import { type ExerciseList, MILESTONE_METRIC_LABELS } from '@gt/contracts';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../lib/api.ts';
import type { FieldError } from '../lib/api.ts';
import { Body, Chip, Field } from '../ui/components.tsx';
import {
  EXERCISE_METRICS,
  type MilestoneForm,
  type MilestoneMetric,
  suggestKey,
} from './milestone-form.ts';

const METRICS = Object.keys(MILESTONE_METRIC_LABELS) as MilestoneMetric[];

const errorFor = (errors: FieldError[], field: string) =>
  errors.find((entry) => entry.field === field || entry.field.startsWith(`${field}.`))?.message;

export function MilestoneEditor({
  form,
  onChange,
  errors,
  isNew,
}: {
  form: MilestoneForm;
  onChange: (form: MilestoneForm) => void;
  errors: FieldError[];
  isNew: boolean;
}) {
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<ExerciseList['items']>([]);
  const needsExercise = EXERCISE_METRICS.includes(form.metric);

  useEffect(() => {
    if (!needsExercise || search.trim().length < 2) {
      setHits([]);
      return;
    }
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ scope: 'global', q: search.trim(), limit: '8' });
      api<ExerciseList>('GET', `/exercises?${params.toString()}`)
        .then((list) => {
          setHits(list.items);
        })
        .catch(() => {
          setHits([]);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [search, needsExercise]);

  return (
    <View style={{ gap: 16 }}>
      <Field
        label="Name"
        value={form.name}
        error={errorFor(errors, 'name')}
        onChangeText={(name) => {
          onChange({
            ...form,
            name,
            // Beim Anlegen folgt der Schlüssel dem Namen, solange niemand ihn ändert.
            key: isNew && form.key === suggestKey(form.name) ? suggestKey(name) : form.key,
          });
        }}
      />
      <Field
        label="Schlüssel (fest, nur a-z, 0-9 und -)"
        value={form.key}
        editable={isNew}
        error={errorFor(errors, 'key')}
        autoCapitalize="none"
        onChangeText={(key) => {
          onChange({ ...form, key });
        }}
      />
      <Field
        label="Beschreibung"
        value={form.description}
        multiline
        error={errorFor(errors, 'description')}
        onChangeText={(description) => {
          onChange({ ...form, description });
        }}
      />
      <Body muted>Regel</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {METRICS.map((metric) => (
          <Chip
            key={metric}
            label={MILESTONE_METRIC_LABELS[metric]}
            selected={form.metric === metric}
            onPress={() => {
              onChange({ ...form, metric });
            }}
          />
        ))}
      </View>
      {needsExercise && (
        <>
          <Body>
            {form.exerciseName === null ? 'Keine Übung gewählt' : `Übung: ${form.exerciseName}`}
          </Body>
          <Field
            label="Übung suchen"
            value={search}
            onChangeText={setSearch}
            error={errorFor(errors, 'rule.exerciseId')}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {hits.map((hit) => (
              <Chip
                key={hit.id}
                label={hit.name}
                selected={form.exerciseId === hit.id}
                onPress={() => {
                  onChange({ ...form, exerciseId: hit.id, exerciseName: hit.name });
                }}
              />
            ))}
          </View>
        </>
      )}
      <Field
        label="Schwelle"
        value={form.threshold}
        inputMode="decimal"
        error={errorFor(errors, 'rule.threshold') ?? errorFor(errors, 'rule')}
        onChangeText={(threshold) => {
          onChange({ ...form, threshold });
        }}
      />
      <View style={{ flexDirection: 'row' }}>
        <Chip
          label="Aktiv (für Nutzer sichtbar)"
          selected={form.active}
          onPress={() => {
            onChange({ ...form, active: !form.active });
          }}
        />
      </View>
    </View>
  );
}
