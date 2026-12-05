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
import type { Config } from './config.ts';
import type { Database } from './db/client.ts';
import type { Mailer } from './mail.ts';
import type { MediaStorage } from './media/storage.ts';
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
  /** Verbindung als Rolle api. Ohne db und auth gibt es keine Anmeldung. */
  db?: Database;
  auth?: Auth;
  /** Ablage der Mediendateien. Ohne sie gibt es keine Bilder. */
  storage?: MediaStorage;
}

export interface AppOptions {
  config: Config;
  logger?: FastifyServerOptions['logger'];
  /** Ohne Dienste startet nur das Grundgerüst (Tests ohne Datenbank). */
  services?: AppServices;
}

export async function buildApp({ config, logger, services }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger ?? {
      level: config.LOG_LEVEL,
      // Keine Zugangsdaten und Sitzungen im Log.
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        censor: '[entfernt]',
      },
      // Keine IP-Adressen und keine Query-Strings (Codes in Bestätigungslinks)
      // im Log, nur Methode und Pfad (#110).
      serializers: {
        req: (request: { method: string; url: string }) => ({
          method: request.method,
          url: request.url.split('?', 1)[0] ?? '',
        }),
      },
    },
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
  });

  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send({ error: 'Nicht gefunden' });
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) {
      request.log.error({ err: error }, 'Unerwarteter Fehler');
      void reply.code(500).send({ error: 'Interner Fehler' });
      return;
    }
    // 4xx: Meldung des Frameworks (z. B. Validierung, Rate Limit) weitergeben.
    void reply.code(status).send({ error: error.message });
  });

  await app.register(healthRoutes);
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
      communityRoutes(app, {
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
