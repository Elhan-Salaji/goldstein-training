/** Rahmen für Anmeldung, Registrierung und Passwort: Logo, Überschrift, darunter der Inhalt. */
import { Stack } from 'expo-router';
import { NO_HEADER_TITLE } from './header-title.tsx';
import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import LOGO from '../../assets/splash-icon.png';
import { Heading, Screen } from './components.tsx';
import type { Reveal } from './reveal.ts';
import { space } from './theme.ts';

export function AuthScreen({
  title,
  reveal,
  children,
}: {
  title: string;
  reveal?: Reveal;
  children: ReactNode;
}) {
  return (
    <Screen {...(reveal === undefined ? {} : { reveal })}>
      {/* Ohne Titel und ohne Linie: sonst steht über dem Logo eine leere Kopfzeile. */}
      <Stack.Screen options={{ ...NO_HEADER_TITLE, headerShadowVisible: false }} />
      <View style={styles.head}>
        <Image source={LOGO} style={styles.logo} resizeMode="contain" alt="" aria-hidden />
        <Heading>{title}</Heading>
      </View>
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: space[5] },
  logo: { width: 218, height: 48 },
});
