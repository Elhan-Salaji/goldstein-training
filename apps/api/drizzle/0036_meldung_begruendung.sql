-- Freiwillige Begründung zu einer Meldung (#283, Art. 16 DSA). Rechte und
-- Policies der Tabelle gelten auch für die neue Spalte. Das alte Image läuft mit
-- ihr weiter, weil sie einen Standardwert hat. Gelöscht wird mit der Meldung.
ALTER TABLE "report" ADD COLUMN "details" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "meldung_text_laenge" CHECK (char_length(details) <= 1000);
