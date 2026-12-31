/**
 * Baut die Fastify-Instanz ohne zu lauschen. server.ts startet sie,
 * Tests rufen sie mit app.inject() auf.
 */
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';
import type { Auth } from './auth/auth.ts';
import { authRoutes } from './auth/routes.ts';
import { type Config, webAppUrl } from './config.ts';
import type { Database } from './db/client.ts';
import { loggableError, loggableUrl } from './log.ts';
import type { Mailer } from './mail.ts';
import { createOutbox, type Outbox } from './outbox.ts';
import { createReportNotifier } from './community/report-mail.ts';
import type { MediaStorage } from './media/storage.ts';
import {
  isMissingGrant,
  isRowSecurityViolation,
  PG_CHARACTER_NOT_IN_REPERTOIRE,
  pgErrorCode,
  UNSTORABLE_TEXT,
} from './routes/validation.ts';
import { exerciseRoutes } from './routes/exercises.ts';
import { contactRoutes } from './routes/kontakt.ts';
import { healthRoutes } from './routes/health.ts';
import { mediaRoutes } from './routes/media.ts';
import { routineRoutes } from './routes/routines.ts';
import { workoutRoutes } from './routes/workouts.ts';
import { statsRoutes } from './routes/stats.ts';
import { accountRoutes } from './routes/account.ts';
import { bodyRoutes } from './routes/body.ts';
import { featureRoutes } from './routes/features.ts';
import { adminMilestoneRoutes } from './routes/admin-milestones.ts';
import { openApiRoutes } from './routes/openapi.ts';
import { syncRoutes } from './routes/sync.ts';
import { communityRoutes } from './routes/community.ts';
import { trainerRoutes } from './routes/trainer.ts';

export interface AppServices {
  mailer: Mailer;
  /** Versand neben der Anfrage, dieselbe Warteschlange wie bei der Anmeldung. */
  outbox?: Outbox;
  /** Verbindung als Rolle api. Ohne db und auth gibt es keine Anmeldung. */
  db?: Database;
  auth?: Auth;
  /** Verbindung als Rolle auth, nur für die Bereitschaftsprüfung. */
  authDb?: Database;
  /** Ablage der Mediendateien. Ohne sie gibt es keine Bilder. */
  storage?: MediaStorage;
}

export interface AppOptions {
  config: Config;
  logger?: FastifyServerOptions['logger'];
  /** Ohne Dienste startet nur das Grundgerüst (Tests ohne Datenbank). */
  services?: AppServices;
}

/** Höchstzahl gemerkter Schlüssel je Limit, wie die Vorgabe des Plugins. */
const MAX_RATE_LIMIT_KEYS = 5000;

type CounterCallback = (error: null, result: { current: number; ttl: number }) => void;

/**
 * Zähler für @fastify/rate-limit, die mit ihrem Zeitfenster verschwinden. Der
 * Speicher des Plugins behält Einträge (also IP-Adressen), bis 5000 neuere sie
 * verdrängen. Hier löscht ein Timer jeden Eintrag am Ende seines Fensters, das
 * Formular hält eine IP damit höchstens eine Stunde.
 */
export class ExpiringStore {
  private readonly entries = new Map<
    string,
    { count: number; end: number; timer: NodeJS.Timeout }
  >();

  incr(key: string, callback: CounterCallback, timeWindow: number): void {
    const now = Date.now();
    let entry = this.entries.get(key);
    if (entry === undefined || entry.end <= now) {
      this.delete(key);
      const oldest = this.entries.keys().next();
      if (this.entries.size >= MAX_RATE_LIMIT_KEYS && !oldest.done) this.delete(oldest.value);
      // unref: Offene Zähler halten das Beenden des Prozesses nicht auf.
      const timer = setTimeout(() => this.entries.delete(key), timeWindow).unref();
      entry = { count: 0, end: now + timeWindow, timer };
      this.entries.set(key, entry);
    }
    entry.count += 1;
    callback(null, { current: entry.count, ttl: entry.end - now });
  }

  /** Eigene Zähler je Route mit abweichendem Limit. */
  child(): ExpiringStore {
    return new ExpiringStore();
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }

  private delete(key: string): void {
    clearTimeout(this.entries.get(key)?.timer);
    this.entries.delete(key);
  }
}

