import { createChallenge, solveChallenge, verifySolution } from 'altcha-lib';
import { deriveKey as deriveKeyNode } from 'altcha-lib/algorithms/sha';
import { describe, expect, it } from 'vitest';
import { deriveKeySha } from './altcha.ts';

const secret = 'nur-fuer-den-test-'.repeat(3);

describe('ALTCHA im Browser', () => {
  it('leitet denselben Schlüssel ab wie altcha-lib auf dem Server', async () => {
    // Rätsel mit bekannter Lösung (Zähler 3): Der Browser-Code braucht so genau
    // vier Versuche statt zufällig vieler. Ein zufälliges Rätsel dauerte auf
    // langsamen CI-Runnern manchmal über 5 Sekunden (#129).
    const challenge = await createChallenge({
      algorithm: 'SHA-256',
      counter: 3,
      cost: 50,
      deriveKey: deriveKeyNode,
      hmacSignatureSecret: secret,
      expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    const solution = await solveChallenge({ challenge, deriveKey: deriveKeySha });
    expect(solution?.counter).toBe(3);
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
