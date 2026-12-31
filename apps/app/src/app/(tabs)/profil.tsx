/** Profil: Name, Konto, Körpermaße und für Admins der Admin-Bereich. */
import { type Href, router } from 'expo-router';
import { View } from 'react-native';
import { hasFeature } from '../../lib/features.ts';
import { useSession } from '../../lib/session.tsx';
import { CardList, ListRow } from '../../ui/Card.tsx';
import { Body, Heading, Screen } from '../../ui/components.tsx';
import { Icon, type IconName } from '../../ui/icons.tsx';
import { color, space } from '../../ui/theme.ts';

function Entry({
  icon,
  label,
  hint,
  href,
}: {
  icon: IconName;
  label: string;
  hint: string;
  href: Href;
}) {
  return (
    <ListRow
      role="link"
      leading={<Icon name={icon} color={color.textMuted} size={24} />}
      title={label}
      meta={hint}
      onPress={() => {
        router.push(href);
      }}
    />
  );
}

export default function ProfileTab() {
  const { me } = useSession();
  if (me === null || me === undefined) return null;
  const trainer = me.roles.includes('trainer');
  const admin = me.roles.includes('admin');
  return (
    <Screen>
      <View style={{ gap: space[1] }}>
        <Heading>{me.name}</Heading>
        <Body muted>{me.email}</Body>
      </View>
      <CardList>
        <Entry icon="list" label="Routinen" hint="Deine Trainingspläne" href="/routinen" />
        <Entry
          icon="chart"
          label="Statistiken"
          hint="Workouts, Volumen und Muskeln im Zeitraum"
          href="/statistik"
        />
        <Entry
          icon="trophy"
          label="Meilensteine"
          hint="Erreichte Ziele und was als Nächstes kommt"
          href="/meilensteine"
        />
        {hasFeature(me, 'koerpermasse') && (
          <Entry
            icon="ruler"
            label="Körpermaße"
            hint="Gewicht und Umfänge, nur für dich"
            href="/koerpermasse"
          />
        )}
      </CardList>
      <CardList>
        <Entry
          icon="community"
          label="Community-Profil"
          hint="Nutzername, wer deine Workouts sieht, Blockierte"
          href="/community/profil"
        />
        <Entry
          icon="coach"
          label="Mein Trainer"
          hint="Trainer anfragen, Freigabe verwalten"
          href="/mein-trainer"
        />
        <Entry
          icon="profile"
          label="Konto"
          hint="Datenexport, Abmelden, Konto löschen"
          href="/konto"
        />
      </CardList>
      {(trainer || admin) && (
        <CardList>
          {trainer && (
            <Entry
              icon="coach"
              label="Trainer-Bereich"
              hint="Anfragen, Kunden, Routinen und Feedback"
              href="/trainer"
            />
          )}
          {admin && (
            <Entry
              icon="sliders"
              label="Admin-Bereich"
              hint="Übungen und Meilensteine pflegen"
              href="/admin/uebungen"
            />
          )}
        </CardList>
      )}
    </Screen>
  );
}
