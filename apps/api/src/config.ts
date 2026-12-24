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

/** Docker-Dienstnamen (ohne Punkt) und der eigene Rechner: kein Weg über fremde Netze. */
function isLocalHost(host: string): boolean {
  if (host.startsWith('[')) return host === '[::1]';
  return !host.includes('.') || host.startsWith('127.');
}

/** Parameter in der URL gehen vor unseren Optionen und könnten TLS abschalten. */
function weakensTls(url: URL): boolean {
  const unless = (name: string, allowed: string) =>
    url.searchParams.getAll(name).some((value) => value !== allowed);
  return (
    unless('requireTLS', 'true') ||
    unless('secure', 'true') ||
    unless('tls.rejectUnauthorized', 'true') ||
    unless('ignoreTLS', 'false') ||
    unless('opportunisticTLS', 'false') ||
    // Ersetzen den Host, nach dem sich die Ausnahme für lokale Server richtet.
    url.searchParams.has('host') ||
    url.searchParams.has('service')
  );
}

/** In Produktion sendet smtp:// an fremde Server nur mit STARTTLS. */
export function requiresStartTls(config: { NODE_ENV: string; SMTP_URL: string }): boolean {
  const url = new URL(config.SMTP_URL);
  return config.NODE_ENV === 'production' && url.protocol === 'smtp:' && !isLocalHost(url.hostname);
}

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

const checkedSchema = configSchema.superRefine((config, context) => {
  if (config.NODE_ENV === 'production' && weakensTls(new URL(config.SMTP_URL))) {
    context.addIssue({
      code: 'custom',
      path: ['SMTP_URL'],
      message: 'In Produktion darf die URL TLS nicht abschalten (Parameter entfernen)',
    });
  }
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = checkedSchema.safeParse(env);
  if (!result.success) {
    // Eigene Regeln mit Begründung, sonst nur der Name. Werte nie ausgeben.
    const fields = result.error.issues
      .map((issue) =>
        issue.code === 'custom'
          ? `${issue.path.join('.')} (${issue.message})`
          : issue.path.join('.'),
      )
      .join(', ');
    throw new Error(`Ungültige Konfiguration: ${fields}`);
  }
  return result.data;
}