export async function buildApp({ config, logger, services }: AppOptions): Promise<FastifyInstance> {
  const logDefaults = {
    level: config.LOG_LEVEL,
    // Keine Zugangsdaten und Sitzungen im Log.
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      censor: '[entfernt]',
    },
    serializers: {
      // Keine IP-Adressen, Query-Strings und Reset-Codes, nur Methode und Pfad (#110).
      req: (request: { method: string; url: string }) => ({
        method: request.method,
        url: loggableUrl(request.url),
      }),
      // Netz für alle Stellen, die { err } loggen, auch in Fastify selbst.
      err: (error: unknown) =>
        (error instanceof Error ? loggableError(error) : error) as FastifyError,
    },
  };

  const app = Fastify({
    // Tests geben Ziel und Stufe vor, die Bereinigung gilt trotzdem.
    logger:
      logger === false
        ? false
        : ({ ...logDefaults, ...(typeof logger === 'object' ? logger : {}) } as Exclude<
            FastifyServerOptions['logger'],
            undefined
          >),
    // Nur so viele Proxys wie angegeben dürfen X-Forwarded-For setzen.
    trustProxy: (_address, hop) => hop < config.TRUST_PROXY_HOPS,
    bodyLimit: 64 * 1024,
    // Request-IDs nicht vom Client übernehmen.
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, {
    // Reine JSON-API: nichts laden, nicht einbetten.
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  await app.register(cors, {
    origin: config.WEB_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    // Dateiname beim Datenexport.
    exposedHeaders: ['content-disposition'],
    maxAge: 600,
  });

  await app.register(rateLimit, {
    max: config.RATE_LIMIT_PER_MINUTE,
    timeWindow: '1 minute',
    store: ExpiringStore,
  });

  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send({ error: 'Nicht gefunden' });
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    // Eine Regel der Datenbank hat abgelehnt: fachliche Antwort statt 500. Ins Log
    // gehört es trotzdem, denn die API soll so etwas vorher selbst erkennen.
    if (isRowSecurityViolation(error)) {
      request.log.error({ err: error }, 'Von der Datenbank abgelehnt');
      void reply.code(403).send({ error: 'Dafür fehlt dir die Berechtigung.' });
      return;
    }
    if (pgErrorCode(error) === PG_CHARACTER_NOT_IN_REPERTOIRE) {
      void reply.code(400).send({ error: UNSTORABLE_TEXT });
      return;
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      const message = isMissingGrant(error)
        ? 'Datenbankrecht fehlt (GRANT), Migration oder Rollen prüfen'
        : 'Unerwarteter Fehler';
      request.log.error({ err: error }, message);
      void reply.code(500).send({ error: 'Interner Fehler' });
      return;
    }
    // 4xx: Meldung des Frameworks (z. B. Validierung, Rate Limit) weitergeben.
    void reply.code(status).send({ error: error.message });
  });

  await app.register(healthRoutes, {
    databases: [services?.db, services?.authDb].filter((db) => db !== undefined),
  });
  openApiRoutes(app);

  if (services !== undefined) {
    // Direkt aufrufen statt registrieren: requireUser soll für alle Routen gelten.
    if (services.db !== undefined && services.auth !== undefined) {
      authRoutes(app, {
        db: services.db,
        auth: services.auth,
        publicApiUrl: config.PUBLIC_API_URL,
      });
      exerciseRoutes(app, { db: services.db });
      routineRoutes(app, { db: services.db });
      workoutRoutes(app, { db: services.db });
      statsRoutes(app, { db: services.db });
      accountRoutes(app, { db: services.db });
      bodyRoutes(app, { db: services.db });
      featureRoutes(app, { db: services.db });
      adminMilestoneRoutes(app, { db: services.db });
      syncRoutes(app, { db: services.db });
      trainerRoutes(app, { db: services.db });
      const reports = createReportNotifier({
        mailer: services.mailer,
        outbox: services.outbox ?? createOutbox(),
        to: config.CONTACT_TO,
        moderationUrl: `${webAppUrl(config)}/admin/meldungen`,
        onError: (fields) => {
          app.log.error(fields, 'Mail zu neuer Meldung nicht zugestellt');
        },
      });
      app.addHook('onClose', () => reports.close());
      communityRoutes(app, {
        reports,
        db: services.db,
        mailer: services.mailer,
        replyTo: config.CONTACT_TO,
      });
    }
    if (services.db !== undefined && services.storage !== undefined) {
      mediaRoutes(app, { db: services.db, storage: services.storage });
    }
    contactRoutes(app, {
      mailer: services.mailer,
      to: config.CONTACT_TO,
      secret: config.ALTCHA_HMAC_SECRET,
    });
  }

  return app;
}
