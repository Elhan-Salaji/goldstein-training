import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SessionProvider } from '../lib/session.tsx';
import { installFocusRing } from '../ui/focus-ring';
import { APP_FONTS } from '../ui/fonts.ts';
import { HeaderTitle, PLAIN_HEADER_TITLE } from '../ui/header-title.tsx';
import { color } from '../ui/theme.ts';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // Ohne angehaltenen Splash sieht man beim Start kurz eine leere Fläche.
});
installFocusRing();

/** Linien der Navigation (Kopfzeile) in den Farben des Designs. */
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: color.accent,
    background: color.background,
    card: color.background,
    text: color.textPrimary,
    border: color.divider,
  },
};

export default function RootLayout() {
  const [loaded, fontError] = useFonts(APP_FONTS);
  // Schlägt das Laden fehl, startet die App mit der Systemschrift.
  const ready = loaded || fontError !== null;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <SessionProvider>
      <StatusBar style="light" />
      <ThemeProvider value={navigationTheme}>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: color.background },
            headerTintColor: color.textPrimary,
            // Eigener Titel: die Schrift bringt ihr Gewicht selbst mit.
            headerTitle: ({ children }) => <HeaderTitle>{children}</HeaderTitle>,
            contentStyle: { backgroundColor: color.background },
            headerTitleAlign: 'center',
            // Zurück ist nur der Pfeil; der Titel davor bleibt für Ansage und Langdruck-Menü.
            headerBackButtonDisplayMode: 'minimal',
            title: 'Goldstein Training',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Zurück' }} />
          {/* Ihre Seiten haben eigene Überschriften. */}
          <Stack.Screen name="admin" options={PLAIN_HEADER_TITLE} />
          <Stack.Screen name="trainer" options={PLAIN_HEADER_TITLE} />
        </Stack>
      </ThemeProvider>
    </SessionProvider>
  );
}
