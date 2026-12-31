/**
 * Community (#96): Profil, Folgen, Blockieren, Feed, Likes, Kommentare und
 * Meldungen. Wer was sieht, entscheidet die Datenbank (RLS). In der
 * Community stehen nie Notizen und nie Körperdaten.
 */
import * as z from 'zod';
import { userNameSchema } from './names.ts';
import { RECORD_TYPES, workoutDetailSchema, workoutSummarySchema } from './workouts.ts';

const id = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const count = z.number().int().min(0);

/** Wer ein Workout sieht: alle Angemeldeten, angenommene Follower oder niemand. */
export const VISIBILITIES = ['public', 'followers', 'private'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Wie in der Datenbank (Check profil_name_format). */
export const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,30}$/;

// --- Eingaben -----------------------------------------------------------------

// Steuerzeichen außer Tab und Zeilenumbruch. Postgres lehnt NUL mit einem Fehler ab.
const CONTROL = /[^\P{Cc}\t\n\r]/u;
// Kehren die Leserichtung um und verstellen so, was Admins lesen. ZWJ (Emojis) bleibt.
const BIDI = /[\u202a-\u202e\u2066-\u2069]/u;
const freeText = () =>
  z
    .string()
    .trim()
    .refine((text) => !CONTROL.test(text) && !BIDI.test(text), 'Bitte ohne Steuerzeichen.');

export const profileInputSchema = z.strictObject({
  username: z
    .string()
    .trim()
    .regex(USERNAME_PATTERN, '3 bis 30 Zeichen: Buchstaben, Ziffern, Punkt und Unterstrich.'),
  displayName: userNameSchema,
  bio: freeText().pipe(z.string().max(500)).default(''),
  /**
   * Öffentlich: Folgen ohne Bestätigung. Neue Workouts übernehmen diese
   * Sichtbarkeit, einzelne lassen sich danach ändern.
   */
  privacy: z.enum(VISIBILITIES),
});
export type ProfileInput = z.infer<typeof profileInputSchema>;

export const userIdParamsSchema = z.strictObject({ userId: id });
export const commentIdParamsSchema = z.strictObject({ id });
export const reportIdParamsSchema = z.strictObject({ id });

export const profileSearchQuerySchema = z.strictObject({
  q: freeText().pipe(z.string().min(2, 'Mindestens 2 Zeichen.').max(30)),
});

export const visibilityInputSchema = z.strictObject({ visibility: z.enum(VISIBILITIES) });

