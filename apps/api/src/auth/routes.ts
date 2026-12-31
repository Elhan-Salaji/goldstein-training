/**
 * Bindet Better Auth unter /api/auth/* ein und stellt requireUser() bereit.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { asUser, type Database } from '../db/client.ts';
import { userRole } from '../db/schema/index.ts';
import { featureState } from '../features/flags.ts';
import { type Auth, CLIENT_IP_HEADER } from './auth.ts';

export type Role = 'admin' | 'trainer';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  twoFactorEnabled: boolean;
  roles: Role[];
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: CurrentUser | null;
  }
}

// Header, die nur Proxys oder wir selbst setzen dürfen.
const DROPPED_HEADERS = new Set(['host', 'x-forwarded-for', 'x-real-ip', CLIENT_IP_HEADER]);

function toFetchHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined || DROPPED_HEADERS.has(name)) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  // request.ip berücksichtigt TRUST_PROXY_HOPS, der Client kann ihn nicht fälschen.
  headers.set(CLIENT_IP_HEADER, request.ip);
  return headers;
}

export interface AuthRouteOptions {
  auth: Auth;
  /** Verbindung als Rolle api. */
  db: Database;
  publicApiUrl: string;
}

export function authRoutes(
  app: FastifyInstance,
  { auth, db, publicApiUrl }: AuthRouteOptions,
): void {
  app.decorateRequest('currentUser', null);

  app.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    async handler(request, reply) {
      // Die Adresse kommt aus der Konfiguration, nicht aus dem Host-Header.
      const url = new URL(request.url, publicApiUrl);
      const init: RequestInit = { method: request.method, headers: toFetchHeaders(request) };
      if (request.method === 'POST' && request.body !== undefined) {
        init.body = JSON.stringify(request.body);
      }
      const response = await auth.handler(new Request(url, init));
      // Mit onAPIError.throw meldet Better Auth eigene 500er nicht mehr selbst.
      if (response.status >= 500) {
        request.log.error({ statusCode: response.status }, 'Better Auth meldet einen Fehler');
      }

      void reply.status(response.status);
      response.headers.forEach((value, name) => {
        if (name !== 'set-cookie') void reply.header(name, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) void reply.header('set-cookie', cookies);
      if (response.body === null) return reply.send(null);
      // Better Auth antwortet mit JSON oder Weiterleitungen. Alles andere geht als
      // Text hinaus, damit der Browser nie HTML aus dieser Antwort rendert.
      if (!(response.headers.get('content-type') ?? '').startsWith('application/json')) {
        void reply.type('text/plain; charset=utf-8');
      }
      const body = await response.text();
      // Das Limit von Better Auth antwortet fest auf Englisch und ohne code. Andere
      // 429 wie die Sperre nach falschen Zwei-Faktor-Codes erkennt die App am code.
      if (response.status === 429 && (JSON.parse(body) as { code?: unknown }).code === undefined) {
        return reply.send({ message: 'Zu viele Anfragen. Bitte warte kurz.' });
      }
      // Antwort von Better Auth, Typ oben auf JSON oder Text begrenzt, dazu CSP default-src 'none'.
      // nosemgrep: javascript.express.security.audit.xss.direct-response-write.direct-response-write
      return reply.send(body);
    },
  });

  const loadUser = async (request: FastifyRequest): Promise<CurrentUser | null> => {
    const result = await auth.api.getSession({ headers: toFetchHeaders(request) });
    if (result === null) return null;
    const { roles, banned } = await asUser(db, result.user.id, async (tx) => ({
      // Admins sehen über die RLS alle Zeilen, daher der Filter.
      roles: await tx
        .select({ role: userRole.role })
        .from(userRole)
        .where(eq(userRole.userId, result.user.id)),
      banned: await tx.execute<{ banned: boolean }>(
        sql`select app.is_banned(${result.user.id}::uuid) as banned`,
      ),
    }));
    // Die Sperre beendet alle Sitzungen. Zur Sicherheit gilt sie auch hier.
    if (banned.rows[0]?.banned === true) return null;
    return {
      id: result.user.id,
      email: result.user.email,
      name: result.user.name,
      twoFactorEnabled: result.user.twoFactorEnabled === true,
      roles: roles.map((row) => row.role),
    };
  };

  app.decorate(
    'requireUser',
    (options: { role?: Role } = {}) =>
      async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
        const current = await loadUser(request);
        if (current === null) {
          return reply.code(401).send({ error: 'Nicht angemeldet' });
        }
        if (options.role !== undefined) {
          if (!current.roles.includes(options.role)) {
            return reply.code(403).send({ error: 'Keine Berechtigung' });
          }
          // Admins und Trainer arbeiten nur mit Zwei-Faktor-Anmeldung (ADR 0005).
          if (!current.twoFactorEnabled) {
            return reply.code(403).send({ error: 'Zwei-Faktor-Anmeldung erforderlich' });
          }
        }
        request.currentUser = current;
      },
  );

  // Mit dem Stand der Schalter, damit die App abgeschaltete Funktionen ausblendet (#110).
  app.get('/me', { preHandler: app.requireUser() }, async (request) => {
    const current = request.currentUser;
    if (current === null) throw new Error('requireUser fehlt vor der Route');
    return { ...current, features: await asUser(db, current.id, (tx) => featureState(tx)) };
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    requireUser: (options?: {
      role?: Role;
    }) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
