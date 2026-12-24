import { describe, expect, it } from 'vitest';
import { httpsUrl } from './links.ts';

describe('httpsUrl', () => {
  it('lässt https durch', () => {
    expect(httpsUrl('https://creativecommons.org/licenses/by-sa/4.0/')).toBe(
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
  });

  it.each([
    'http://example.org',
    'javascript:alert(1)',
    'data:text/html,x',
    'intent://scan/#Intent;end',
    'file:///etc/passwd',
    '//example.org',
    'kein Link',
    '',
    null,
    undefined,
  ])('bietet %s nicht an', (value) => {
    expect(httpsUrl(value)).toBeNull();
  });
});
