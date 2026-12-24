/**
 * Adressen aus Daten vom Server (z. B. Lizenzen aus dem wger-Import) öffnet die
 * App nur per https. Alles andere (javascript:, data:, intent:, http:) entfällt.
 */
export function httpsUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
