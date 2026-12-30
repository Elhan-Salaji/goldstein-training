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

/** Eigener Rechner und der Mailserver der Probe aus Compose: kein Weg über fremde Netze. */
function isLocalHost(host: string): boolean {
  return ['localhost', '[::1]', 'mailpit'].includes(host) || /^127(\.\d{1,3}){3}$/.test(host);
}

/** In Produktion sendet smtp:// an fremde Server nur mit STARTTLS. */
export function requiresStartTls(config: { NODE_ENV: string; SMTP_URL: string }): boolean {
  const url = new URL(config.SMTP_URL);
  return config.NODE_ENV === 'production' && url.protocol === 'smtp:' && !isLocalHost(url.hostname);
}

/** Feste Meldung für jeden Fehler an SMTP_URL. Der Wert enthält das Passwort. */
const SMTP_RULE =
  'erwartet smtp:// oder smtps:// mit Host (Umlaute als Punycode), Sonderzeichen im ' +
  'Passwort prozentkodiert, in Produktion keine Query (nichts ab einem ?)';

/**
 * Ein rohes ?, # oder / im Passwort beendet die Autorität: Aus smtp://u:12#…
 * würde der Host "u". Solche Reste und Hosts, die nodemailer ablehnt (dessen
 * Fehler die ganze URL enthält), gelten als ungültig.
 */
function isSmtpUrl(value: string): boolean {
  if (!URL.canParse(value) || value.includes('#')) return false;
  const url = new URL(value);
  return (
    (url.protocol === 'smtp:' || url.protocol === 'smtps:') &&
    /^(\[[\da-fA-F:.]+\]|[\w.-]+)$/.test(url.hostname) &&
    (url.pathname === '' || url.pathname === '/') &&
    !url.search.includes('@')
  );
}

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Erlaubte Origins für CORS mit Credentials, kommagetrennt.
  WEB_ORIGINS: origins,
  // Adresse der Web-App, Ziel der Links in Mails. Ohne Angabe die erste aus
  // WEB_ORIGINS mit /app.
  WEB_APP_URL: z.url({ protocol: /^https?$/ }).optional(),
  // Registrierungen je Minute und IP. In Produktion höchstens 10.
  SIGN_UP_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(5),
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
  SMTP_URL: z.string().refine(isSmtpUrl),
  MAIL_FROM: z.string().min(3),
  // Empfänger der Kontaktformulare der Website und der Hinweise auf neue Meldungen.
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

/** Mehr ließe Fremde in großer Zahl Bestätigungsmails verschicken. */
const MAX_SIGN_UP_LIMIT = 10;

/** https und nicht der eigene Rechner. */
function isPublicOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname } = new URL(value);
  const local = /(^|\.)localhost\.?$|^127\.|^0\.0\.0\.0$|^\[::1?\]$/;
  return protocol === 'https:' && !local.test(hostname);
}

const checkedSchema = configSchema.superRefine((config, context) => {
  if (config.NODE_ENV === 'production') {
    const reject = (name: string) => {
      context.addIssue({ code: 'custom', path: [name] });
    };
    const { WEB_APP_URL: web, WEB_ORIGINS: list } = config;
    if (Array.isArray(list) && !list.every(isPublicOrigin)) reject('WEB_ORIGINS');
    if (web !== undefined && !isPublicOrigin(web)) reject('WEB_APP_URL');
    if (config.SIGN_UP_LIMIT_PER_MINUTE > MAX_SIGN_UP_LIMIT) reject('SIGN_UP_LIMIT_PER_MINUTE');
  }
  // Better Auth leitet nur zu Adressen aus WEB_ORIGINS weiter.
  const { WEB_APP_URL: app, WEB_ORIGINS: allowed } = config;
  if (app !== undefined && URL.canParse(app) && Array.isArray(allowed)) {
    const origin = new URL(app).origin;
    if (!allowed.some((entry) => URL.canParse(entry) && new URL(entry).origin === origin)) {
      context.addIssue({ code: 'custom', path: ['WEB_APP_URL'] });
    }
  }
  // Läuft auch, wenn das Feld schon abgelehnt ist. new URL würfe dann mit dem Wert.
  if (config.NODE_ENV !== 'production' || !isSmtpUrl(config.SMTP_URL)) return;
  // nodemailer liest jede Query als Option, auch url= (ersetzt das Ziel) und
  // logger=true (SMTP-Verkehr mit Adressen auf stdout).
  if (config.SMTP_URL.includes('?')) {
    context.addIssue({ code: 'custom', path: ['SMTP_URL'] });
  }
});

export type Config = z.infer<typeof configSchema>;

/** Adresse der Web-App ohne Schrägstrich am Ende, Ziel der Links in Mails. */
export function webAppUrl(config: Pick<Config, 'WEB_APP_URL' | 'WEB_ORIGINS'>): string {
  return (config.WEB_APP_URL ?? `${config.WEB_ORIGINS[0] ?? ''}/app`).replace(/\/$/, '');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = checkedSchema.safeParse(env);
  if (!result.success) {
    // Nur Namen, bei SMTP_URL dazu die Regel. Nie Werte.
    const names = new Set(result.error.issues.map((issue) => issue.path.join('.')));
    const fields = [...names]
      .map((name) => (name === 'SMTP_URL' ? `${name} (${SMTP_RULE})` : name))
      .join(', ');
    throw new Error(`Ungültige Konfiguration: ${fields}`);
  }
  return result.data;
}
