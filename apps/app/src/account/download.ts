/**
 * Datei von der API herunterladen (Datenexport). Im Web mit dem
 * Sitzungs-Cookie, die Datei entsteht im Browser. Auf iOS und Android mit dem
 * Token, danach öffnet sich das Teilen-Menü (Speichern, Mail, Dateien …).
 */
import { API_URL, ApiError } from '../lib/api.ts';
import { UNREACHABLE } from '../lib/errors.ts';
import { buildRequest } from '../lib/request.ts';
import { sessionToken, usesToken } from '../lib/token.ts';
import { shareFile } from '../native/share-file';
import { fileNameFrom } from './forms.ts';

export async function download(path: string, fallbackName: string): Promise<void> {
  let response: Response;
  try {
    const init = buildRequest({ method: 'GET', token: await sessionToken(), native: usesToken });
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  if (!response.ok) {
    throw new ApiError(
      response.status,
      response.status === 429
        ? 'Zu viele Exporte. Bitte versuch es in einer Stunde noch einmal.'
        : 'Der Export ist fehlgeschlagen.',
    );
  }
  const fileName = fileNameFrom(response.headers.get('content-disposition'), fallbackName);
  if (usesToken) {
    await shareFile(fileName, await response.text(), {
      mimeType: response.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream',
    });
    return;
  }
  saveBlob(await response.blob(), fileName);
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
