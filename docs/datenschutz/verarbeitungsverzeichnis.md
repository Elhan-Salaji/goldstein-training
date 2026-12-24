# Verzeichnis der Verarbeitungstätigkeiten

Nach Art. 30 Abs. 1 DSGVO. Internes Dokument, nicht zur Veröffentlichung. Stand 24.12.2026, Entwurf zur Freigabe durch Furkan.

**Verantwortlicher:** M. Furkan Altuntas, Goldstein Personal Training, Balthasar-Neumann-Str. 67, 70437 Stuttgart, info@goldsteinpt.de, +49 176 7466069.

**Datenschutzbeauftragter:** keiner benannt. Grund: weniger als 20 Personen verarbeiten ständig personenbezogene Daten (§ 38 BDSG), und die Kerntätigkeit ist keine umfangreiche Verarbeitung von Gesundheitsdaten (Art. 37 Abs. 1 lit. c DSGVO). Bei Wachstum neu prüfen.

**Auftragsverarbeiter:**

| Dienstleister                                 | Leistung                                 | Ort                                 | Vertrag (Art. 28)      |
| --------------------------------------------- | ---------------------------------------- | ----------------------------------- | ---------------------- |
| Hostinger International Ltd., Larnaka, Zypern | Website, Postfächer, Mailversand der App | EU (Rechenzentrum in hPanel prüfen) | liegt vor (laut Kunde) |
| netcup GmbH, Karlsruhe                        | Server der App                           | Deutschland (Nürnberg)              | liegt vor (laut Kunde) |
| Hetzner Online GmbH, Gunzenhausen             | Storage Box für Sicherungen              | Deutschland                         | liegt vor (laut Kunde) |

Die Verträge liegen laut Kunde vor (Stand 24.12.2026), die Belege hat der Kunde.

## Tätigkeiten

### 1. Website bereitstellen

- **Zweck:** Website ausliefern, Betrieb und Sicherheit
- **Betroffene:** Besucherinnen und Besucher
- **Daten:** IP-Adresse, Zeitpunkt, aufgerufene Adresse, Browser, Betriebssystem
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f
- **Empfänger:** Hostinger
- **Speicher im Browser:** keiner, die Website setzt keine Cookies und hat keinen Cookie-Banner
- **Löschung:** Server-Protokolle nach den Fristen von Hostinger (in hPanel prüfen)

### 2. Anfragen

- **Zweck:** Anfragen über Formulare, E-Mail, Telefon und WhatsApp beantworten, Angebote machen
- **Betroffene:** Interessentinnen und Interessenten
- **Daten:** Name, Telefon, E-Mail (freiwillig), Trainingsziel, Nachricht. Formulare ohne Einwilligung, mit Hinweis auf die Datenschutzerklärung; zusätzlich: HMAC der IP-Adresse für das Rate-Limit
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, für den Spamschutz lit. f
- **Empfänger:** Hostinger (Postfach), bei WhatsApp die WhatsApp Ireland Ltd.
- **Drittland:** USA nur bei WhatsApp (Data Privacy Framework)
- **Löschung:** nach Erledigung, höchstens sechs Monate ohne Vertrag. Rate-Limit-Zähler gelten eine Stunde und werden beim nächsten Absenden eines Formulars danach gelöscht

### 3. Konto und Anmeldung in der App

- **Zweck:** Konto führen, Anmeldung, Schutz vor Missbrauch
- **Betroffene:** Nutzerinnen und Nutzer der App
- **Daten:** Name, E-Mail, Passwort-Hash, 2FA-Geheimnis (verschlüsselt), Sitzungen mit IP-Adresse und User-Agent, Rate-Limit-Zähler mit IP-Adresse, Protokoll mit pseudonymisierter IP (HMAC)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, Sicherheit lit. f und Art. 32
- **Empfänger:** netcup (Server), Hostinger (Mailversand), Pwned Passwords von Have I Been Pwned (nur die ersten fünf Zeichen des SHA-1-Hashes, kein Personenbezug)
- **Löschung:** Konto bei Kontolöschung sofort, nie bestätigte Konten nach 7 Tagen. Sitzungen einen Tag nach Ablauf, Rate-Limit nach einem Tag, Protokoll nach einem Jahr (`app.aufraeumen`, stündlich)

### 4. Trainingsdaten

- **Zweck:** Training planen und auswerten (Kernfunktion)
- **Betroffene:** Nutzerinnen und Nutzer
- **Daten:** Workouts, Sätze, Notizen (können Gesundheitsangaben enthalten), Routinen, eigene Übungen, Favoriten, Rekorde, Meilensteine
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b
- **Empfänger:** netcup. Trainer nur nach Freigabe (Tätigkeit 6), Community nur nach Einstellung (Tätigkeit 7), Notizen nie
- **Löschung:** bei Kontolöschung sofort, in Sicherungen nach höchstens drei Monaten

### 5. Körpermaße

