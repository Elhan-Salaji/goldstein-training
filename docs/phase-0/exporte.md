# Benötigte Exporte und Zugänge

Bitte keine Passwörter, Schlüssel oder Tokens in den Chat oder ins Repository. Exporte kommen in einen Ordner außerhalb des Repos, zum Beispiel `~/Documents/Furkan-Exporte/`.

## Für Phase 1 (Website-Neubau)

- [ ] **WordPress-Inhalte:** WP-Admin → Werkzeuge → Daten exportieren → „Alle Inhalte“ → XML-Datei. Enthält Seiten, den Beitrag, Kategorien, Tags, Avada-Layouts (Header, Footer) und die Yoast-Metadaten.
- [ ] **Avada Global Options:** WP-Admin → Avada → Options → Import/Export → „Export Avada Options“ → JSON-Datei. Daraus kommen die exakten Theme-Werte, auch solche, die nicht im kompilierten CSS stehen.
- [ ] **Medien im Original:** hPanel → Dateimanager → `public_html/wp-content/uploads/` als ZIP herunterladen. Wichtig sind auch die Unterordner `fusion-gfonts` (Schriften) und `fusion-icons` (Gym-Icon-Set).
- [ ] **Bildrechte:** kurze Liste, welche Bilder von Pexels oder Pixabay stammen und welche Furkan selbst gemacht hat. Die Zertifikat-Scans gehören Furkan.
- [ ] **Texte von Furkan:** Meta-Beschreibung für Startseite und Blog, Entscheidung zu den offenen Punkten der Abweichungsliste.
- [ ] **Hostinger SSH:** hPanel → Erweitert → SSH-Zugang aktivieren. Ich erzeuge ein Schlüsselpaar nur für den Deploy, du hinterlegst den öffentlichen Schlüssel. Kein Passwort-Login.
- [ ] **Freigabe Subdomain:** `staging.goldsteinpt.de` mit Passwortschutz und `noindex`. Ich frage vor dem Anlegen noch einmal.
- [ ] **Google Search Console:** Lesezugriff für Elhans Google-Konto, damit wir vor dem Livegang sehen, welche URLs Google kennt und welche 404 liefern.

## Vor dem Livegang der Website

- [ ] **Vollständiges Backup:** hPanel → Websites → Backups → Dateien und Datenbank herunterladen. Das Backup machst du selbst und legst es verschlüsselt ab. Ich prüfe danach mit dir, ob es sich lokal wiederherstellen lässt.
- [ ] **Postfach für Systemmails:** `noreply@goldsteinpt.de` in hPanel anlegen. Das Passwort trägst du selbst in die Server-Umgebungsvariablen ein.

## Nicht schicken

- Formulareinträge aus Avada Forms
- Datenbank-Dumps mit Personendaten (außer als Backup bei dir)
- Zugangsdaten jeder Art
