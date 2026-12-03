/** Eingabe und Anzeige von Körpermaßen auf Deutsch (Komma als Dezimaltrenner). */
import { BODY_METRIC_LIMITS, type BodyMetric } from '@gt/contracts';

/** "80,5" oder "80.5" → 80.5, sonst null. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(normalized)) return null;
  return Number(normalized);
}

export function valueProblem(metric: BodyMetric, text: string): string | null {
  const value = parseDecimal(text);
  const { min, max } = BODY_METRIC_LIMITS[metric];
  if (value === null) return 'Bitte gib eine Zahl ein, z. B. 80,5.';
  if (value < min || value > max) {
    return `Bitte gib einen Wert zwischen ${String(min)} und ${String(max)} ein.`;
  }
  return null;
}

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatValue = (value: number): string => number.format(value);
export const formatDate = (iso: string): string => date.format(new Date(iso));
