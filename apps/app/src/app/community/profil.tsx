/**
 * Eigenes Community-Profil (Entwurf „Eigenes Community-Profil“): Nutzername,
 * Anzeigename, Bio und wer die Workouts sieht. Anlegen und Ändern.
 */
import { type Profile, USERNAME_PATTERN, type Visibility } from '@gt/contracts';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VISIBILITY_OPTIONS } from '../../community/format.ts';
import { ApiError, errorText, type FieldError, network } from '../../lib/api.ts';
import { useSession } from '../../lib/session.tsx';
import { Card, CardList, ListRow } from '../../ui/Card.tsx';
import { Button, Field, Label, Loading, Screen } from '../../ui/components.tsx';
import { LoadError, Notice } from '../../ui/feedback.tsx';
import { useReveal } from '../../ui/reveal.ts';
import { pressState } from '../../ui/states.ts';
import { color, radius, size, space, stroke, type } from '../../ui/theme.ts';

interface Form {
  username: string;
  displayName: string;
  bio: string;
  privacy: Visibility;
}

/** Vorschlag aus dem Namen: Kleinbuchstaben, nur erlaubte Zeichen. */
function suggestUsername(name: string): string {
  const base = name
    .toLocaleLowerCase('de')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9_.]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 30);
  return base.length >= 3 ? base : '';
}

export default function CommunityProfileScreen() {
  const { me } = useSession();
  const [form, setForm] = useState<Form | null>(null);
  const [exists, setExists] = useState(false);
  const [fields, setFields] = useState<FieldError[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const reveal = useReveal();

  useEffect(() => {
    network<Profile | null>('GET', '/profile')
      .then((profile) => {
        setExists(profile !== null);
        setForm(
          profile === null
            ? {
                username: suggestUsername(me?.name ?? ''),
                displayName: me?.name ?? '',
                bio: '',
                privacy: 'followers',
              }
            : {
                username: profile.username,
                displayName: profile.displayName,
                bio: profile.bio,
                privacy: profile.privacy,
              },
        );
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  }, [me?.name]);

  if (form === null) {
    return <Screen>{error === '' ? <Loading /> : <LoadError message={error} />}</Screen>;
  }

  const errorFor = (field: string) => fields.find((entry) => entry.field === field)?.message;

  const save = () => {
    if (!USERNAME_PATTERN.test(form.username.trim())) {
      setFields([
        {
          field: 'username',
          message: '3 bis 30 Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.',
        },
      ]);
      reveal.request();
      return;
    }
    setBusy(true);
    setError('');
    setFields([]);
    setSaved(false);
    network<Profile>('PUT', '/profile', form)
      .then(() => {
        setSaved(true);
        if (!exists) router.replace('/community');
        setExists(true);
      })
      .catch((caught: unknown) => {
        setError(errorText(caught));
        if (caught instanceof ApiError) setFields(caught.fields);
        reveal.request();
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const update = (change: Partial<Form>) => {
    setForm({ ...form, ...change });
    setSaved(false);
  };

  return (
    <Screen reveal={reveal}>
      <Stack.Screen options={{ title: 'Community-Profil' }} />
      <Card style={styles.fields}>
        <Field
          label="Nutzername"
          required
          value={form.username}
          onChangeText={(username) => {
            update({ username });
          }}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={30}
          error={errorFor('username')}
        />
        <Field
          label="Anzeigename"
          required
          value={form.displayName}
          onChangeText={(displayName) => {
            update({ displayName });
          }}
          maxLength={60}
          error={errorFor('displayName')}
        />
        <Field
          label="Über dich (optional)"
          value={form.bio}
          onChangeText={(bio) => {
            update({ bio });
          }}
          maxLength={500}
          multiline
          error={errorFor('bio')}
        />
      </Card>

      <Card>
        <View role="radiogroup" aria-label="Wer sieht deine Workouts?" style={styles.options}>
          <Label>Wer sieht deine Workouts?</Label>
          {VISIBILITY_OPTIONS.map((option) => {
            const selected = form.privacy === option.value;
            return (
              <Pressable
                key={option.value}
                role="radio"
                aria-checked={selected}
                onPress={() => {
                  update({ privacy: option.value });
                }}
                style={(state) => {
                  const { pressed, hovered } = pressState(state);
                  return [
                    styles.option,
                    (pressed || hovered === true) && styles.pressed,
                    selected && styles.optionSelected,
                  ];
                }}
              >
                <View style={[styles.dot, selected && styles.dotSelected]}>
                  {selected && <View style={styles.dotInner} />}
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.optionLabel}>{option.label}</Text>
                  <Text style={styles.hint}>{option.hint}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.note}>
          Gilt für neue Workouts, einzeln änderbar in der Zusammenfassung. Notizen und Körpermaße
          sieht nie jemand in der Community.
        </Text>
      </Card>
      <LoadError message={error} />
      {saved && <Notice kind="success">Gespeichert.</Notice>}
      <Button
        label={exists ? 'Profil speichern' : 'Profil anlegen'}
        stretch
        busy={busy}
        onPress={save}
      />
      {exists && (
        <CardList>
          <ListRow
            role="link"
            title="Blockierte Personen"
            onPress={() => {
              router.push('/community/blockiert');
            }}
          />
          <ListRow
            role="link"
            title="Follower verwalten"
            onPress={() => {
              router.push('/community/follower');
            }}
          />
        </CardList>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { ...type.bodySmall, color: color.textMuted },
  fields: { gap: space[4] },
  options: { gap: space[2] },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    padding: space[3],
    borderWidth: stroke.thin,
    borderColor: color.borderControl,
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: color.surface2 },
  optionSelected: { borderColor: color.accent, backgroundColor: color.accentSurface },
  dot: {
    width: size.checkbox,
    height: size.checkbox,
    borderRadius: radius.pill,
    borderWidth: stroke.strong,
    borderColor: color.borderControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotSelected: { borderColor: color.accent },
  dotInner: {
    width: space[2],
    height: space[2],
    borderRadius: radius.pill,
    backgroundColor: color.accent,
  },
  optionText: { flex: 1, gap: space[1] },
  optionLabel: { ...type.bodyStrong, color: color.textPrimary },
  hint: { ...type.bodySmall, color: color.textMuted },
});
