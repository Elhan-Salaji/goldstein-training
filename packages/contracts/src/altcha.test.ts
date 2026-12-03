import { createChallenge, solveChallenge, verifySolution } from 'altcha-lib';
import { deriveKey as deriveKeyNode } from 'altcha-lib/algorithms/sha';
import { describe, expect, it } from 'vitest';
import { deriveKeySha } from './altcha.ts';

const secret = 'nur-fuer-den-test-'.repeat(3);

describe('ALTCHA im Browser', () => {
  it('leitet denselben Schlüssel ab wie altcha-lib auf dem Server', async () => {
    const challenge = await createChallenge({
      algorithm: 'SHA-256',
      cost: 50,
      deriveKey: deriveKeyNode,
      hmacSignatureSecret: secret,
      expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    const solution = await solveChallenge({ challenge, deriveKey: deriveKeySha });
    expect(solution).not.toBeNull();
    if (solution === null) return;
    const result = await verifySolution({
      challenge,
      solution,
      deriveKey: deriveKeyNode,
      hmacSignatureSecret: secret,
    });
    expect(result.verified).toBe(true);
  });
});
