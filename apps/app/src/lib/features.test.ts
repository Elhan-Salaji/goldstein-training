import { describe, expect, it } from 'vitest';
import { hasFeature } from './features.ts';

describe('hasFeature', () => {
  it('nur ein ausdrückliches true schaltet ein', () => {
    expect(hasFeature({ features: { koerpermasse: true } }, 'koerpermasse')).toBe(true);
    expect(hasFeature({ features: { koerpermasse: false } }, 'koerpermasse')).toBe(false);
  });

  it('ohne Stand (alter Cache, abgemeldet) ist alles aus', () => {
    expect(hasFeature({}, 'koerpermasse')).toBe(false);
    expect(hasFeature(null, 'koerpermasse')).toBe(false);
    expect(hasFeature(undefined, 'koerpermasse')).toBe(false);
  });
});
