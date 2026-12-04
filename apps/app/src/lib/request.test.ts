import { describe, expect, it } from 'vitest';
import { buildRequest, issuedToken } from './request.ts';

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
    });
    expect(buildRequest({ method: 'GET', token: null, native: true }).headers).toEqual({});
  });

  it('liest ein neues Token aus der Antwort', () => {
    expect(issuedToken(new Headers({ 'set-auth-token': 'neu.sig' }))).toBe('neu.sig');
    expect(issuedToken(new Headers())).toBeNull();
    expect(issuedToken(new Headers({ 'set-auth-token': ' ' }))).toBeNull();
  });
});
