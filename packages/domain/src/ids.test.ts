import { describe, expect, it } from 'vitest';
import { uuidv7 } from './ids.ts';

const fixed = (value: number) => (length: number) => new Uint8Array(length).fill(value);

describe('uuidv7', () => {
  it('Zeit vorne, Version 7, Variante RFC 9562', () => {
    const id = uuidv7(fixed(0xff), 0x0123456789ab);
    expect(id).toBe('01234567-89ab-7fff-bfff-ffffffffffff');
    expect(uuidv7(fixed(0), 0)).toBe('00000000-0000-7000-8000-000000000000');
  });

  it('später erzeugt sortiert hinter früher', () => {
    let seed = 7;
    const random = (length: number) =>
      Uint8Array.from({ length }, () => (seed = (seed * 31 + 11) % 256));
    const ids = [1_700_000_000_000, 1_700_000_000_001, 1_800_000_000_000].map((ms) =>
      uuidv7(random, ms),
    );
    expect([...ids].sort()).toEqual(ids);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('lehnt falsche Eingaben ab', () => {
    expect(() => uuidv7(fixed(0), -1)).toThrow(RangeError);
    expect(() => uuidv7(() => new Uint8Array(8))).toThrow(RangeError);
  });
});