- **Zweck:** Verlauf von Gewicht und Körpermaßen zeigen
- **Betroffene:** Nutzerinnen und Nutzer, die einwilligen
- **Daten:** Körpergewicht, Körperfett, Umfänge (Gesundheitsdaten, Art. 9). Einwilligung mit Version und Zeitpunkt
- **Rechtsgrundlage:** Art. 9 Abs. 2 lit. a
- **Empfänger:** netcup, Trainer nur nach Freigabe
- **Löschung:** beim Widerruf sofort, bei Kontolöschung sofort
- **Stand:** zum Start abgeschaltet (Schalter `koerpermasse`, Migration 0028)

### 6. Trainer-Freigabe

- **Zweck:** Betreuung durch einen Trainer in der App
- **Betroffene:** Kundinnen und Kunden, Trainer
- **Daten:** Verknüpfung mit Status, Einwilligung mit Version, Feedback, zugewiesene Routinen. Der Trainer sieht Workouts, Routinen, Rekorde, Statistiken und Körpermaße (falls vorhanden)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a, für Körpermaße Art. 9 Abs. 2 lit. a
- **Empfänger:** der gewählte Trainer
- **Löschung:** Einblick endet sofort mit der Freigabe, Daten bei Kontolöschung

### 7. Community

- **Zweck:** Workouts teilen, folgen, liken, kommentieren
- **Betroffene:** Nutzerinnen und Nutzer mit Community-Profil
- **Daten:** Nutzername, Anzeigename, Profiltext, Sichtbarkeit, Follows, Likes, Kommentare, Blockierungen, geteilte Workouts (ohne Notizen)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b
- **Empfänger:** andere Nutzer nach der gewählten Sichtbarkeit
- **Löschung:** bei Löschung des Inhalts oder Kontos

### 8. Moderation

- **Zweck:** Meldungen bearbeiten, Pflichten nach dem Digital Services Act
- **Betroffene:** meldende und gemeldete Personen
- **Daten:** Meldung mit Grund, gemeldeter Inhalt, Entscheidung, Sperren mit Begründung, Protokoll der Admin-Aktionen, Name und E-Mail der Beteiligten für die Benachrichtigung (Art. 16 Abs. 5 und Art. 17 DSA)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. c (DSA) und lit. f
- **Empfänger:** Admins
- **Löschung:** mit dem Konto der meldenden oder gemeldeten Person, Protokoll nach einem Jahr

### 9. Sicherungen

- **Zweck:** Wiederherstellung nach Ausfall oder Fehler
- **Daten:** alle Daten der App, Konfiguration des Servers
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f, Art. 32
- **Empfänger:** Hetzner (Storage Box, verschlüsselt mit restic)
- **Löschung:** restic 7 tägliche, 4 wöchentliche, 3 monatliche Stände

## Technische und organisatorische Maßnahmen (Art. 32)

- **Verschlüsselung:** TLS für Website, Web-App und API. Sicherungen mit restic verschlüsselt, Schlüssel zusätzlich im Passwort-Manager. 2FA-Geheimnisse verschlüsselt, Passwörter als Hash (Better Auth).
- **Zugriffskontrolle:** Row Level Security in PostgreSQL und Prüfung in der API (ADR 0007). Admins und Trainer nur mit Zwei-Faktor-Anmeldung. Datenbank ohne Zugang aus dem Internet.
- **Server:** SSH nur mit Schlüssel für zwei Benutzer, Firewall, automatische Sicherheitsupdates, Container ohne root und mit schreibgeschütztem Dateisystem (ADR 0016).
- **Datensparsamkeit:** keine IP-Adressen in Programm-Logs, keine Zugriffsprotokolle in Caddy, automatische Löschfristen (`app.aufraeumen`), keine Analyse- und Werbedienste.
- **Verfügbarkeit:** nächtliche Sicherung, monatliche Probe der Wiederherstellung, Alarm per Mail.
- **Entwicklung:** Code-Review per Pull Request, automatische Prüfungen (Tests, SAST, Abhängigkeiten, Secrets), keine echten Daten in Tests.
- **Vorfälle:** Meldung an den LfDI Baden-Württemberg innerhalb von 72 Stunden (Art. 33), Ablauf in `SECURITY.md`.

## Datenschutz-Folgenabschätzung (Art. 35)

Geprüft am 05.12.2026, nicht erforderlich: Gesundheitsdaten (Körpermaße) verarbeiten wir nur mit Einwilligung, für einen kleinen Nutzerkreis und ohne Profilbildung, Bewertung oder systematische Überwachung. Nach unserer Einschätzung trifft kein Punkt der Muss-Liste der Datenschutzkonferenz zu; vor dem Start mit der aktuellen Fassung der Liste abgleichen. Neu prüfen, wenn Körpermaße in großem Umfang genutzt werden, Trainer Gesundheitsdaten vieler Kunden auswerten oder neue Funktionen wie Standort oder Wearables dazukommen.
