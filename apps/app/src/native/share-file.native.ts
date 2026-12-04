/**
 * Dateien auf iOS und Android über das Teilen-Menü des Systems weitergeben
 * (#85). Die Datei liegt nur im Cache der App und wird beim nächsten Teilen
 * überschrieben.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ApiError } from '../lib/errors.ts';

export async function shareFile(
  fileName: string,
  content: string,
  { mimeType, base64 = false }: { mimeType: string; base64?: boolean },
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new ApiError(0, 'Teilen ist auf diesem Gerät nicht verfügbar.');
  }
  const file = new File(Paths.cache, fileName);
  await file.write(content, base64 ? { encoding: 'base64' } : {});
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName });
}
