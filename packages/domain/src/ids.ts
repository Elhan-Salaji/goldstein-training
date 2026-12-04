/**
 * UUIDv7 (RFC 9562): 48 Bit Millisekunden, dann Zufall. Die App vergibt IDs
 * offline (ADR 0008), zeitlich sortierbar wie die IDs der Datenbank. Die
 * Zufallsquelle kommt von außen (Web: crypto, nativ: expo-crypto).
 */
export type RandomBytes = (length: number) => Uint8Array;

export function uuidv7(randomBytes: RandomBytes, now: number = Date.now()): string {
  if (!Number.isSafeInteger(now) || now < 0) throw new RangeError('Ungültiger Zeitpunkt');
  const bytes = randomBytes(16);
  if (bytes.length !== 16) throw new RangeError('Es werden 16 Zufallsbytes gebraucht');
  let time = now;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = 0x70 | ((bytes[6] ?? 0) & 0x0f); // Version 7
  bytes[8] = 0x80 | ((bytes[8] ?? 0) & 0x3f); // Variante RFC 9562
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
