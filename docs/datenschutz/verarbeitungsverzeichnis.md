# Verzeichnis der Verarbeitungstätigkeiten

Nach Art. 30 Abs. 1 DSGVO. Internes Dokument, nicht zur Veröffentlichung. Stand 31.12.2026, Entwurf zur Freigabe durch Furkan.

**Verantwortlicher:** M. Furkan Altuntas, Goldstein Personal Training, Balthasar-Neumann-Str. 67, 70437 Stuttgart, info@goldsteinpt.de, +49 176 7466069.

**Datenschutzbeauftragter:** keiner benannt. Grund: weniger als 20 Personen verarbeiten ständig personenbezogene Daten (§ 38 BDSG), und die Kerntätigkeit ist keine umfangreiche Verarbeitung von Gesundheitsdaten (Art. 37 Abs. 1 lit. c DSGVO). Bei Wachstum neu prüfen.

**Auftragsverarbeiter:**

| Dienstleister                                 | Leistung                                               | Ort                            | Vertrag (Art. 28)      |
| --------------------------------------------- | ------------------------------------------------------ | ------------------------------ | ---------------------- |
| netcup GmbH, Karlsruhe                        | Server der Website, der Web-App und der API            | Deutschland (Nürnberg)         | liegt vor (laut Kunde) |
| Hostinger International Ltd., Larnaka, Zypern | Postfächer und Mailversand (Anfragen, E-Mails der App) | Sitz Zypern, Speicherort offen | liegt vor (laut Kunde) |

Die Listen der Unterauftragnehmer von netcup und Hostinger liegen nicht vor (offen). Eine Sicherung bei Hetzner ist nicht eingerichtet, Hetzner kommt erst mit ihr in diese Liste.

Die Verträge liegen laut Kunde vor (Stand 24.12.2026), die Belege hat der Kunde.

## Tätigkeiten

### 1. Website bereitstellen

- **Zweck:** Website ausliefern, Betrieb und Sicherheit
- **Betroffene:** Besucherinnen und Besucher, Personen, die sich per SSH anmelden oder den Server auf gesperrten Ports ansprechen
- **Daten:** IP-Adresse, aufgerufene Adresse, Browser und Betriebssystem zur Auslieferung, ohne Zugriffsprotokoll. Protokolliert werden beim Webserver Fehler ab Status 500 und abgebrochene Antworten (Zeitpunkt, Methode, Host, Adresse ohne Query und ohne Reset-Code, Fehlertext), bei der API Methode und Pfad jeder Anfrage. In diesen Protokollen keine IP-Adressen und keine Kopfzeilen. Protokoll des Betriebssystems (Journal): SSH-Anmeldungen und Anmeldeversuche sowie von der Firewall abgewiesene Verbindungen, mit Zeitpunkt und IP-Adresse, sowie `sudo`-Aufrufe mit Zeitpunkt, Benutzer und Befehl; Aufrufe der Website stehen dort nicht. Journal lesbar für `elhan` (`sudo`) und `deploy`. Erfolgreiche Anmeldungen und `sudo`-Aufrufe zusätzlich getrennt (Dateirechte nur root), um Schlüsseldiebstahl aufzuklären. `apt`/`dpkg`-Protokolle, ggf. mit Benutzername des Administrators
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. f, Sicherheit des Servers auch Art. 32
- **Empfänger:** netcup
- **Speicher im Browser:** keiner, die Website setzt keine Cookies und hat keinen Cookie-Banner
- **Löschung:** Protokolle je Container höchstens 5 Dateien zu 10 MB, ältere Einträge werden überschrieben. Journal und Fehlversuche (`btmp`) nach 7, spätestens 8 Tagen; Auszug, `sudo`-Protokoll, `wtmp` und letzte Anmeldung spätestens nach 31 Tagen; `apt`/`dpkg` 12 monatliche Stände, rund 12 Monate, ohne neue Einträge länger. Fristen gelten bei laufendem Server, Versäumtes wird nachgeholt. Einträge zu einem Sicherheitsvorfall: Export von Hand, verschlüsselt, bis zur Klärung

