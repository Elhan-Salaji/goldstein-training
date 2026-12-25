/**
 * Kontaktformulare der Website (ADR 0014): Erstgespräch und Paket.
 *
 * - GET  /kontakt/challenge  ALTCHA-Rätsel (Proof of Work, ohne Drittanbieter)
 * - POST /kontakt            Anfrage prüfen und per Mail zustellen
 *
 * Gespeichert wird nichts, auch nicht bei einem Versandfehler (503). Schutz
 * gegen Spam: Honeypot-Feld, ALTCHA mit Ablaufzeit und Schutz gegen Wiederverwendung, Rate Limit pro IP.
 */
import { CONTACT_MESSAGES, contactRequestSchema, type ContactRequest } from '@gt/contracts';
import { CappedMap, createChallenge, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/sha';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import * as z from 'zod';
import { smtpErrorFields } from '../log.ts';
import type { Mailer } from '../mail.ts';

/** Name des unsichtbaren Feldes. Menschen lassen es leer, Bots füllen es. */
export const HONEYPOT_FIELD = 'website';

const CHALLENGE_TTL_SECONDS = 10 * 60;
// Etwa 0,2 s am Desktop, auf älteren Handys bis 2 s.
const CHALLENGE_COST = 300;
// Wie MAX_ANFRAGE im PHP-Skript. Das Formular braucht rund 1 KB.
const MAX_BODY_BYTES = 8 * 1024;

const solutionSchema = z.object({
  challenge: z.object({
    parameters: z.object({
      algorithm: z.literal('SHA-256'),
      nonce: z.string().max(128),
      salt: z.string().max(128),
      cost: z.number().int().positive(),
      keyLength: z.number().int().positive(),
      keyPrefix: z.string().max(128),
      // Pflicht: Unsere Rätsel laufen immer ab.
      expiresAt: z.number().int(),
    }),
    signature: z.string().max(256),
  }),
  solution: z.object({
    counter: z.number().int().nonnegative(),
    derivedKey: z.string().max(256),
  }),
});

const submissionSchema = z.object({
  altcha: solutionSchema,
  [HONEYPOT_FIELD]: z.string().max(200).optional(),
});

export interface ContactRouteOptions {
  mailer: Mailer;
  /** Empfänger der Anfragen, z. B. info@goldsteinpt.de */
  to: string;
  /** Geheimnis für die Signatur der Rätsel (mindestens 32 Zeichen). */
  secret: string;
}

const FORM_TITLES: Record<ContactRequest['form'], string> = {
  erstgespraech: 'Erstgespräch',
  paket: 'Paket',
};

/**
 * Zeilenumbrüche und Steuerzeichen würden in der Mail eigene Zeilen vortäuschen
 * („Telefon: …“ im Namen). Ersetzt statt abgelehnt, damit eine eingefügte Eingabe
 * nicht an einem unsichtbaren Zeichen scheitert.
 */
function oneLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ');
}

function mailText(request: ContactRequest): string {
  return [
    `Neue Anfrage über das Formular „${FORM_TITLES[request.form]}“ auf goldsteinpt.de`,
    '',
    `Name: ${oneLine(request.name)}`,
    `Telefon: ${oneLine(request.telefon)}`,
    `E-Mail: ${request.email === undefined || request.email === '' ? '(keine)' : oneLine(request.email)}`,
    ...(request.trainingsziel === undefined
      ? []
      : [`Trainingsziel: ${oneLine(request.trainingsziel)}`]),
    '',
    'Diese Mail ist die einzige Kopie, gespeichert wird nichts.',
  ].join('\n');
}

export function contactRoutes(
  app: FastifyInstance,
  { mailer, to, secret }: ContactRouteOptions,
): void {
  // Gelöste Rätsel merken, damit eine Lösung nur einmal gilt (bis zum Ablauf).
  const used = new CappedMap<string, number>({ maxSize: 10_000 });

  // Rätsel gelten nur einmal, Antworten gehören in keinen Zwischenspeicher.
  // Als onRequest, damit der Header auch bei 413 und 429 steht.
  const noStore = async (_request: FastifyRequest, reply: FastifyReply) => {
    void reply.header('cache-control', 'no-store');
  };

  app.get(
    '/kontakt/challenge',
    { onRequest: noStore, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    () =>
      createChallenge({
        algorithm: 'SHA-256',
        cost: CHALLENGE_COST,
        deriveKey,
        hmacSignatureSecret: secret,
        expiresAt: Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SECONDS,
      }),
  );

  app.post(
    '/kontakt',
    {
      onRequest: noStore,
      bodyLimit: MAX_BODY_BYTES,
      config: { rateLimit: { max: 5, timeWindow: '1 hour' } },
    },
    async (request, reply) => {
      const submission = submissionSchema.safeParse(request.body);
      if (!submission.success) {
        return reply.code(400).send({ error: 'Ungültige Anfrage' });
      }

      // Honeypot gefüllt: so tun, als hätte es geklappt, aber nichts senden.
      const honeypot = submission.data[HONEYPOT_FIELD];
      if (honeypot !== undefined && honeypot.trim() !== '') {
        request.log.info('Kontaktformular: Honeypot gefüllt, verworfen');
        return { ok: true };
      }

      const { challenge, solution } = submission.data.altcha;
      const check = await verifySolution({
        challenge,
        solution,
        deriveKey,
        hmacSignatureSecret: secret,
      });
      if (!check.verified || used.has(challenge.signature)) {
        return reply
          .code(400)
          .send({ error: 'Spamschutz nicht bestanden. Bitte lade die Seite neu.' });
      }
      used.set(challenge.signature, Date.now());

      const parsed = contactRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: CONTACT_MESSAGES.error,
          fields: parsed.error.issues.map((issue) => ({
            field: issue.path.join('.'),
            message: issue.message,
          })),
        });
      }

      const data = parsed.data;
      try {
        await mailer.send({
          to,
          subject: `Anfrage ${FORM_TITLES[data.form]}: ${oneLine(data.name)}`,
          text: mailText(data),
          ...(data.email === undefined || data.email === '' ? {} : { replyTo: data.email }),
        });
      } catch (error) {
        // Nie den Fehler selbst loggen: Antworten des Mailservers können Angaben
        // aus der Anfrage wiederholen.
        request.log.error(
          { form: data.form, ...smtpErrorFields(error) },
          'Kontaktanfrage nicht zugestellt',
        );
        // 503: Das Formular der Website zeigt dann die Telefonnummer.
        return reply.code(503).send({ error: CONTACT_MESSAGES.error });
      }
      request.log.info({ form: data.form }, 'Kontaktanfrage zugestellt');
      return { ok: true };
    },
  );
}
