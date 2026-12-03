/**
 * Passwort-Hashing mit Argon2id (ADR 0005). Parameter nach OWASP Password
 * Storage Cheat Sheet: 19 MiB Speicher, 2 Durchläufe, 1 Thread.
 */
import { hash, verify } from '@node-rs/argon2';

// Algorithm.Argon2id aus @node-rs/argon2. Das Paket exportiert ein const enum,
// das mit isolatedModules nicht importierbar ist.
const ARGON2ID = 2;

const options = {
  algorithm: ARGON2ID,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, options);
}

export async function verifyPassword(data: { hash: string; password: string }): Promise<boolean> {
  try {
    return await verify(data.hash, data.password);
  } catch {
    // Kaputter oder fremder Hash: wie falsches Passwort behandeln.
    return false;
  }
}
