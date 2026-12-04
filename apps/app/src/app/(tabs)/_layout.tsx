/**
 * Hauptbereich nach dem Anmelden: fünf Reiter, Community wie im Entwurf „Feed A“.
 * Auf dem Handy unten, im Web ebenfalls unten (eine Bedienung für alle).
 */
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../../lib/session.tsx';
import { colors, Loading } from '../../ui/components.tsx';
import { Icon, type IconName } from '../../ui/icons.tsx';

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Start', icon: 'start' },
  { name: 'verlauf', title: 'Verlauf', icon: 'history' },
  { name: 'community', title: 'Community', icon: 'community' },
  { name: 'uebungen', title: 'Übungen', icon: 'exercises' },
  { name: 'profil', title: 'Profil', icon: 'profile' },
];

export default function TabLayout() {
  const { me } = useSession();
  // Ohne Kopfzeile läge der Inhalt sonst unter Uhr und Notch.
  const insets = useSafeAreaInsets();
  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background, paddingTop: insets.top },
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.surface,
          borderTopWidth: 1,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        // Fünf Reiter: „Community“ passt in 10 px auch auf schmale Telefone.
        tabBarLabelStyle: { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.3 },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} color={color} />,
          }}
        />
      ))}
    </Tabs>
  );
}
