/** Eingabe und Anzeige von Körpermaßen auf Deutsch (Komma als Dezimaltrenner). */
import { BODY_METRIC_LIMITS, type BodyMetric } from '@gt/contracts';

/** "80,5" oder "80.5" → 80.5, sonst null. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(normalized)) return null;
  return Number(normalized);
}

const NOT_A_NUMBER = 'Bitte gib eine Zahl ein, z. B. 80,5.';
const OUT_OF_RANGE = 'Bitte gib einen Wert zwischen';

/** Gehört die Meldung zum Eingabefeld (und nicht zum Speichern)? */
export const isValueProblem = (message: string): boolean =>
  message === NOT_A_NUMBER || message.startsWith(OUT_OF_RANGE);

export function valueProblem(metric: BodyMetric, text: string): string | null {
  const value = parseDecimal(text);
  const { min, max } = BODY_METRIC_LIMITS[metric];
  if (value === null) return NOT_A_NUMBER;
  if (value < min || value > max) {
    return `${OUT_OF_RANGE} ${String(min)} und ${String(max)} ein.`;
  }
  return null;
}

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatValue = (value: number): string => number.format(value);
export const formatDate = (iso: string): string => date.format(new Date(iso));
