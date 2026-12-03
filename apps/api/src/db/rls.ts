/**
 * Bausteine für Row Level Security. Die API setzt pro Transaktion
 * app.user_id (siehe client.ts), die Policies lesen den Wert über
 * app.current_user_id(). Ohne gesetzten Nutzer liefert die Funktion NULL,
 * Policies mit "= app.current_user_id()" treffen dann keine Zeile.
 */
import { sql } from 'drizzle-orm';

export const currentUserId = sql`app.current_user_id()`;

export const isSignedIn = sql`app.current_user_id() is not null`;
