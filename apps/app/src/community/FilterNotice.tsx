/**
 * Hinweis an den Autor, wenn der Wortfilter etwas durch *** ersetzt (Art. 17
 * DSA). Die API liefert `filtered` nur an ihn.
 */
import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { LEGAL_URLS } from '../lib/legal.ts';
import { Icon } from '../ui/icons.tsx';
import { color, radius, space, stroke, type } from '../ui/theme.ts';

export function FilterNotice() {
  return (
    <View style={styles.notice}>
      <Icon name="alert" color={color.warning} size={20} />
      <Text style={styles.text}>
        Andere sehen hier ***. Unser automatischer Filter hat anstößige Sprache erkannt (
        <Link href={LEGAL_URLS.nutzungsbedingungen} style={styles.link}>
          Nutzungsbedingungen
        </Link>
        , Abschnitt 5). Das gilt überall, bis du den Text änderst. Falsch erkannt? Schreib an{' '}
        <Link href="mailto:info@goldsteinpt.de" style={styles.link}>
          info@goldsteinpt.de
        </Link>
        . Auch der Rechtsweg steht dir offen.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    gap: space[2],
    padding: space[3],
    borderWidth: stroke.thin,
    borderColor: color.warning,
    borderRadius: radius.sm,
    backgroundColor: color.surface1,
  },
  text: { ...type.bodySmall, color: color.textSecondary, flex: 1 },
  link: { color: color.accent, textDecorationLine: 'underline' },
});
