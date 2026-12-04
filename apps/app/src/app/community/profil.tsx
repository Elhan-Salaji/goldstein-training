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
import {
  Body,
  Button,
  colors,
  ErrorText,
  Field,
  Label,
  Loading,
  Screen,
  TextLink,
} from '../../ui/components.tsx';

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
    return <Screen>{error === '' ? <Loading /> : <ErrorText>{error}</ErrorText>}</Screen>;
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
    <Screen>
      <Stack.Screen options={{ title: 'Community-Profil' }} />
      <Field
        label="Nutzername"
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

      <View role="radiogroup" aria-label="Wer sieht deine Workouts?" style={{ gap: 8 }}>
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
              style={[styles.option, selected && styles.optionSelected]}
            >
              <View style={[styles.dot, selected && styles.dotSelected]}>
                {selected && <View style={styles.dotInner} />}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.optionLabel}>{option.label}</Text>
                <Text style={styles.hint}>{option.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Body muted>
        Gilt für neue Workouts. Jedes Workout kannst du in der Zusammenfassung einzeln umstellen.
        Notizen und Körpermaße sieht nie jemand in der Community.
      </Body>
      <ErrorText>{error}</ErrorText>
      {saved && <Body muted>Gespeichert.</Body>}
      <Button
        label={exists ? 'Profil speichern' : 'Profil anlegen'}
        stretch
        busy={busy}
        onPress={save}
      />
      {exists && (
        <View style={styles.links}>
          <TextLink href="/community/blockiert">Blockierte Personen</TextLink>
          <TextLink href="/community/follower">Follower verwalten</TextLink>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.surface,
  },
  optionSelected: { borderColor: colors.accent },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#747474',
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotSelected: { borderColor: colors.accent },
  dotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  optionLabel: { color: colors.text, fontSize: 15, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13 },
  links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
});
