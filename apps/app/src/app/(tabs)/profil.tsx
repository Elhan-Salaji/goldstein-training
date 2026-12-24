/** Profil: Name, Konto, Körpermaße und für Admins der Admin-Bereich. */
import { type Href, router } from 'expo-router';
import { hasFeature } from '../../lib/features.ts';
import { useSession } from '../../lib/session.tsx';
import { CardList, ListRow } from '../../ui/Card.tsx';
import { Body, Heading, Screen } from '../../ui/components.tsx';

function Entry({ label, hint, href }: { label: string; hint: string; href: Href }) {
  return (
    <ListRow
      role="link"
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
      <Heading>{me.name}</Heading>
      <Body muted>{me.email}</Body>
      <CardList>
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
      </CardList>
      <CardList>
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
      </CardList>
      {(trainer || admin) && (
        <CardList>
          {trainer && (
            <Entry
              label="Trainer-Bereich"
              hint="Anfragen, Kunden, Routinen und Feedback"
              href="/trainer"
            />
          )}
          {admin && (
            <Entry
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
