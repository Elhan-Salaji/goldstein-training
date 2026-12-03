/**
 * Übernimmt Bilder aus wger (/api/v2/exerciseimage/). Jedes Bild hat eine
 * eigene Lizenz und einen Autor, beides wird gespeichert und angezeigt.
 * Wiederholbar: Bekannte Bilder werden nicht erneut geladen, nur ihre
 * Lizenzangaben aktualisiert.
 */
import { and, eq } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { exercise, exerciseMedia, media } from '../db/schema/index.ts';
import { processImage } from '../media/images.ts';
import type { MediaStorage } from '../media/storage.ts';
import type { WgerLicense } from './transform.ts';

export interface WgerImage {
  uuid: string;
  exercise_uuid: string;
  image: string;
  is_main: boolean;
  license: number;
  license_author: string | null;
  is_ai_generated?: boolean;
}

/** Nur Bilder von wger selbst laden, keine beliebigen Adressen aus der Antwort. */
export const WGER_MEDIA_PREFIX = 'https://wger.de/media/';

export interface ImageImportResult {
  created: number;
  updated: number;
  skipped: number;
  failed: { uuid: string; reason: string }[];
}

const author = (value: string | null): string =>
  value !== null && value.trim() !== '' ? value.trim() : 'wger.de';

export async function importImages(
  db: Database,
  storage: MediaStorage,
  images: WgerImage[],
  licenses: Map<number, WgerLicense>,
  download: (url: string) => Promise<Buffer>,
): Promise<ImageImportResult> {
  const result: ImageImportResult = { created: 0, updated: 0, skipped: 0, failed: [] };

  // Hauptbild zuerst, dann in der Reihenfolge von wger.
  const ordered = [...images].sort((a, b) => Number(b.is_main) - Number(a.is_main));
  const positions = new Map<string, number>();

  for (const image of ordered) {
    const [target] = await db
      .select({ id: exercise.id })
      .from(exercise)
      .where(and(eq(exercise.source, 'wger'), eq(exercise.sourceRef, image.exercise_uuid)));
    if (target === undefined) {
      result.skipped++;
      continue;
    }
    const license = licenses.get(image.license);
    const licenseValues = {
      license: license?.short_name.trim() ?? null,
      licenseUrl: license?.url ?? null,
      licenseAuthor: author(image.license_author),
      aiGenerated: image.is_ai_generated === true,
    };
    const position = positions.get(target.id) ?? 0;
    positions.set(target.id, position + 1);

    const [known] = await db
      .select({ id: media.id })
      .from(media)
      .where(and(eq(media.source, 'wger'), eq(media.sourceRef, image.uuid)));
    if (known !== undefined) {
      await db.update(media).set(licenseValues).where(eq(media.id, known.id));
      result.updated++;
      continue;
    }

    if (!image.image.startsWith(WGER_MEDIA_PREFIX)) {
      result.failed.push({ uuid: image.uuid, reason: 'fremde Adresse' });
      continue;
    }
    try {
      const processed = await processImage(await download(image.image));
      await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(media)
          .values({
            mime: 'image/webp',
            bytes: processed.full.length,
            width: processed.width,
            height: processed.height,
            sha256: processed.sha256,
            visibility: 'public',
            source: 'wger',
            sourceRef: image.uuid,
            ...licenseValues,
          })
          .returning({ id: media.id });
        if (row === undefined) throw new Error('Medium nicht angelegt');
        // Dateien vor dem Commit schreiben: Scheitert das, gibt es keinen Eintrag ohne Datei.
        await storage.put(row.id, 'full', processed.full);
        await storage.put(row.id, 'thumb', processed.thumb);
        await tx.insert(exerciseMedia).values({
          exerciseId: target.id,
          mediaId: row.id,
          position,
          isMain: image.is_main,
        });
      });
      result.created++;
    } catch (error) {
      result.failed.push({
        uuid: image.uuid,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return result;
}
