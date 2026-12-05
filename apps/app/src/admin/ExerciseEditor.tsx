/**
 * Formular für gemeinsame Übungen: Texte, Typ, Kategorie, Muskeln, Geräte.
 */
import { EXERCISE_TYPES, type MasterData } from '@gt/contracts';
import { StyleSheet, Text, View } from 'react-native';
import type { FieldError } from '../lib/api.ts';
import { Body, Chip, colors, Field } from '../ui/components.tsx';
import {
  cycleMuscle,
  type ExerciseForm,
  muscleRole,
  muscleSections,
  toggleEquipment,
  TYPE_LABELS,
} from '../exercises/exercise-form.ts';

interface Props {
  form: ExerciseForm;
  onChange: (form: ExerciseForm) => void;
  masterData: MasterData;
  errors: FieldError[];
}

const errorFor = (errors: FieldError[], prefix: string) =>
  errors.find((entry) => entry.field.startsWith(prefix))?.message;

export function ExerciseEditor({ form, onChange, masterData, errors }: Props) {
  const set = <K extends keyof ExerciseForm>(key: K, value: ExerciseForm[K]) => {
    onChange({ ...form, [key]: value });
  };

  return (
    <View style={styles.editor}>
      <Field
        label="Name (deutsch)"
        value={form.nameDe}
        onChangeText={(value) => {
          set('nameDe', value);
        }}
        error={errorFor(errors, 'translations.de.name')}
      />
      <Field
        label="Anleitung (deutsch)"
        value={form.instructionsDe}
        onChangeText={(value) => {
          set('instructionsDe', value);
        }}
        multiline
        error={errorFor(errors, 'translations.de.instructions')}
      />
      <Field
        label="Name (englisch, optional)"
        value={form.nameEn}
        onChangeText={(value) => {
          set('nameEn', value);
        }}
        error={errorFor(errors, 'translations.en')}
      />
      {form.nameEn.trim() !== '' && (
        <Field
          label="Anleitung (englisch)"
          value={form.instructionsEn}
          onChangeText={(value) => {
            set('instructionsEn', value);
          }}
          multiline
        />
      )}

      <Section title="Typ" hint="Bestimmt, welche Werte ein Satz hat.">
        {EXERCISE_TYPES.map((type) => (
          <Chip
            key={type}
            label={TYPE_LABELS[type]}
            selected={form.exerciseType === type}
            onPress={() => {
              set('exerciseType', type);
            }}
          />
        ))}
      </Section>

      <Section title="Kategorie">
        {masterData.categories.map((category) => (
          <Chip
            key={category.id}
            label={category.name}
            selected={form.categoryId === category.id}
            onPress={() => {
              set('categoryId', form.categoryId === category.id ? null : category.id);
            }}
          />
        ))}
      </Section>

      <Section
        title="Muskeln"
        hint="Ein Klick: primär (gold). Zweiter Klick: sekundär (Rahmen). Dritter Klick: entfernt."
        error={errorFor(errors, 'primaryMuscles') ?? errorFor(errors, 'secondaryMuscles')}
      >
        {muscleSections(masterData).map((section) => (
          <View key={section.key} style={styles.group}>
            <Text style={styles.groupTitle}>{section.title}</Text>
            <View style={styles.chips}>
              {section.muscles.map((muscle) => {
                const role = muscleRole(form, muscle.id);
                return (
                  <Chip
                    key={muscle.id}
                    label={role === 'secondary' ? `${muscle.name} (sekundär)` : muscle.name}
                    selected={role !== null}
                    tone={role === 'secondary' ? 'muted' : 'accent'}
                    onPress={() => {
                      onChange(cycleMuscle(form, muscle.id));
                    }}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </Section>

      <Section title="Geräte" error={errorFor(errors, 'equipment')}>
        {masterData.equipment.map((item) => (
          <Chip
            key={item.id}
            label={item.name}
            selected={form.equipment.includes(item.id)}
            onPress={() => {
              onChange(toggleEquipment(form, item.id));
            }}
          />
        ))}
      </Section>
    </View>
  );
}

function Section({
  title,
  hint,
  error,
  children,
}: {
  title: string;
  hint?: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {hint !== undefined && <Body muted>{hint}</Body>}
      <View style={styles.chips}>{children}</View>
      {error !== undefined && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { width: '100%', gap: 6 },
  groupTitle: { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1.4 },
  editor: { gap: 20 },
  section: { gap: 8 },
  sectionTitle: {
    color: colors.muted,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { color: colors.danger, fontSize: 14 },
});
