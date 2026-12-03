/** Abruf der wger-API (https://wger.de/api/v2/). */

export const WGER_API = 'https://wger.de/api/v2';
const HEADERS = { accept: 'application/json', 'user-agent': 'goldstein-training-import' };

export async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = `${WGER_API}/${path}?limit=100`;
  while (next !== null) {
    const response: Response = await fetch(next, { headers: HEADERS });
    if (!response.ok) throw new Error(`wger antwortet mit ${String(response.status)}: ${next}`);
    const page = (await response.json()) as { next: string | null; results: T[] };
    items.push(...page.results);
    // Nur Folgeseiten von wger selbst abrufen.
    next = page.next !== null && page.next.startsWith(`${WGER_API}/`) ? page.next : null;
  }
  return items;
}

/** Lädt eine Datei, höchstens maxBytes groß. */
export async function download(url: string, maxBytes: number): Promise<Buffer> {
  const response = await fetch(url, { headers: { 'user-agent': HEADERS['user-agent'] } });
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  const length = Number(response.headers.get('content-length') ?? '0');
  if (length > maxBytes) throw new Error('Datei zu groß');
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > maxBytes) throw new Error('Datei zu groß');
  return data;
}
