/**
 * Wie eine Anfrage an die API aussieht, getrennt nach Web (Cookie) und
 * iOS/Android (Bearer-Token). Ohne Abhängigkeit von React Native, damit es
 * sich testen lässt.
 */

export interface RequestOptions {
  method: string;
  body?: unknown;
  /** Token aus dem Keychain, nur auf iOS und Android. */
  token: string | null;
  native: boolean;
  /** Offener zweiter Anmeldeschritt auf iOS und Android, siehe `challengeCookie`. */
  challenge?: Challenge | null;
}

export interface Challenge {
  cookie: string;
  /** Sobald ein Cookie mitgeht, verlangt Better Auth eine vertraute Herkunft. */
  origin: string;
}

export function buildRequest({
  method,
  body,
  token,
  native,
  challenge = null,
}: RequestOptions): RequestInit {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (native && token !== null) headers['authorization'] = `Bearer ${token}`;
  if (native && challenge !== null) {
    headers['cookie'] = challenge.cookie;
    headers['origin'] = challenge.origin;
  }
  return {
    method,
    headers,
    // Web: Sitzungs-Cookie mitschicken. Nativ: Cookies gar nicht anfassen, sonst
    // landete die Sitzung zusätzlich im Cookie-Speicher des Systems (nicht im Keychain).
    credentials: native ? 'omit' : 'include',
    // Die API leitet nie um. Ohne Browser gingen Token und Cookie sonst mit ans Ziel.
    ...(native ? { redirect: 'error' as const } : {}),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

/**
 * Das Zwischen-Cookie der Zwei-Faktor-Anmeldung aus `set-cookie`, als
 * `name=wert`. Im Web verwaltet es der Browser, dort kommt hier nichts an.
 * Mehrere Cookies stehen in einem Header, durch Kommas getrennt; ein gelöschtes
 * (leerer Wert) zählt nicht.
 */
export function challengeCookie(headers: Headers): string | null {
  const found = /(?:^|,)\s*((?:__Secure-)?gt\.two_factor=[^;,\s]+)/.exec(
    headers.get('set-cookie') ?? '',
  );
  return found?.[1] ?? null;
}

/** Neues Token aus der Antwort (Anmeldung, Zwei-Faktor), sonst null. */
export function issuedToken(headers: Headers): string | null {
  const token = headers.get('set-auth-token');
  return token === null || token.trim() === '' ? null : token;
}
