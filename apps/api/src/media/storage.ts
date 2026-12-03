/**
 * Ablage der Mediendateien außerhalb jedes Webroots (ADR 0013). Der Pfad
 * entsteht nur aus der Medien-ID und der Variante, nie aus Eingaben.
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MEDIA_VARIANTS = ['full', 'thumb'] as const;
export type MediaVariant = (typeof MEDIA_VARIANTS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface MediaStorage {
  put(id: string, variant: MediaVariant, data: Buffer): Promise<void>;
  /** null, wenn die Datei fehlt. */
  read(id: string, variant: MediaVariant): Promise<Buffer | null>;
  /** Entfernt alle Varianten. Fehlende Dateien sind kein Fehler. */
  remove(id: string): Promise<void>;
}

function fileName(id: string, variant: MediaVariant): string {
  if (!UUID.test(id) || !MEDIA_VARIANTS.includes(variant)) {
    throw new Error('Ungültige Medien-ID');
  }
  return `${id}-${variant}.webp`;
}

export class FileStorage implements MediaStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  /** Unterordner nach den letzten zwei Zeichen, UUIDv7 beginnen alle gleich. */
  private path(id: string, variant: MediaVariant) {
    const name = fileName(id, variant);
    const dir = join(this.root, id.slice(-2));
    return { dir, file: join(dir, name) };
  }

  async put(id: string, variant: MediaVariant, data: Buffer): Promise<void> {
    const { dir, file } = this.path(id, variant);
    await mkdir(dir, { recursive: true, mode: 0o750 });
    // Erst vollständig schreiben, dann umbenennen: Leser sehen nie halbe Dateien.
    const temporary = `${file}.${process.pid.toString()}.tmp`;
    await writeFile(temporary, data, { mode: 0o640 });
    await rename(temporary, file);
  }

  async read(id: string, variant: MediaVariant): Promise<Buffer | null> {
    try {
      return await readFile(this.path(id, variant).file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    for (const variant of MEDIA_VARIANTS) {
      await rm(this.path(id, variant).file, { force: true });
    }
  }
}

/** Für Tests. */
export class MemoryStorage implements MediaStorage {
  readonly files = new Map<string, Buffer>();

  put(id: string, variant: MediaVariant, data: Buffer): Promise<void> {
    this.files.set(fileName(id, variant), data);
    return Promise.resolve();
  }

  read(id: string, variant: MediaVariant): Promise<Buffer | null> {
    return Promise.resolve(this.files.get(fileName(id, variant)) ?? null);
  }

  remove(id: string): Promise<void> {
    for (const variant of MEDIA_VARIANTS) this.files.delete(fileName(id, variant));
    return Promise.resolve();
  }
}
