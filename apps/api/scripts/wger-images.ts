/**
 * Lädt die Übungsbilder aus wger, kodiert sie neu (WebP, ohne Metadaten) und
 * legt sie unter MEDIA_DIR ab. Vorher muss wger:import gelaufen sein.
 *
 *   pnpm --filter @gt/api wger:images
 *
 * Braucht DATABASE_ADMIN_URL, MIGRATOR_PASSWORD und MEDIA_DIR.
 * Wiederholbar: Bekannte Bilder lädt es nicht erneut.
 */
import { createDatabase } from '../src/db/client.ts';
import { IMAGE_MAX_BYTES } from '../src/media/images.ts';
import { FileStorage } from '../src/media/storage.ts';
import { download, fetchAll } from '../src/wger/fetch.ts';
import { importImages, type WgerImage } from '../src/wger/images.ts';
import type { WgerLicense } from '../src/wger/transform.ts';

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} fehlt`);
  return value;
};

const migratorUrl = new URL(required('DATABASE_ADMIN_URL'));
migratorUrl.username = 'migrator';
migratorUrl.password = required('MIGRATOR_PASSWORD');
const { db, pool } = createDatabase(migratorUrl.toString(), { max: 2 });
const storage = new FileStorage(required('MEDIA_DIR'));

try {
  const [licenses, images] = await Promise.all([
    fetchAll<WgerLicense>('license/'),
    fetchAll<WgerImage>('exerciseimage/'),
  ]);
  const result = await importImages(
    db,
    storage,
    images,
    new Map(licenses.map((license) => [license.id, license])),
    (url) => download(url, IMAGE_MAX_BYTES),
  );
  process.stdout.write(
    `wger-Bilder: ${String(images.length)} gelesen, ${String(result.created)} neu, ` +
      `${String(result.updated)} aktualisiert, ${String(result.skipped)} ohne Übung, ` +
      `${String(result.failed.length)} fehlgeschlagen.\n`,
  );
  for (const failure of result.failed) {
    process.stdout.write(`  ${failure.uuid}: ${failure.reason}\n`);
  }
} finally {
  await pool.end();
}