### 2. Anfragen

- **Zweck:** Anfragen über Formulare, E-Mail, Telefon und WhatsApp beantworten, Angebote machen
- **Betroffene:** Interessentinnen und Interessenten
- **Daten:** Name, Telefon, E-Mail (freiwillig), Trainingsziel, Nachricht. Formulare ohne Einwilligung, mit Hinweis auf die Datenschutzerklärung; zusätzlich: IP-Adresse im Arbeitsspeicher der API für das Rate-Limit
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, für den Spamschutz lit. f
- **Empfänger:** netcup (die API nimmt die Anfrage an und speichert sie nicht), Hostinger (Mailversand und Postfach), bei WhatsApp die WhatsApp Ireland Ltd.
- **Drittland:** USA bei WhatsApp (Data Privacy Framework). Ob Unterauftragnehmer von netcup oder Hostinger außerhalb der EU sitzen, ist offen
- **Löschung:** nach Erledigung (beantwortet, Absage oder keine Rückmeldung), von Hand im Postfach, mit Vertrag nach den gesetzlichen Fristen. Offen: schriftliche Löschzusage des Verantwortlichen. Rate-Limit: IP-Adresse höchstens eine Stunde im Arbeitsspeicher

### 3. Konto und Anmeldung in der App

- **Zweck:** Konto führen, Anmeldung, Schutz vor Missbrauch
- **Betroffene:** Nutzerinnen und Nutzer der App, Personen, deren E-Mail-Adresse jemand anderes bei der Registrierung angegeben hat, Personen, die für den Betreiber eine Zwei-Faktor-Rücksetzung prüfen oder ausführen
- **Daten:** Name, E-Mail, Passwort-Hash, 2FA-Geheimnis (verschlüsselt), Ersatzcodes (verschlüsselt), Zähler falscher Codes, Sperrzeitpunkt, Sitzungen mit IP-Adresse und User-Agent, Rate-Limit-Zähler mit IP-Adresse, Zähler je Zieladresse gegen Mailflut (HMAC der E-Mail-Adresse, Art der Mail, Anzahl, Ende des Zeitfensters), Protokoll mit pseudonymisierter IP (HMAC), bei Rücksetzung der Zwei-Faktor-Anmeldung stattdessen Zeitpunkt, Konto-ID, Prüfweg (Rückruf oder persönlich), Namen der Beteiligten und entzogene Rollen, ohne Ausweiskopie und Telefonnummer. Programm-Protokoll der API: Zeitpunkt, Methode, Pfad, Status und bereinigte Fehler, ohne IP-Adresse; Pfade können interne Kennungen von Konten und Inhalten enthalten (pseudonym). Datenbankprotokoll: Zeitpunkt, Fehlercode und Meldung, keine Detailzeilen, Abfragen oder Parameter; einzelne Meldungen können einen ungültigen Eingabewert nennen
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b, Sicherheit lit. f und Art. 32
- **Empfänger:** netcup (Server), Hostinger (Mailversand), Pwned Passwords von Have I Been Pwned (nur die ersten fünf Zeichen des SHA-1-Hashes, kein Personenbezug)
- **Löschung:** Konto bei Kontolöschung sofort, nie bestätigte Konten nach 7 Tagen. Sitzungen einen Tag nach Ablauf, Rate-Limit nach einem Tag, Zähler je Zieladresse spätestens rund einen Tag nach Ablauf seines Zeitfensters von einer Stunde, auch nach Löschung des Kontos, Protokoll nach einem Jahr, auch nach Löschung des Kontos (mit interner Konto-ID) (`app.aufraeumen`, stündlich). Anfragen zur Rücksetzung im Postfach nach Erledigung, von Hand. Programm- und Datenbankprotokoll je Container höchstens 5 Dateien zu 10 MB, ältere Einträge werden überschrieben

### 4. Trainingsdaten

