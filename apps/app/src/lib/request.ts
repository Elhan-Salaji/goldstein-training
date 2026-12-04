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
}

export function buildRequest({ method, body, token, native }: RequestOptions): RequestInit {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (native && token !== null) headers['authorization'] = `Bearer ${token}`;
  return {
    method,
    headers,
    // Web: Sitzungs-Cookie mitschicken. Nativ: Cookies gar nicht anfassen, sonst
    // landete die Sitzung zusätzlich im Cookie-Speicher des Systems (nicht im Keychain).
    credentials: native ? 'omit' : 'include',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

/** Neues Token aus der Antwort (Anmeldung, Zwei-Faktor), sonst null. */
export function issuedToken(headers: Headers): string | null {
  const token = headers.get('set-auth-token');
  return token === null || token.trim() === '' ? null : token;
}
