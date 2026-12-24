import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { SessionProvider } from '../lib/session.tsx';
import { installFocusRing } from '../ui/focus-ring';
import { APP_FONTS } from '../ui/fonts.ts';
import { color, type } from '../ui/theme.ts';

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
            headerTitle: ({ children }) => (
              <Text
                role="heading"
                numberOfLines={1}
                style={[type.h3, { color: color.textPrimary }]}
              >
                {children}
              </Text>
            ),
            contentStyle: { backgroundColor: color.background },
            title: 'Goldstein Training',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
      </ThemeProvider>
    </SessionProvider>
  );
}