- **Zweck:** Training planen und auswerten (Kernfunktion)
- **Betroffene:** Nutzerinnen und Nutzer
- **Daten:** Workouts, Sätze, Notizen (können Gesundheitsangaben enthalten), Routinen, eigene Übungen, Favoriten, Rekorde, Meilensteine
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b; für Reste nach der Kontolöschung lit. f (Trainingsverlauf anderer Nutzer). Offen: Grundlage nach Art. 9 Abs. 2 für das Speichern von Gesundheitsangaben in Notizen
- **Empfänger:** netcup. Trainer nur nach Freigabe, dann auch Notizen (Tätigkeit 6). Community nur nach Einstellung und nie Notizen (Tätigkeit 7)
- **Löschung:** bei Kontolöschung sofort. Ausnahme: Name, Typ und Zuordnung (Kategorie, Muskeln, Geräte) eigener Übungen, die in Routinen, Workouts oder Rekorden anderer stecken, bleiben ohne Bezug zum Konto, solange diese darauf verweisen (ADR 0019). Personenbezug im Namen entfernt der Betreiber auf Anfrage
- **Speicher im Browser (Web-App):** nicht übertragener Entwurf eines laufenden Workouts samt Notizen im lokalen Speicher, an das Konto gebunden (§ 25 Abs. 2 Nr. 2 TDDDG). Löschung nach Übertragung, beim Abmelden, bei Kontolöschung und Kontowechsel, sonst beim nächsten Öffnen nach 7 Tagen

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
- **Daten:** Verknüpfung mit Status, Einwilligung mit Version, Feedback, zugewiesene Routinen. Kontoname und E-Mail-Adresse sehen Trainer und Kunde gegenseitig ab der Anfrage bis zu Ablehnung, Rückzug oder Ende. Nach der Zusage sieht der Trainer Workouts samt Notizen (können Gesundheitsangaben enthalten), Routinen, Rekorde, Statistiken und Körpermaße (falls vorhanden)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. a, für Körpermaße und Gesundheitsangaben in Notizen Art. 9 Abs. 2 lit. a, für Kontoname und E-Mail-Adresse Art. 6 Abs. 1 lit. b, für verbleibende Routinen nach Löschung des Trainerkontos lit. f
- **Empfänger:** netcup (Server), der gewählte Trainer, für dessen Kontaktdaten der Kunde
- **Löschung:** Einblick endet sofort mit der Freigabe, Daten bei Kontolöschung. Zugewiesene Routinen samt Notizen bleiben beim Kunden, auch wenn der Trainer sein Konto löscht; sein Feedback wird dann gelöscht

### 7. Community

- **Zweck:** Workouts teilen, folgen, liken, kommentieren
- **Betroffene:** Nutzerinnen und Nutzer mit Community-Profil
- **Daten:** Nutzername, Anzeigename, Profiltext, Sichtbarkeit, Follows, Likes, Kommentare, Blockierungen, geteilte Workouts (ohne Notizen)
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. b
- **Empfänger:** netcup (Server), andere Nutzer nach der gewählten Sichtbarkeit
- **Löschung:** bei Löschung des Inhalts oder Kontos

### 8. Moderation

