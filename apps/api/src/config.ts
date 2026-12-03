/**
 * Konfiguration nur aus Umgebungsvariablen. Fehlt etwas oder ist es ungültig,
 * startet die API nicht. Werte stehen lokal in apps/api/.env (siehe .env.example).
 */
import * as z from 'zod';

const origins = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ })).min(1));

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Erlaubte Origins für CORS mit Credentials, kommagetrennt.
  WEB_ORIGINS: origins,
  // Anzahl vertrauenswürdiger Proxys vor der API (Caddy = 1). 0 lokal.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(120),
  // Laufzeit-Verbindungen: DATABASE_URL als Rolle api, DATABASE_AUTH_URL als Rolle auth.
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DATABASE_AUTH_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Öffentliche Adresse der API, z. B. https://api.goldsteinpt.de. Links in Mails zeigen dorthin.
  PUBLIC_API_URL: z.url({ protocol: /^https?$/ }),
  // Mindestens 32 Zeichen: openssl rand -hex 32
  BETTER_AUTH_SECRET: z.string().min(32),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }),
  MAIL_FROM: z.string().min(3),
  // Empfänger der Kontaktformulare der Website.
  CONTACT_TO: z.email(),
  // Signiert die ALTCHA-Rätsel. Mindestens 32 Zeichen: openssl rand -hex 32
  ALTCHA_HMAC_SECRET: z.string().min(32),
  // Ordner für Mediendateien, außerhalb jedes Webroots (ADR 0013).
  MEDIA_DIR: z.string().min(1).default('.data/media'),
  // Prüfung gegen Have I Been Pwned (nur die ersten 5 Zeichen des SHA-1-Hashes gehen hinaus).
  PASSWORD_BREACH_CHECK: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Ungültige Konfiguration: ${fields}`);
  }
  return result.data;
}
