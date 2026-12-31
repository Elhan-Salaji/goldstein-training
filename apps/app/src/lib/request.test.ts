import { describe, expect, it } from 'vitest';
import { buildRequest, challengeCookie, issuedToken } from './request.ts';

describe('Anfragen an die API', () => {
  it('Web schickt das Cookie und nie einen Authorization-Header', () => {
    const init = buildRequest({ method: 'POST', body: { a: 1 }, token: 'geheim', native: false });
    expect(init).toEqual({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: '{"a":1}',
    });
  });

  it('iOS und Android schicken das Token und keine Cookies', () => {
    const init = buildRequest({ method: 'GET', token: 'abc.sig', native: true });
    expect(init).toEqual({
      method: 'GET',
      headers: { authorization: 'Bearer abc.sig' },
      credentials: 'omit',
      redirect: 'error',
    });
    expect(buildRequest({ method: 'GET', token: null, native: true }).headers).toEqual({});
  });

  it('liest ein neues Token aus der Antwort', () => {
    expect(issuedToken(new Headers({ 'set-auth-token': 'neu.sig' }))).toBe('neu.sig');
    expect(issuedToken(new Headers())).toBeNull();
    expect(issuedToken(new Headers({ 'set-auth-token': ' ' }))).toBeNull();
  });

  it('findet das Zwischen-Cookie der Zwei-Faktor-Anmeldung neben anderen Cookies', () => {
    const header =
      'gt.session_token=; Max-Age=0; Path=/, __Secure-gt.two_factor=2fa-abc.sig%3D; Max-Age=600; Expires=Wed, 30 Dec 2026 12:00:00 GMT; Path=/; HttpOnly';
    expect(challengeCookie(new Headers({ 'set-cookie': header }))).toBe(
      '__Secure-gt.two_factor=2fa-abc.sig%3D',
    );
    expect(challengeCookie(new Headers({ 'set-cookie': 'gt.two_factor=; Max-Age=0' }))).toBeNull();
    expect(challengeCookie(new Headers())).toBeNull();
  });

  it('schickt das Zwischen-Cookie samt Herkunft nur auf iOS und Android mit', () => {
    const challenge = { cookie: 'gt.two_factor=x', origin: 'https://goldsteinpt.de' };
    const native = buildRequest({ method: 'POST', token: null, native: true, challenge });
    expect(native.headers).toEqual({ cookie: challenge.cookie, origin: challenge.origin });
    expect(native.credentials).toBe('omit');
    expect(buildRequest({ method: 'POST', token: null, native: false, challenge }).headers).toEqual(
      {},
    );
  });
});
