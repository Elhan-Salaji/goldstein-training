/**
 * Versandstand der Mails zu einer Entscheidung (#316, Art. 16 Abs. 5 und 17
 * DSA). Betreff und Text liegen bei der Meldung, damit eine gescheiterte Mail
 * ohne neue Entscheidung noch einmal rausgeht. Die Adresse steht nicht dabei,
 * sie kommt beim Senden aus dem Konto.
 */
import type { DecisionMail, MailRecipient } from '@gt/contracts';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { decisionMail, report, user } from '../db/schema/index.ts';
import type { MailMessage } from '../mail.ts';
import { audit } from './moderation.ts';
import { moderationMails, type DecisionFacts } from './notices.ts';

export interface PendingMail {
  reportId: string;
  recipient: MailRecipient;
  message: MailMessage;
}

/**
 * So lange gilt ein begonnener Versand, weit über der Frist des Mailers (45 s).
 * Danach ist er abgebrochen, etwa durch einen Neustart der API.
 */
const sending = sql<boolean>`coalesce(${decisionMail.claimedAt} > now() - interval '3 minutes', false)`;

const only = (reportId: string, recipient: MailRecipient) =>
  and(eq(decisionMail.reportId, reportId), eq(decisionMail.recipient, recipient));

/** In derselben Transaktion wie die Entscheidung. Der erste Versuch gilt als begonnen. */
export async function storeDecisionMails(
  tx: Transaction,
  reportId: string,
  facts: DecisionFacts,
  replyTo: string,
): Promise<PendingMail[]> {
  const pending = moderationMails(facts, replyTo).map((message): PendingMail => {
    // Wer meldet, ist nie die betroffene Person, die Adressen sind eindeutig.
    const affected = facts.decision !== 'dismiss' && message.to === facts.affected?.email;
    return { reportId, recipient: affected ? 'affected' : 'reporter', message };
  });
  if (pending.length > 0) {
    await tx.insert(decisionMail).values(
      pending.map(({ recipient, message }) => ({
        reportId,
        recipient,
        subject: message.subject,
        body: message.text,
        claimedAt: sql`now()`,
      })),
    );
  }
  return pending;
}

/** Ergebnis eines Versuchs festhalten. */
export async function finishDecisionMail(
  tx: Transaction,
  { reportId, recipient }: PendingMail,
  sent: boolean,
): Promise<void> {
  await tx
    .update(decisionMail)
    .set({ claimedAt: null, ...(sent ? { sentAt: sql`now()` } : {}) })
    .where(only(reportId, recipient));
}

export type ClaimResult =
  | { mail: PendingMail }
  | { missing: true }
  | { notAllowed: 'Die Mail ist schon verschickt.' | 'Die Mail wird gerade verschickt.' };

/**
 * Erneut senden vorbereiten. Das UPDATE beansprucht die Zeile, ein zweiter Klick
 * wartet darauf und findet sie dann nicht mehr frei.
 */
export async function claimDecisionMail(
  tx: Transaction,
  admin: string,
  reportId: string,
  recipient: MailRecipient,
  replyTo: string,
): Promise<ClaimResult> {
  const [claimed] = await tx
    .update(decisionMail)
    .set({ claimedAt: sql`now()` })
    .where(and(only(reportId, recipient), isNull(decisionMail.sentAt), sql`not ${sending}`))
    .returning({ subject: decisionMail.subject, body: decisionMail.body });
  if (claimed === undefined) {
    const [found] = await tx
      .select({ sentAt: decisionMail.sentAt })
      .from(decisionMail)
      .where(only(reportId, recipient));
    if (found === undefined) return { missing: true };
    return {
      notAllowed:
        found.sentAt === null
          ? 'Die Mail wird gerade verschickt.'
          : 'Die Mail ist schon verschickt.',
    };
  }
  const [contact] = await tx
    .select({ email: user.email })
    .from(report)
    .innerJoin(
      user,
      eq(user.id, recipient === 'reporter' ? report.reporterId : report.targetUserId),
    )
    .where(eq(report.id, reportId));
  if (contact === undefined) return { missing: true };
  await audit(tx, admin, 'report.mail_resend', 'report', reportId, { recipient });
  const message = { to: contact.email, subject: claimed.subject, text: claimed.body, replyTo };
  return { mail: { reportId, recipient, message } };
}

/** Alle noch nicht verschickten Mails, die neueste Entscheidung zuerst. */
export async function unsentDecisionMails(tx: Transaction): Promise<DecisionMail[]> {
  const rows = await tx
    .select({
      reportId: decisionMail.reportId,
      recipient: decisionMail.recipient,
      sending,
      targetType: report.targetType,
      decidedAt: report.handledAt,
      createdAt: report.createdAt,
    })
    .from(decisionMail)
    .innerJoin(report, eq(report.id, decisionMail.reportId))
    .where(isNull(decisionMail.sentAt))
    .orderBy(desc(report.handledAt), decisionMail.recipient)
    .limit(100);
  return rows.map((row) => ({
    reportId: row.reportId,
    recipient: row.recipient,
    state: row.sending ? 'sending' : 'failed',
    targetType: row.targetType,
    decidedAt: (row.decidedAt ?? row.createdAt).toISOString(),
  }));
}
