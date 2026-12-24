/**
 * Bild teilen. Im Browser wird das SVG über ein Canvas zu PNG und geht an
 * das Teilen-Menü des Geräts, sonst als Download. Auf iOS und Android
 * zeichnet react-native-svg das PNG (nativePng), dann das Teilen-Menü.
 */
import { Platform } from 'react-native';
import { saveBlob } from '../account/download.ts';
import { shareFile } from '../native/share-file';
import { embedFonts } from './card-fonts.ts';
import { CARD_HEIGHT, CARD_WIDTH } from './card.ts';

export type ShareOutcome = 'shared' | 'saved' | 'cancelled' | 'unsupported';

async function svgToPng(svg: string): Promise<Blob> {
  const image = new Image(CARD_WIDTH, CARD_HEIGHT);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await embedFonts(svg))}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('Canvas nicht verfügbar');
  context.drawImage(image, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error('Bild konnte nicht erzeugt werden'));
      else resolve(blob);
    }, 'image/png');
  });
}

export async function shareImage(
  svg: string,
  fileName: string,
  /** Nur nativ: PNG als Base64, z. B. über Svg.toDataURL. */
  nativePng?: () => Promise<string>,
): Promise<ShareOutcome> {
  if (Platform.OS !== 'web') {
    if (nativePng === undefined) return 'unsupported';
    await shareFile(fileName, await nativePng(), { mimeType: 'image/png', base64: true });
    return 'shared';
  }
  const blob = await svgToPng(svg);
  const file = new File([blob], fileName, { type: 'image/png' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      throw error;
    }
  }
  saveBlob(blob, fileName);
  return 'saved';
}

/** „workout-2026-12-04.png“. */
export const shareFileName = (day: string): string => `workout-${day}.png`;
