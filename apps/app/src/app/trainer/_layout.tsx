import { Redirect, Stack, usePathname } from 'expo-router';
import { useSession } from '../../lib/session.tsx';
import { Body, Button, Heading, Loading, Screen } from '../../ui/components.tsx';

/** Trainer-Bereich: nur mit Rolle trainer, ohne 2FA nur die Einrichtung (ADR 0005). */
export default function TrainerLayout() {
  const { me, signOut } = useSession();
  const path = usePathname();

  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;
  if (!me.roles.includes('trainer')) {
    return (
      <Screen>
        <Heading>Kein Zugriff</Heading>
        <Body muted>Dieser Bereich ist nur für Trainer.</Body>
        <Button label="Abmelden" variant="secondary" onPress={() => void signOut()} />
      </Screen>
    );
  }
  if (!me.twoFactorEnabled && !path.endsWith('/zwei-faktor')) {
    return <Redirect href="/trainer/zwei-faktor" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
