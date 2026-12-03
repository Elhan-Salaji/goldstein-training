/**
 * SHA-Schlüsselableitung für ALTCHA im Browser.
 *
 * altcha-lib leitet den Schlüssel mit createHash aus node:crypto ab, das es im
 * Browser nicht gibt. Diese Fassung rechnet dasselbe mit der Web Crypto API:
 * cost-mal SHA-256, beginnend mit salt + password, gekürzt auf keyLength.
 * Der Server prüft mit der Node-Fassung, beide Ergebnisse müssen gleich sein
 * (Test in altcha.test.ts).
 */
import type { DeriveKeyFunction } from 'altcha-lib';

export const deriveKeySha: DeriveKeyFunction = async (parameters, salt, password) => {
  const iterations = Math.max(1, parameters.cost);
  let data = new Uint8Array(salt.length + password.length);
  data.set(salt);
  data.set(password, salt.length);
  for (let i = 0; i < iterations; i++) {
    data = new Uint8Array(await crypto.subtle.digest(parameters.algorithm, data));
  }
  return { parameters: {}, derivedKey: data.subarray(0, parameters.keyLength) };
};
