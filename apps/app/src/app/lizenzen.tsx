/** Lizenzen der mitgelieferten Schriften (SIL OFL 1.1 verlangt den Text samt Copyright-Zeile). */
import { Stack } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { FONT_LICENSES } from '../lib/font-licenses.ts';
import { Card } from '../ui/Card.tsx';
import { Heading, Screen, SectionTitle } from '../ui/components.tsx';
import { color, type } from '../ui/theme.ts';

export default function Licenses() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Lizenzen' }} />
      <Heading>Lizenzen</Heading>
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
