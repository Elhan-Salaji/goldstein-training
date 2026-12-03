import { Stack, useLocalSearchParams } from 'expo-router';
import { Body, Heading, Screen, TextLink } from '../ui/components.tsx';

/** Ziel des Bestätigungslinks. Better Auth hängt bei Fehlern ?error=… an. */
export default function EmailVerified() {
  const { error } = useLocalSearchParams<{ error?: string }>();
  const failed = error !== undefined && error !== '';
  return (
    <Screen>
      <Stack.Screen options={{ title: 'E-Mail-Adresse' }} />
      <Heading>{failed ? 'Link ungültig' : 'Adresse bestätigt'}</Heading>
      <Body>
        {failed
          ? 'Der Link ist ungültig oder abgelaufen. Melde dich an, dann schicken wir dir einen neuen.'
          : 'Danke, deine E-Mail-Adresse ist bestätigt. Du kannst dich jetzt anmelden.'}
      </Body>
      <TextLink href="/anmelden">Zur Anmeldung</TextLink>
    </Screen>
  );
}