export const feedQuerySchema = z.strictObject({
  /** Nur Workouts, die vor diesem Zeitpunkt begonnen haben (Blättern). */
  before: timestamp.optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const commentInputSchema = z.strictObject({
  body: freeText().pipe(z.string().min(1, 'Bitte schreib etwas.').max(2000)),
});

export const REPORT_TARGETS = ['workout', 'comment', 'user'] as const;

/**
 * Die Gründe zur Auswahl (Art. 16 DSA). reason bleibt ein freier String, damit
 * ältere Apps weiter melden können.
 */
export const REPORT_REASONS = [
  'Spam oder Werbung',
  'Beleidigend',
  'Unangemessen',
  'Rechtswidriger Inhalt',
  'Sonstiges',
] as const;

export const MAX_REPORT_DETAILS = 1000;

export const reportInputSchema = z.strictObject({
  targetType: z.enum(REPORT_TARGETS),
  targetId: id,
  reason: freeText().pipe(z.string().min(1, 'Bitte beschreib kurz, was nicht stimmt.').max(1000)),
  /** Freiwillige Begründung, reiner Text. Der Wortfilter prüft sie bewusst nicht. */
  details: freeText()
    .pipe(z.string().max(MAX_REPORT_DETAILS, `Höchstens ${String(MAX_REPORT_DETAILS)} Zeichen.`))
    .default(''),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

export const REPORT_STATUS = ['open', 'resolved', 'dismissed'] as const;

export const reportListQuerySchema = z.strictObject({
  status: z.enum(REPORT_STATUS).default('open'),
});

/**
 * dismiss: nichts zu tun. hide: Kommentar ausblenden (nur bei Kommentaren).
 * ban: Konto der gemeldeten Person sperren.
 */
export const reportDecisionSchema = z
  .strictObject({
    decision: z.enum(['dismiss', 'hide', 'ban']),
    /**
     * Begründung für die betroffene Person, geht per Mail an sie (Art. 17 DSA, #115).
     * Pflicht beim Ausblenden und Sperren.
     */
    reason: freeText().pipe(z.string().max(1000)).optional(),
  })
  .refine((input) => input.decision === 'dismiss' || (input.reason ?? '') !== '', {
    message: 'Bitte begründe die Entscheidung. Die betroffene Person bekommt den Text per E-Mail.',
    path: ['reason'],
  });

// --- Antworten ----------------------------------------------------------------

/**
 * Eingangsbestätigung einer Meldung. Bei einer schon offenen Meldung deren
 * Eingang, supplemented nur, wenn dabei etwas ergänzt wurde.
 */
export const reportReceiptSchema = z.object({
  id,
  receivedAt: timestamp,
  supplemented: z.literal(true).optional(),
});
export type ReportReceipt = z.infer<typeof reportReceiptSchema>;

/**
 * Was der Wortfilter in der Community durch *** ersetzt. Nur an den Autor und
 * nur, wenn etwas betroffen ist.
 */
export const filteredSchema = z.object({
  title: z.boolean(),
  /** Übungen des Workouts, deren Name ersetzt wird. */
  exerciseIds: z.array(z.uuid()),
});
export type Filtered = z.infer<typeof filteredSchema>;

export const visibilityResultSchema = z.object({
  visibility: z.enum(VISIBILITIES),
  filtered: filteredSchema.optional(),
});
export type VisibilityResult = z.infer<typeof visibilityResultSchema>;

export const personSchema = z.object({
  userId: id,
  username: z.string(),
  displayName: z.string(),
});
export type Person = z.infer<typeof personSchema>;

const followState = z.enum(['none', 'pending', 'accepted']);

export const profileSchema = personSchema.extend({
  bio: z.string(),
  privacy: z.enum(VISIBILITIES),
  /** Abgeschlossene Workouts, die der Betrachter sehen darf. */
  workouts: count,
  followers: count,
  following: count,
  /** Aus Sicht des Betrachters. */
  relation: z.object({
    self: z.boolean(),
    /** Folge ich dieser Person? */
    following: followState,
    /** Folgt sie mir? */
    followsMe: followState,
    /** Habe ich sie blockiert? */
    blocked: z.boolean(),
  }),
});
export type Profile = z.infer<typeof profileSchema>;

export const followRequestSchema = personSchema.extend({ requestedAt: timestamp });
export type FollowRequest = z.infer<typeof followRequestSchema>;

/** Der wichtigste Rekord eines Workouts für die Karte im Feed. */
export const topRecordSchema = z.object({
  exerciseId: z.uuid(),
  exerciseName: z.string(),
  type: z.enum(RECORD_TYPES),
  value: z.number(),
  /** Gewicht und Wiederholungen des Satzes, falls der Rekord an einem Satz hängt. */
  weightKg: z.number().nullable(),
  reps: z.number().nullable(),
});

export const feedItemSchema = workoutSummarySchema.omit({ routineId: true }).extend({
  author: personSchema,
  visibility: z.enum(VISIBILITIES),
  topRecord: topRecordSchema.nullable(),
  likes: count,
  likedByMe: z.boolean(),
  comments: count,
  filtered: filteredSchema.optional(),
});
export type FeedItem = z.infer<typeof feedItemSchema>;

const detailExercise = workoutDetailSchema.shape.exercises.element.omit({
  notes: true,
  previousSets: true,
  restSeconds: true,
});

/** Ein Workout in der Community: ohne Notizen, ohne Werte vom letzten Mal. */
export const communityWorkoutSchema = feedItemSchema.extend({
  exercises: z.array(detailExercise),
  records: workoutDetailSchema.shape.records,
});
export type CommunityWorkout = z.infer<typeof communityWorkoutSchema>;

export const commentSchema = z.object({
  id,
  workoutId: id,
  author: personSchema,
  body: z.string(),
  createdAt: timestamp,
  /** Darf ich löschen? (Autor oder Eigentümer des Workouts) */
  canDelete: z.boolean(),
  /** Von der Moderation ausgeblendet, sieht nur noch der Autor. */
  hidden: z.boolean(),
});
export type Comment = z.infer<typeof commentSchema>;

export const reportSchema = z.object({
  id,
  targetType: z.enum(REPORT_TARGETS),
  targetId: id,
  reason: z.string(),
  details: z.string(),
  status: z.enum(REPORT_STATUS),
  createdAt: timestamp,
  reporter: personSchema.nullable(),
  /** Gemeldete Person, falls bekannt. */
  targetUser: personSchema.nullable(),
  /** Kommentartext, Workout-Name oder Nutzername, soweit für Admins sichtbar. */
  preview: z.string(),
  /** Ist die gemeldete Person schon gesperrt? */
  targetBanned: z.boolean(),
});
export type Report = z.infer<typeof reportSchema>;

/** Wer eine Mail zur Entscheidung bekommt: die betroffene oder die meldende Person. */
export const MAIL_RECIPIENTS = ['affected', 'reporter'] as const;
export type MailRecipient = (typeof MAIL_RECIPIENTS)[number];

export const decisionMailParamsSchema = z.strictObject({
  id,
  recipient: z.enum(MAIL_RECIPIENTS),
});

/** Eine noch nicht verschickte Mail zu einer Entscheidung (nur für Admins). */
export const decisionMailSchema = z.object({
  reportId: id,
  recipient: z.enum(MAIL_RECIPIENTS),
  /** sending: ein Versuch läuft gerade. failed: erneut sendbar. */
  state: z.enum(['sending', 'failed']),
  targetType: z.enum(REPORT_TARGETS),
  decidedAt: timestamp,
});
export type DecisionMail = z.infer<typeof decisionMailSchema>;

/** Antwort auf erneutes Senden. */
export const decisionMailResultSchema = z.object({ state: z.enum(['sent', 'failed']) });
export type DecisionMailResult = z.infer<typeof decisionMailResultSchema>;

export const banSchema = z.object({
  user: personSchema,
  reason: z.string(),
  createdAt: timestamp,
});
export type Ban = z.infer<typeof banSchema>;
