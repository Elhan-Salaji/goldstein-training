/** Web: Teilen über Dateien gibt es hier nicht, der Browser lädt herunter (siehe share-file.native.ts). */
import { ApiError } from '../lib/errors.ts';

export const shareFile: (
  fileName: string,
  content: string,
  options: { mimeType: string; base64?: boolean },
) => Promise<void> = () => Promise.reject(new ApiError(0, 'Teilen ist nur in der App verfügbar.'));
