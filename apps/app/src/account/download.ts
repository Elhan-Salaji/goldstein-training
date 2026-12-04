/**
 * Datei von der API herunterladen (Datenexport). Im Web mit dem
 * Sitzungs-Cookie, die Datei entsteht im Browser. Auf iOS und Android kommt
 * das Teilen-Menü mit Phase 4.
 */
import { Platform } from 'react-native';
import { API_URL, ApiError } from '../lib/api.ts';
import { fileNameFrom } from './forms.ts';

export async function download(path: string, fallbackName: string): Promise<void> {
  if (Platform.OS !== 'web') {
    throw new ApiError(0, 'Der Export ist vorerst nur im Browser möglich.');
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { credentials: 'include' });
  } catch {
    throw new ApiError(0, 'Die API ist nicht erreichbar.');
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      response.status === 429
        ? 'Zu viele Exporte. Bitte versuch es in einer Stunde noch einmal.'
        : 'Der Export ist fehlgeschlagen.',
    );
  }
  saveBlob(
    await response.blob(),
    fileNameFrom(response.headers.get('content-disposition'), fallbackName),
  );
}

/** Blob als Datei speichern lassen (nur im Browser). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
