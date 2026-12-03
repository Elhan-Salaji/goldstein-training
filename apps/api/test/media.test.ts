import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { detectImageType, ImageError, processImage } from '../src/media/images.ts';
import { FileStorage, MemoryStorage } from '../src/media/storage.ts';

const image = (format: 'jpeg' | 'png' | 'webp' | 'gif' | 'avif', width = 2000, height = 1500) =>
  sharp({ create: { width, height, channels: 3, background: { r: 249, g: 162, b: 43 } } })
    .toFormat(format)
    .toBuffer();

const reason = async (input: Buffer) => {
  try {
    await processImage(input);
    return 'ok';
  } catch (error) {
    return error instanceof ImageError ? error.reason : String(error);
  }
};

describe('Bild-Pipeline', () => {
  it('erkennt JPEG, PNG und WebP an den ersten Bytes', async () => {
    expect(detectImageType(await image('jpeg', 10, 10))).toBe('jpeg');
    expect(detectImageType(await image('png', 10, 10))).toBe('png');
    expect(detectImageType(await image('webp', 10, 10))).toBe('webp');
    expect(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageType(await image('gif', 10, 10))).toBe('gif');
    expect(detectImageType(await image('avif', 16, 16))).toBe('avif');
    expect(detectImageType(Buffer.from('BM'))).toBeNull();
  });

  it('schreibt WebP in zwei Größen, ohne zu vergrößern', async () => {
    const result = await processImage(await image('png'));
    expect(detectImageType(result.full)).toBe('webp');
    expect([result.width, result.height]).toEqual([1200, 900]);
    expect((await sharp(result.thumb).metadata()).width).toBe(320);
    const small = await processImage(await image('jpeg', 200, 100));
    expect([small.width, small.height]).toEqual([200, 100]);
  });

  it('macht aus animierten GIFs animiertes WebP, die Vorschau bleibt ein Standbild', async () => {
    const frames = await Promise.all(
      ['#000', '#fff', '#f9a22b'].map((background) =>
        sharp({ create: { width: 100, height: 80, channels: 3, background } })
          .raw()
          .toBuffer(),
      ),
    );
    const gif = await sharp(Buffer.concat(frames), {
      raw: { width: 100, height: 80 * 3, channels: 3, pageHeight: 80 },
    })
      .gif({ delay: [100, 100, 100] })
      .toBuffer();
    const result = await processImage(gif);
    expect([result.width, result.height]).toEqual([100, 80]);
    expect((await sharp(result.full, { animated: true }).metadata()).pages).toBe(3);
    expect((await sharp(result.thumb, { animated: true }).metadata()).pages ?? 1).toBe(1);
    expect(detectImageType(result.thumb)).toBe('webp');
    const avif = await processImage(await image('avif', 64, 48));
    expect([avif.width, avif.height]).toEqual([64, 48]);
  });

  it('entfernt EXIF mit GPS-Daten', async () => {
    const withGps = await sharp(await image('jpeg', 400, 300))
      .withExif({
        IFD0: { Copyright: 'Testkamera', Make: 'Telefon' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 46/1 0/1' },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeDefined();
    const result = await processImage(withGps);
    for (const variant of [result.full, result.thumb]) {
      const meta = await sharp(variant).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(variant.includes(Buffer.from('Telefon'))).toBe(false);
    }
  });

  it('lehnt SVG, falsche Endungen, kaputte und zu große Dateien ab', async () => {
    expect(await reason(Buffer.from('<svg onload="alert(1)"/>'))).toBe('unsupported');
    expect(await reason(Buffer.from('%PDF-1.7'))).toBe('unsupported');
    const png = await image('png', 10, 10);
    expect(await reason(Buffer.concat([png.subarray(0, 16), Buffer.alloc(64)]))).toBe('broken');
    expect(await reason(Buffer.alloc(10 * 1024 * 1024 + 1, 0xff))).toBe('too_large');
  });

  it('lehnt Dekompressionsbomben ab (mehr als 50 Megapixel)', async () => {
    const bomb = await sharp({
      create: { width: 10_000, height: 6_000, channels: 3, background: '#000' },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(bomb.length).toBeLessThan(10 * 1024 * 1024);
    expect(await reason(bomb)).toBe('broken');
  });
});

describe('Ablage', () => {
  it('nimmt nur UUIDs als Dateinamen, keine Pfade', async () => {
    const storage = new FileStorage('/nicht/benutzt');
    await expect(storage.put('../../etc/passwd', 'full', Buffer.from('x'))).rejects.toThrow(
      'Ungültige Medien-ID',
    );
    const memory = new MemoryStorage();
    await expect(memory.read('01938a6e-0000-7000-8000-000000000001', 'thumb')).resolves.toBeNull();
  });
});
