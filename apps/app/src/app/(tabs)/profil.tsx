/** Profil: Name, Konto, Körpermaße und für Admins der Admin-Bereich. */
import { type Href, router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { hasFeature } from '../../lib/features.ts';
import { useSession } from '../../lib/session.tsx';
import { Body, colors, Heading, Screen } from '../../ui/components.tsx';

function Entry({ label, hint, href }: { label: string; hint: string; href: Href }) {
  return (
    <Pressable
      role="link"
      onPress={() => {
        router.push(href);
      }}
      style={({ pressed }) => [styles.entry, pressed && { opacity: 0.7 }]}
    >
      <Text style={styles.entryLabel}>{label}</Text>
      <Text style={styles.entryHint}>{hint}</Text>
    </Pressable>
  );
}

export default function ProfileTab() {
  const { me } = useSession();
  if (me === null || me === undefined) return null;
  return (
    <Screen>
      <Heading>{me.name}</Heading>
      <Body muted>{me.email}</Body>
      <View>
        <Entry label="Routinen" hint="Deine Trainingspläne" href="/routinen" />
        <Entry
          label="Statistiken"
          hint="Workouts, Volumen und Muskeln im Zeitraum"
          href="/statistik"
        />
        <Entry
          label="Meilensteine"
          hint="Erreichte Ziele und was als Nächstes kommt"
          href="/meilensteine"
        />
        {hasFeature(me, 'koerpermasse') && (
          <Entry label="Körpermaße" hint="Gewicht und Umfänge, nur für dich" href="/koerpermasse" />
        )}
        <Entry
          label="Community-Profil"
          hint="Nutzername, wer deine Workouts sieht, Blockierte"
          href="/community/profil"
        />
        <Entry
          label="Mein Trainer"
          hint="Trainer anfragen, Freigabe verwalten"
          href="/mein-trainer"
        />
        <Entry label="Konto" hint="Datenexport, Abmelden, Konto löschen" href="/konto" />
        {me.roles.includes('trainer') && (
          <Entry
            label="Trainer-Bereich"
            hint="Anfragen, Kunden, Routinen und Feedback"
            href="/trainer"
          />
        )}
        {me.roles.includes('admin') && (
          <Entry
            label="Admin-Bereich"
            hint="Übungen und Meilensteine pflegen"
            href="/admin/uebungen"
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  entry: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    gap: 2,
  },
  entryLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  entryHint: { color: colors.muted, fontSize: 13 },
});
