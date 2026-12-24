/**
 * Hauptbereich nach dem Anmelden: fünf Reiter, Community wie im Entwurf „Feed A“.
 * Auf dem Handy unten, im Web ebenfalls unten (eine Bedienung für alle).
 */
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../../lib/session.tsx';
import { Loading } from '../../ui/components.tsx';
import { Icon, type IconName } from '../../ui/icons.tsx';
import { TabButton, TabLabel } from '../../ui/TabBarItem.tsx';
import { color, size, stroke } from '../../ui/theme.ts';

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
        sceneStyle: { backgroundColor: color.background, paddingTop: insets.top },
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: color.surface1,
          borderTopColor: color.borderSubtle,
          borderTopWidth: stroke.thin,
          height: size.tabBar + insets.bottom,
          paddingBottom: insets.bottom,
        },
        // Ohne Seitenabstand passt „Community“ auch auf 320 px.
        tabBarItemStyle: { paddingHorizontal: 0 },
        tabBarActiveTintColor: color.accent,
        tabBarInactiveTintColor: color.textMuted,
        tabBarButton: (props) => <TabButton {...props} />,
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color: tint }) => <Icon name={tab.icon} color={tint} />,
            tabBarLabel: ({ focused }) => <TabLabel title={tab.title} focused={focused} />,
          }}
        />
      ))}
    </Tabs>
  );
}
