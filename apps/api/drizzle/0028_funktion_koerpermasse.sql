-- Schalter für Körpermaße (#110). Zum Start aus: Gewicht und Körpermaße sind
-- Gesundheitsdaten (Art. 9 DSGVO), die Rechtstexte entstehen ohne anwaltliche
-- Prüfung. Admins schalten ihn im Admin-Bereich um (ADR 0012).
INSERT INTO feature_flag (key, enabled, description)
VALUES ('koerpermasse', false, 'Körpergewicht und Körpermaße erfassen (Gesundheitsdaten)')
ON CONFLICT (key) DO NOTHING;
