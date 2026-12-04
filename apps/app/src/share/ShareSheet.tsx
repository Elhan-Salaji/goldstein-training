/** Vorschau des teilbaren Bildes mit „Bild teilen“. */
import type { WorkoutDetail } from '@gt/contracts';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { errorText } from '../lib/api.ts';
import { berlinDay } from '../lib/format.ts';
import { Body, Button, colors, ErrorText, SectionTitle } from '../ui/components.tsx';
import type { MetricsByType } from '../workout/draft.ts';
import { CARD_HEIGHT, CARD_WIDTH, shareCardSvg, shareData } from './card.ts';
import { shareFileName, shareImage } from './share-image.ts';

const MESSAGES = {
  shared: 'Geteilt.',
  saved: 'Bild gespeichert. Du findest es in deinen Downloads.',
  cancelled: '',
  unsupported: 'Teilen kommt mit der Handy-App. Im Browser funktioniert es schon.',
} as const;

export function ShareSheet({
  workout,
  byType,
  visible,
  onClose,
}: {
  workout: WorkoutDetail;
  byType: MetricsByType;
  visible: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const svg = shareCardSvg(shareData(workout, byType));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          <View style={styles.sheet}>
            <SectionTitle>Workout teilen</SectionTitle>
            <Body muted>Ohne Notizen und ohne Körperdaten.</Body>
            <View
              style={styles.preview}
              role="img"
              aria-label={`Vorschau: ${workout.name} mit Dauer, Volumen, Sätzen und Rekorden`}
            >
              <SvgXml xml={svg} width="100%" height="100%" />
            </View>
            <ErrorText>{error}</ErrorText>
            {message !== '' && <Body muted>{message}</Body>}
            <Button
              label="Bild teilen"
              busy={busy}
              onPress={() => {
                setBusy(true);
                setError('');
                setMessage('');
                shareImage(svg, shareFileName(berlinDay(new Date(workout.startedAt))))
                  .then((outcome) => {
                    setMessage(MESSAGES[outcome]);
                  })
                  .catch((caught: unknown) => {
                    setError(errorText(caught));
                  })
                  .finally(() => {
                    setBusy(false);
                  });
              }}
            />
            <Button label="Schließen" variant="secondary" onPress={onClose} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.7)' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 16 },
  sheet: {
    backgroundColor: colors.background,
    padding: 16,
    gap: 12,
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  preview: {
    width: '100%',
    aspectRatio: CARD_WIDTH / CARD_HEIGHT,
    backgroundColor: colors.surface,
  },
});
