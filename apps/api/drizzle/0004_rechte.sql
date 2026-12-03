-- Tabellenrechte nach Rolle. Standardmäßig bekommt api auf neue Tabellen
-- SELECT, INSERT, UPDATE, DELETE (setupRoles), hier wird das eingeschränkt.

-- Anmeldedaten: nur die Rolle auth.
REVOKE ALL ON "session", "account", "verification", "two_factor", "rate_limit" FROM api;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE
  ON "user", "session", "account", "verification", "two_factor", "rate_limit" TO auth;
--> statement-breakpoint

-- Nutzer: api liest nur unkritische Spalten, die Policy begrenzt auf die eigene Zeile.
REVOKE ALL ON "user" FROM api;
--> statement-breakpoint
GRANT SELECT (id, name, email, email_verified, image, two_factor_enabled, created_at) ON "user" TO api;
--> statement-breakpoint

-- Rollen werden vergeben oder entzogen, nie geändert.
REVOKE UPDATE ON "user_role" FROM api;
--> statement-breakpoint

-- Audit-Log: nur anhängen. Lesen begrenzt die Policy auf Admins.
REVOKE ALL ON "audit_log" FROM api;
--> statement-breakpoint
GRANT INSERT, SELECT ON "audit_log" TO api;
--> statement-breakpoint
GRANT INSERT ON "audit_log" TO auth;
