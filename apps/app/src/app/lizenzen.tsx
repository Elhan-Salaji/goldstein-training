/** Lizenzen der mitgelieferten Schriften (SIL OFL 1.1 verlangt den Text samt Copyright-Zeile). */
import { router, Stack } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { FONT_LICENSES } from '../lib/font-licenses.ts';
import { Card } from '../ui/Card.tsx';
import { Screen, SectionTitle } from '../ui/components.tsx';
import { IconButton } from '../ui/controls.tsx';
import { color, type } from '../ui/theme.ts';

export default function Licenses() {
  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Lizenzen',
          // Beim Direktaufruf gibt es keine Vorgeschichte, dann führt Zurück zum Konto.
          ...(router.canGoBack()
            ? {}
            : {
                headerLeft: () => (
                  <IconButton
                    icon="back"
                    label="Zurück"
                    onPress={() => {
                      router.replace('/konto');
                    }}
                  />
                ),
              }),
        }}
      />
      {FONT_LICENSES.map((license) => (
        <Card key={license.name}>
          <SectionTitle>{license.name}</SectionTitle>
          <Text style={styles.text}>{license.text}</Text>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  text: { ...type.bodySmall, color: color.textSecondary },
});
