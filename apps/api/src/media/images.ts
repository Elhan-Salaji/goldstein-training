/**
 * Bild-Pipeline (ADR 0013): Typ per Magic Bytes prüfen, mit sharp dekodieren
 * und als WebP neu schreiben. Metadaten (EXIF, XMP, GPS, ICC-Kommentare)
 * übernimmt sharp nur auf Anfrage, hier also nie.
 */
import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** Schutz vor Dekompressionsbomben: höchstens 50 Megapixel. */
const MAX_PIXELS = 50_000_000;

export type ImageType = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif';

/** Wie sharp das Format in metadata() nennt. */
const SHARP_FORMAT: Record<ImageType, string> = {
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  gif: 'gif',
  avif: 'heif',
};
/** Animierte GIFs: höchstens so viele Einzelbilder. */
const MAX_FRAMES = 120;

export class ImageError extends Error {
  readonly reason: 'too_large' | 'unsupported' | 'broken';

  constructor(reason: 'too_large' | 'unsupported' | 'broken') {
    super(
      {
        too_large: 'Das Bild ist größer als 10 MB.',
        unsupported: 'Erlaubt sind JPEG, PNG, WebP, GIF und AVIF.',
        broken: 'Das Bild lässt sich nicht lesen.',
      }[reason],
    );
    this.reason = reason;
  }
}

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
  bytes.every((byte, index) => data[offset + index] === byte);
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/**
 * Erkennt den Typ an den ersten Bytes. SVG (Skripte) und alles andere ist
 * nicht erlaubt. HEIC fehlt, weil die vorkompilierten sharp-Pakete es aus
 * Lizenzgründen nicht dekodieren. Dafür kommen GIF und AVIF dazu, wger nutzt
 * beide (Abweichungen von ADR 0013).
 */
export function detectImageType(data: Uint8Array): ImageType | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(data, ascii('RIFF')) && startsWith(data, ascii('WEBP'), 8)) return 'webp';
  if (startsWith(data, ascii('GIF87a')) || startsWith(data, ascii('GIF89a'))) return 'gif';
  if (
    startsWith(data, ascii('ftyp'), 4) &&
    (startsWith(data, ascii('avif'), 8) || startsWith(data, ascii('avis'), 8))
  ) {
    return 'avif';
  }
  return null;
}

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
}

const SIZES = { full: 1200, thumb: 320 } as const;

export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length > IMAGE_MAX_BYTES) throw new ImageError('too_large');
  const type = detectImageType(input);
  if (type === null) throw new ImageError('unsupported');

  try {
    const open = (animated: boolean) =>
      sharp(input, {
        failOn: 'error',
        limitInputPixels: MAX_PIXELS,
        animated,
      }).rotate();
    // Nur das erkannte Format zulassen, damit sharp nicht selbst rät.
    const meta = await open(false).metadata();
    if (meta.format !== SHARP_FORMAT[type]) throw new ImageError('unsupported');
    if (type === 'avif' && meta.compression !== 'av1') throw new ImageError('unsupported');
    if ((meta.pages ?? 1) > MAX_FRAMES) throw new ImageError('broken');

    // GIFs zeigen Bewegungsabläufe: groß animiert, Vorschau als Standbild.
    const render = (size: number, quality: number, animated: boolean) =>
      open(animated)
        .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer({ resolveWithObject: true });
    const full = await render(SIZES.full, 82, type === 'gif');
    const thumb = await render(SIZES.thumb, 75, false);

    return {
      full: full.data,
      thumb: thumb.data,
      width: full.info.width,
      // Bei Animationen ist info.height die Höhe aller Einzelbilder zusammen.
      height: full.info.pageHeight ?? full.info.height,
      sha256: createHash('sha256').update(full.data).digest('hex'),
    };
  } catch (error) {
    if (error instanceof ImageError) throw error;
    throw new ImageError('broken');
  }
}