- **Zweck:** Meldungen bearbeiten, Pflichten nach dem Digital Services Act
- **Betroffene:** meldende und gemeldete Personen
- **Daten:** Meldung mit Grund, freiwilliger Begründung (Freitext bis 1000 Zeichen, nur für die meldende Person und Admins sichtbar) und Zeitpunkt, gemeldeter Inhalt, Entscheidung, Sperren mit Begründung, Protokoll der Admin-Aktionen, Name und E-Mail der Beteiligten für die Benachrichtigung (Art. 16 Abs. 5 und Art. 17 DSA). Die Mail an den Betreiber zu neuen Meldungen nennt nur Art, Grund aus der Auswahlliste und Zeitpunkt. Ein Wortfilter prüft Profil, Kommentare, Titel und Übungsnamen; abgelehnte Texte werden nicht gespeichert, Titel und Übungsnamen erscheinen in der Community als ***, der Autor bekommt einen Hinweis. Nach Löschung eines gesperrten Kontos: HMAC der E-Mail-Adresse und Ablaufdatum, nur zum Abgleich bei Registrierungen (Rechtsgrundlage lit. f). Meldungen und Beschwerden per E-Mail: Name, E-Mail-Adresse, Inhalt der Nachricht
- **Rechtsgrundlage:** Art. 6 Abs. 1 lit. c (DSA) und lit. f
- **Empfänger:** Admins (Personen mit Admin-Konto; ob Beschäftigte oder Auftragsverarbeiter, ist offen), Strafverfolgungsbehörden bei Verdacht auf eine Straftat (Art. 18 DSA), netcup (Server), Hostinger (Mailversand der Benachrichtigungen und Postfach des Betreibers)
- **Löschung:** Meldungen mit dem Konto der meldenden oder gemeldeten Person, Sperren mit dem gesperrten Konto oder bei Aufhebung, Protokoll nach einem Jahr. Hinweis-Mails nach Bearbeitung, spätestens nach 30 Tagen löschen. HMAC bei Aufhebung der Sperre sofort, sonst ein Jahr nach der Kontolöschung. Meldungen und Beschwerden per E-Mail nach Erledigung, von Hand

### 9. Sicherungen

- **Stand:** nicht eingerichtet, es findet keine Verarbeitung statt. Vor dem Einschalten Empfänger, Vertrag nach Art. 28 und Löschfristen hier und in der Datenschutzerklärung ergänzen

## Technische und organisatorische Maßnahmen (Art. 32)

- **Verschlüsselung:** TLS für Website, Web-App und API. 2FA-Geheimnisse verschlüsselt, Passwörter als Hash (Better Auth).
- **Zugriffskontrolle:** Row Level Security in PostgreSQL und Prüfung in der API (ADR 0007). Admins und Trainer nur mit Zwei-Faktor-Anmeldung. Datenbank ohne Zugang aus dem Internet.
- **Server:** SSH nur mit Schlüssel für zwei Benutzer, Firewall, automatische Sicherheitsupdates, Container ohne root und mit schreibgeschütztem Dateisystem (ADR 0016).
- **Datensparsamkeit:** keine IP-Adressen in Programm-Logs, Deploy-Protokolle (Server und GitHub) bei Datenbankfehlern nur mit Migration, Fehlercode, Constraint und Tabelle, keine Zugriffsprotokolle in Caddy, automatische Löschfristen (`app.aufraeumen`), keine Analyse- und Werbedienste.
- **Verfügbarkeit:** Keine Sicherung. Bei Ausfall können Konten und Trainingsdaten endgültig verloren gehen (Art. 32 Abs. 1 lit. b und c). Offen: Die Risikoannahme durch den Verantwortlichen steht noch aus. Die Sicherung wird vor Öffnung der Web-App eingerichtet.
- **Entwicklung:** Code-Review per Pull Request, automatische Prüfungen (Tests, SAST, Abhängigkeiten, Secrets), keine echten Daten in Tests.
- **Vorfälle:** Meldung an den LfDI Baden-Württemberg innerhalb von 72 Stunden (Art. 33), Ablauf in `SECURITY.md`.

## Datenschutz-Folgenabschätzung (Art. 35)

Geprüft am 05.12.2026, ergänzt am 31.12.2026, Freigabe durch den Verantwortlichen steht aus. Einschätzung: nicht erforderlich. Körpermaße verarbeiten wir nur mit Einwilligung. Notizen können freiwillige Gesundheitsangaben enthalten; wir fragen sie nicht ab, werten sie nicht aus und zeigen sie nur einem freigegebenen Trainer. Der Nutzerkreis ist klein, Profilbildung, Bewertung oder systematische Überwachung finden nicht statt. Nach unserer Einschätzung trifft kein Punkt der Muss-Liste der Datenschutzkonferenz zu; vor dem Start mit der aktuellen Fassung der Liste abgleichen. Neu prüfen, wenn Körpermaße in großem Umfang genutzt werden, Trainer Gesundheitsdaten vieler Kunden auswerten oder neue Funktionen wie Standort oder Wearables dazukommen.
