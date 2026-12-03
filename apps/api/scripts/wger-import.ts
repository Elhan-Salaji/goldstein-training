/**
 * Importiert Übungen aus wger (https://wger.de, Daten CC-BY-SA).
 *
 *   pnpm --filter @gt/api wger:import
 *
 * Braucht DATABASE_ADMIN_URL und MIGRATOR_PASSWORD wie db:setup.
 * Wiederholbar: bestehende Übungen werden aktualisiert, IDs bleiben gleich.
 */
import { createDatabase } from '../src/db/client.ts';
import { importExercises, importMasterData, type WgerMuscle } from '../src/wger/import.ts';
import { transformExercise, type WgerExercise, type WgerLicense } from '../src/wger/transform.ts';

const API = 'https://wger.de/api/v2';

const required = (name: string): string => {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} fehlt`);
  return value;
};

async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = `${API}/${path}?limit=100`;
  while (next !== null) {
    const response: Response = await fetch(next, {
      headers: { accept: 'application/json', 'user-agent': 'goldstein-training-import' },
    });
    if (!response.ok) throw new Error(`wger antwortet mit ${String(response.status)}: ${next}`);
    const page = (await response.json()) as { next: string | null; results: T[] };
    items.push(...page.results);
    // Nur Folgeseiten von wger selbst abrufen.
    next = page.next !== null && page.next.startsWith(`${API}/`) ? page.next : null;
  }
  return items;
}

const migratorUrl = new URL(required('DATABASE_ADMIN_URL'));
migratorUrl.username = 'migrator';
migratorUrl.password = required('MIGRATOR_PASSWORD');
const { db, pool } = createDatabase(migratorUrl.toString(), { max: 2 });

try {
  const [licenses, muscles, exercises] = await Promise.all([
    fetchAll<WgerLicense>('license/'),
    fetchAll<WgerMuscle>('muscle/'),
    fetchAll<WgerExercise>('exerciseinfo/'),
  ]);
  const licenseMap = new Map(licenses.map((license) => [license.id, license]));
  const items = exercises
    .map((item) => transformExercise(item, licenseMap))
    .filter((item) => item !== null);

  await importMasterData(db, muscles);
  const result = await importExercises(db, items);
  const german = items.filter((item) => item.translations.some((t) => t.locale === 'de')).length;
  process.stdout.write(
    `wger: ${String(exercises.length)} Übungen gelesen, ${String(items.length)} übernommen ` +
      `(${String(german)} mit deutschem Namen), ${String(result.created)} neu, ` +
      `${String(result.updated)} aktualisiert.\n`,
  );
} finally {
  await pool.end();
}
