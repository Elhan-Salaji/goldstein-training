import { randomBytes } from 'node:crypto';
import { type Config, loadConfig } from '../src/config.ts';

/** Vollständige Testkonfiguration. Nichts davon ist ein echtes Geheimnis. */
export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig(testEnv(overrides));
}

/** Dieselben Werte als Umgebung, z. B. für einen eigenen Prozess. */
export function testEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ENV: 'test',
    WEB_ORIGINS: 'https://goldsteinpt.de',
    DATABASE_URL: 'postgres://api@127.0.0.1:5432/test',
    DATABASE_AUTH_URL: 'postgres://auth@127.0.0.1:5432/test',
    PUBLIC_API_URL: 'http://127.0.0.1:3000',
    // Pro Testlauf neu, damit kein festes Geheimnis im Repo steht.
    BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
    SMTP_URL: 'smtp://127.0.0.1:1025',
    MAIL_FROM: 'Goldstein Training <noreply@goldsteinpt.de>',
    PASSWORD_BREACH_CHECK: 'false',
    CONTACT_TO: 'info@goldsteinpt.de',
    ALTCHA_HMAC_SECRET: randomBytes(32).toString('hex'),
    ...overrides,
  };
}
