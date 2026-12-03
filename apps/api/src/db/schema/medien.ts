/**
 * Medien (ADR 0013). Die Dateien liegen außerhalb der Datenbank, Name ist die
 * Medien-ID (src/media/storage.ts). Gespeichert wird nur, was die Pipeline neu
 * kodiert hat: WebP ohne EXIF, XMP und GPS.
 *
 * public: Bilder gemeinsamer Übungen, Blog. Abrufbar ohne Anmeldung.
 * private: Profilbilder, Bilder eigener Übungen. Nur Eigentümer und Admins.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgEnum,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { currentUserId } from '../rls.ts';
import { user } from './auth.ts';

export const mediaVisibility = pgEnum('media_visibility', ['public', 'private']);

export const media = pgTable(
  'media',
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    ownerId: uuid().references(() => user.id, { onDelete: 'cascade' }),
    mime: text().notNull(),
    bytes: integer().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    sha256: text().notNull(),
    visibility: mediaVisibility().notNull().default('private'),
    source: text().notNull(),
    // Kennung in der Quelle, bei wger die UUID des Bildes.
    sourceRef: text(),
    license: text(),
    licenseAuthor: text(),
    licenseUrl: text(),
    // wger kennzeichnet KI-generierte Bilder. Wir zeigen das an.
    aiGenerated: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique().on(table.source, table.sourceRef),
    check('media_typ', sql`mime = 'image/webp'`),
    check('media_quelle', sql`source in ('wger', 'admin', 'user')`),
    pgPolicy('medien_lesen', {
      for: 'select',
      to: 'api',
      using: sql`visibility = 'public' or owner_id = ${currentUserId}
        or app.has_role('admin')`,
    }),
    pgPolicy('medien_admin', {
      for: 'all',
      to: 'api',
      using: sql`app.has_role('admin')`,
      withCheck: sql`app.has_role('admin')`,
    }),
  ],
).enableRLS();
