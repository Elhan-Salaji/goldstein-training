import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AuthScreen } from '../ui/AuthScreen.tsx';
import { Button } from '../ui/components.tsx';
import { Notice } from '../ui/feedback.tsx';

/** Ziel des Bestätigungslinks. Better Auth hängt bei Fehlern ?error=… an. */
export default function EmailVerified() {
  const { error } = useLocalSearchParams<{ error?: string }>();
  const failed = error !== undefined && error !== '';
  return (
    <AuthScreen title={failed ? 'Link ungültig' : 'Adresse bestätigt'}>
      <Stack.Screen options={{ title: 'E-Mail-Adresse' }} />
      <Notice kind={failed ? 'error' : 'success'}>
        {failed
          ? 'Der Link ist ungültig oder abgelaufen. Melde dich an, dann schicken wir dir einen neuen.'
          : 'Danke, deine E-Mail-Adresse ist bestätigt. Du kannst dich jetzt anmelden.'}
      </Notice>
      <Button
        label="Zur Anmeldung"
        role="link"
        stretch
        onPress={() => {
          router.push('/anmelden');
        }}
      />
    </AuthScreen>
  );
}
