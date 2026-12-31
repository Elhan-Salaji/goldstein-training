# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [Unveröffentlicht]

### Entfernt

- Website und Web-App: `kontakt.php` samt Test und beide `.htaccess`; Weiterleitungen und Header stehen nur noch im Caddyfile (#232)
- Website: Cookie-Hinweis samt Speicherwert `gt-consent` und Footer-Link „Cookie-Einstellungen“, weil nichts von einer Zustimmung abhängt (ADR 0015 ersetzt, #222)
- Kontaktformulare: Einwilligungs-Checkbox entfällt in Browser, `kontakt.php` und Vertrag; Rechtsgrundlage ist die Anbahnung eines Vertrags, über dem Button steht ein Hinweis mit Link zur Datenschutzerklärung (#222)
- Kontaktformulare: Trainingsziel „Schmerzreduktion“ (#222)

### Geändert

- App: Kopfzeilen überall gleich, zurück führt ein Pfeil; der Start zeigt den zugeordneten Trainer und bei widersprüchlichen Daten eine Meldung statt leerer Blöcke (#322)
- App: Im Workout wählt ein Chip die Satzart, der Fortschritt zählt Sätze, und nach jedem Haken rückt der nächste Satz ins Bild (#322)
- App: Der Verlauf zeigt Kalender, Summen und Einheiten des gewählten Monats; den Vergleich zum Vormonat sehen nur noch Trainer bei ihren Kunden; aus einem leeren Monat führt „Zum letzten Workout“ zurück (#322)
- API: Admins bekommen bei der Anmeldung nur ihre eigenen Rollen; Übungssuche, Detail, Favorit und Statistik geben keine eigenen Übungen anderer mehr aus (#326)
- API: Konten lassen sich auch dann löschen, wenn andere eigene Übungen der Person benutzen, etwa Kunden die eines Trainers (bisher Fehler 500); Name und Typ bleiben für diese erhalten, die CSV nennt sie (#288)
- App: Vor der Anfrage an einen Trainer steht, dass Name und E-Mail-Adresse ab dann gegenseitig sichtbar sind, mit Link zur Datenschutzerklärung; der Trainer liest vor dem Annehmen, was er sieht (#311)
- App: Konten mit Zwei-Faktor-Anmeldung kommen auch auf iOS und Android hinein; ein zweiter Schritt nimmt den Code aus der Authenticator-App oder einen Ersatzcode an (#286)
- API: Ein beendetes Workout wird durch verspätetes Speichern nicht wieder geöffnet (409, im Sync `conflict`); Korrekturen mit Ende gehen weiter (#291)
- Die Freigabe für den Trainer nennt jetzt Notizen, die Einwilligung in Gesundheitsdaten und was nach dem Beenden bleibt; neue Version, Anfragen mit der alten lehnt die API ab (#302)
- App: Vom Kommentar führt ein Weg zum Profil des Autors; Fehler beim Senden stehen am Feld, Meldebestätigungen beim Gemeldeten; Annehmen, Entblocken und Entsperren senden je Anfrage nur einmal; Meldungen haben kurze Namen und aufklappbare Texte; im Konto stehen Rechtliches und Kontakt als Zeilen, der Hinweis zum Kontonamen nennt, wer Name und E-Mail-Adresse sieht (#278)
- Server: erfolgreiche Anmeldungen und `sudo`-Aufrufe bleiben höchstens 31 Tage (nur für root), Journal und fehlgeschlagene Anmeldungen höchstens 8; die Grundeinrichtung braucht dafür zusätzlich `protokolle.sh`; der Befehl zum Sichern bei einem Vorfall läuft jetzt auch in zsh (#297)
- Website: Das Logo liegt unter `/bilder/`, damit niemand die alte Fassung aus dem Browser-Cache sieht; die bisherige Adresse liefert weiter das korrigierte Bild
- App: Das App-Icon zeigt nur die Faust mit Hantel, Android hat ein eigenes Vordergrundbild (#270)
- App: Anmeldung, Registrierung und „Passwort vergessen“ mit größerem Logo und ohne leere Kopfzeile; die Anmeldung verlinkt Datenschutz und Nutzungsbedingungen (#270)
- App: Einheitlich „Hauptmuskel“, „Hilfsmuskel“ und „Gerät“; verständliche Meldung ohne Netz; „Neue Routine“ und „Neuer Ordner“ gleich hoch; mehr Kennzahlen passen zu zweit in eine Zeile (#270)
- Server: Journal höchstens rund 7 Tage; Hinweis bei halb angelegter Datenbank nach gescheitertem ersten Deploy; Abziehen und Entschlüsseln des Abzugs hinterlassen bei Fehler oder Abbruch keinen Klartext; Protokollstufe der Firewall festgelegt (#248)
- Website und App: Tippfehler in der Unterzeile des Logos korrigiert, sie lautet jetzt „personal training“
- API: Kunden können Routinen mit eigenen Übungen ihres Trainers starten, speichern und kopieren, auch nach Ende der Betreuung (bisher Fehler 500); von der Datenbank abgelehnte Zugriffe enden mit 403 statt 500, im Sync als `invalid` (#284)
- API: Community-Profil und Kommentare mit anstößigen Wörtern werden mit Meldung am Feld abgelehnt; Workout-Titel und Übungsnamen erscheinen in der Community dann als `***`. Neue Meldungen gehen per Mail an `CONTACT_TO` (höchstens eine je Stunde), Admins sehen bei Profilmeldungen Anzeigename und Profiltext, Mails zu Sperre und Ausblenden nennen Anlass und Dauer, zur Sperre auch den beanstandeten Inhalt; die Übungsstatistik zeigt fremde eigene Übungen nicht mehr (#274)
- API: Autoren erfahren, wenn ihr Workout-Titel oder ein Übungsname in der Community als `***` erscheint (Feld `filtered`); Meldungen kennen „Rechtswidriger Inhalt“ und eine freiwillige Begründung und antworten mit dem Eingangszeitpunkt, eine zweite Meldung ergänzt die offene; ein NUL-Zeichen in Workouts, Routinen und anderen Texten ergibt 400 bzw. im Sync `invalid` statt 500; die Mitteilung zur Sperre zitiert den Inhalt ungekürzt; „fick deine“ wird erkannt, „Drecksauger“ und ähnliche nicht mehr abgelehnt. Migration `0039`: Spalte `report.details` (#283)
- App: Der Kontoname lässt sich auf der Seite „Konto“ ändern; Registrierung zeigt Fehler zum Namen am Feld; nach Registrierung und „Passwort vergessen“ steht der Hinweis auf in der Regel höchstens drei Mails pro Stunde und den Spam-Ordner (#250)
- Website: Die Hauptaktion heißt „Erstgespräch anfragen“ und führt zum Formular, der Anruf ist ein eigener Knopf mit Nummer; dazu Sprachfehler korrigiert, Kopfbereiche, Karten, Urkunden und Angebotsfotos überarbeitet, Geburtsdatum in den Urkunden abgedeckt; im Kopf der Startseite liegt kein Text mehr auf dem Gesicht, Urkunden lassen sich groß ansehen (#265)
- Abhängigkeiten: ws 8.23.4 und 7.5.16 (GHSA-rx28-c24h-x234) und js-yaml 4.3.3 (GHSA-2xrw-5p2q-h55j), beide nur in Entwicklungs- und Bauwerkzeugen, nicht in der API (#305)
- Abhängigkeiten: node-forge 1.5.0 (13 hohe Advisories, nur im Expo-Werkzeug) und nodemailer 10.6.11 (#267)
- API: Reset- und Bestätigungsmails führen immer in die App; fremde Domains als Ziel werden mit 403 abgewiesen, jedes andere Ziel vom Client ersetzt; neue optionale Variable `WEB_APP_URL` (#247)
- API: Mails gehen neben der Anfrage raus, die Antwortzeit verrät weder Konten noch das Mail-Limit; sicher nicht zugestellte Mails zählen nicht, `+Zusätze` einer Adresse teilen sich einen eigenen Zähler; höchstens 4 Sendungen gleichzeitig und 200 wartende (#247)
- API: Registrierung höchstens 5-mal je Minute und IP, einstellbar mit `SIGN_UP_LIMIT_PER_MINUTE` (#247)
- API: In Produktion brauchen `WEB_ORIGINS` und `WEB_APP_URL` https ohne localhost (#247)
- API: `update-user` ändert nur noch den Namen (#247)
- API: Die Bestätigungsmail nennt Löschfrist und Datenschutzerklärung (#247)
- API: Zeitlimits für Datenbankverbindungen; `/health/bereit` prüft beide Pools und erholt sich nach verworfenen Verbindungen (#247)
- Namen ohne lesbares Zeichen werden abgelehnt (#247)
- API: Kontolöschung, Übersicht, Monatsübersicht und Meilensteine bleiben auch bei großer Datenbank schnell; die Migration legt dafür 13 Indizes an (#256)
- Datenschutzerklärung und Verarbeitungsverzeichnis beschreiben den Zähler je Zieladresse gegen Mailflut und seine Speicherdauer (#245)
- API: Mails an unbestätigte Adressen beginnen ohne Namen; je Adresse und Art gehen höchstens 3 Mails je Stunde raus, die Antwort bleibt gleich (#243)
- API: Neue Route `/health/bereit` meldet 503, wenn die Datenbank nicht antwortet (#243)
- Namen mit unsichtbaren Zeichen oder IPv4-Adressen werden abgelehnt, auch Links mit kombinierenden Zeichen oder Emoji; die Fehlermeldung zeigt, wie es geht (#243)
- API: Ohne STARTTLS sendet `smtp://` in Produktion nur noch an `localhost`, Loopback-Adressen und `mailpit` (#243)
- Datenschutzerklärung und Verarbeitungsverzeichnis nennen die Protokolle der API und der Datenbank samt internen Kennungen, netcup als Empfänger beim Trainer-Zugriff und den Inhalt der Deploy-Protokolle (#241)
- Namen sind auf 60 Zeichen begrenzt, ohne Steuerzeichen, Schrägstriche und Internetadressen; ein älterer Name, der das nicht erfüllt, steht in keiner Mail mehr (#239)
- API: Ein Neustart der Datenbank beendet die API nicht mehr (#239)
- API: Eine gescheiterte Migration gibt nur Migration, Fehlercode, Constraint und Tabelle aus (#239)
- API: In Produktion verhindert jede Query an der `SMTP_URL` den Start (#239)
- Server: Rücknahme ohne altes Image gilt als unvollständig; eine Datei `app` im Build ersetzt `/app` nicht; „Website live“ meldet Lesefehler bei der Freigaberegel eigens und prüft sie mit `nur_pruefen` ohne Upload; `rrsync` ohne Debian-Paket wird abgewiesen (#237)
- Website und Staging werden auf den eigenen Server geladen statt zu Hostinger, erst wenn die Variable `WEBSITE_ZIEL` auf `server` steht; neuer Benutzer `web` nur zum Schreiben, Workflow zur Überwachung (#232)
- Server: `deploy.sh --zurueck` für den Rückweg, ehrliche Meldung bei unvollständiger Rücknahme; PostgreSQL protokolliert keine Werte aus Anfragen; die Rücknahme startet auch `postgres` wieder, `deploy.sh` verlangt Compose 2.38 (#232)
- Datenschutzerklärung, Seite zum Konto-Löschen und Verarbeitungsverzeichnis beschreiben den Betrieb auf dem eigenen Server bei netcup: Hostinger nur noch für E-Mail, Spam-Zähler im Arbeitsspeicher, keine Sicherung, Anfragen werden nach Erledigung statt nach fester Frist gelöscht (#228)
- Kontaktformulare: Ohne JavaScript stehen statt der Felder Telefon und E-Mail da, bisher ging eine Anfrage verloren (#228)
- API: Kontaktformular für den Echtbetrieb: 503 bei Versandfehler, kurze SMTP-Zeitlimits, Mailtext ohne Zustimmungssatz, höchstens 8 KB je Anfrage (#227)
- API: Zähler der Rate-Limits löschen IP-Adressen am Ende ihres Zeitfensters (#227)
- API: Im Log der API stehen keine Abfrageparameter, Meldungen aus der Datenbank, Antworten des Mailservers, Query-Strings oder Reset-Codes mehr, auch nicht in Fehlern von Better Auth (#227)
- API: Versand bricht nach 45 s ab, `smtp://` zu fremden Servern nur mit STARTTLS, `no-store` und einzeilige Felder im Kontaktformular (#227)
- API: nodemailer 10.6.7 (#227)
- Datenschutzerklärung, Cookie-Richtlinie und Verarbeitungsverzeichnis an diesen Stand angepasst, auch die Löschung der Spam-Zähler (#222)

### Hinzugefügt

- API: Gesperrte Konten lassen sich mit Adresse und Passwort selbst löschen; danach bleibt höchstens ein Jahr ein HMAC der Adresse, mit dem eine neue Registrierung ins Leere läuft. Die Antwort auf eine schon vergebene Adresse ist nicht mehr an der Form der ID zu erkennen (#295)
- Server: Alarm per Mail, wenn der Protokoll-Lauf ausbleibt, das Aufräumen der API scheitert oder Mails verworfen werden; `sudo.log` wird auch ohne logrotate gedreht (#314)
- API: Betreiber-Skript `zwei-faktor-ruecksetzen` für Konten ohne Authenticator und Ersatzcodes, mit Runbook (#309)
- Server: Caddy kann Website, Staging und die Web-App unter `/app` ausliefern, mit den Regeln der `.htaccess`; `deploy.sh` sperrt parallele Läufe, läuft nach einem Verbindungsabbruch weiter, prüft das Caddyfile vor den Migrationen und aktiviert Änderungen (ADR 0017, #224)
- App: dritter Teil des geschärften Designs: Trainer- und Admin-Bereich, Teilen-Bild mit den Schriften der App und App-Icon sind umgestellt; nach einer fehlgeschlagenen Prüfung springt die App zum ersten fehlerhaften Feld (#209)
- App: zweiter Teil des geschärften Designs: Übungen, Routinen, Statistik, Community, Profil, Konto, Anmeldung, Körpermaße und Meilensteine sind umgestellt; Ladefehler ohne Netz erscheinen als Hinweis mit „Erneut versuchen“, Pflichtfelder und Fehler stehen am Feld (#209)
- App: erster Teil des geschärften Designs mit Grundton `#141618`, den Schriften Montserrat und Inter samt Lizenzseite und neuen Bausteinen; Start, Workout, Zusammenfassung und Verlauf sind umgestellt
- Website mit geschärftem Design, erster Teil: Grundstile, Bausteine und Startseite mit den Tokens `theme`, Inter selbst gehostet, Formulare mit Fehlertext am Feld und Einwilligung vor dem Absende-Button (#206)
- Website mit geschärftem Design, zweiter Teil: alle übrigen Seitenarten, Schalter zum Anhalten der Bildergalerie, jede Seite mit genau einer Hauptüberschrift. Open Sans entfällt, das Foto im Seitenkopf bleibt sichtbar, der WhatsApp-Button ist wieder grün. Der Bildvergleich mit der alten Seite läuft nur noch von Hand (#206)
- Design-Tokens für das geschärfte Design mit Grundton `#141618`, neben den bisherigen und mit geprüften Kontrasten. Website und App sehen unverändert aus (#204)
- Maestro-Abläufe für eigene Übungen und den Monatsüberblick, achtes Store-Bild mit dem Monatsüberblick (#163)
- Monatsüberblick auch für Trainer auf der Kundenseite, mit eigener Monatswahl (`GET /trainer/clients/:clientId/stats/month`) (#155)
- Monatsüberblick im Verlauf: Workouts, Zeit, Volumen und Sätze im Vergleich zum Vormonat, Sätze pro Muskelgruppe mit Aufklappen bis zum Muskel. Blättert mit dem Kalender, funktioniert offline (#144)
- Eigene Übung anlegen, angelehnt an Hevy: Name, Equipment, primärer Muskel, weitere Muskeln nach Gruppen, Übungstyp. Im Reiter Übungen und direkt beim Hinzufügen zu Workout und Routine, eigene Übungen lassen sich bearbeiten und löschen (#143)
- Muskelgruppen: Übungsliste mit Filter nach Gruppe (auch offline), die Übungsseite zeigt primäre und sekundäre Muskeln. Sieben Muskeln ergänzt, die wger nicht kennt (#142)
- Pausentimer unter Android: Hinweis „Pünktlich erinnern“ für das Recht „Wecker & Erinnerungen“, ohne kam die Mitteilung zum Pausenende bis zu 90 Sekunden zu spät (#122)
- Anleitung für den Release-Build auf dem Android-Emulator, Maestro-Abläufe laufen auch unter Android (#122)
- Anleitung für den Release-Build auf dem iOS-Simulator. Die Maestro-Abläufe starten die App selbst und laufen mit `-e RELEASE=1` gegen Release-Builds (#137)
- Grundstock von 13 Meilensteinen für neue Server: Anzahl Workouts, Wochen in Folge, Gesamtvolumen (#123)
- Konten, deren E-Mail-Adresse nie bestätigt wurde, werden nach 7 Tagen gelöscht (#120)
- Strukturierte Daten für Google auf der Startseite: Kontakt, Anschrift, Einzugsgebiet Stuttgart, Leistungen (#121)
- Release-Vorbereitung für App Store und Google Play: EAS-Profile, Privacy-Manifest, Store-Texte und Datenschutz-Angaben, Store-Screenshots per Werkzeug, Seite /konto-loeschen/, Skript zum Löschen auf Anfrage, Release-Runbook und Go-Live-Checkliste (#111)
- Workflow Website live liefert auf Wunsch die Web-App unter /app mit aus (#111)
- Moderation: Begründung beim Ausblenden und Sperren, Mail an betroffene und meldende Person nach dem Digital Services Act (#115)
- Schalter für Funktionen im Admin-Bereich, Körpermaße zum Start aus (#110)
- Rechtstexte für Website und App: Impressum, Datenschutzerklärung, Nutzungsbedingungen, Cookie-Richtlinie, Verzeichnis der Verarbeitungstätigkeiten (#110)
- Speicherfristen werden stündlich durchgesetzt: Sitzungen, Rate-Limit-Zähler, Codes, Audit-Log (#110)
- Server für die API vorbereitet: Docker-Image, Compose mit Caddy und PostgreSQL, cloud-init, nächtliche verschlüsselte Sicherung mit monatlicher Wiederherstellungsprobe, Deploy-Workflow mit Freigabe und Probelauf in der CI (#109)
- Kontaktformulare ohne eigenen Server: Übergang per PHP bei Hostinger mit denselben Schutzmaßnahmen wie die API (#108)
- Workflow und Runbook für den Live-Deploy der Website, nur von `main` und mit Freigabe (#108)
- Web-App unter /app/: Weiterleitung für die Einzelseite und eigene CSP ohne 'unsafe-inline', geprüft beim Build
- Analyse der Live-Seite, Kostenschätzung, Datenmodell-Entwurf, Bedrohungsmodell und Datenschutz-Hinweise (Phase 0)
- Architekturentscheidungen 0001 bis 0015
- Monorepo mit pnpm 12, Turborepo, TypeScript 6 und ESLint 10
- Pre-Commit-Hooks: gitleaks, Prettier, ESLint, Commitlint
- CI: Formatierung, Lint, ShellCheck, Typecheck, Tests, Build
- Sicherheits-Pipeline: gitleaks, CodeQL, Semgrep, pnpm audit, Trivy, zizmor, CycloneDX-SBOM, nächtlicher OSV-Scan, ZAP-Baseline für Staging
- Dependency-Track v5 lokal mit täglichem SBOM-Import
- Dependabot für npm, GitHub Actions und Docker Compose
- SECURITY.md mit Meldeweg und ASVS-/MASVS-Stand
- Übungsbilder aus wger: neu kodiert als WebP ohne Metadaten, Lizenz und Autor pro Bild
- Admin-Ansicht für Übungen (Expo-Web) mit Zwei-Faktor-Anmeldung, Skript für Rollen
- Übungs-API: Liste und Suche, eigene Übungen, Admin-Bearbeitung mit Audit-Log, OpenAPI unter `/openapi.json`
- Paket `@gt/domain`: 1RM, Volumen, Rekorde, Wochenserien, Meilenstein-Regeln
- Routinen-API mit Ordnern, Kopieren und Prüfung der Zielwerte je Übungstyp
- Workouts-API: starten (leer oder aus Routine), Sätze loggen mit Werten vom letzten Mal, Abschließen mit neuen Rekorden und Meilensteinen, Verlauf und Kalender; Rekorde werden beim Bearbeiten und Löschen neu berechnet
- Statistiken pro Übung und gesamt (Zeiträume 1 Monat bis alles, Muskelverteilung) und Meilenstein-Fortschritt
- Konto: Registrierung, E-Mail-Bestätigung, Passwort zurücksetzen, Konto löschen (mit Bilddateien) und Datenexport als JSON und CSV
- Körpermaße nur mit ausdrücklicher Einwilligung; Widerruf löscht alle Werte
- Meilensteine im Admin-Bereich anlegen, ändern und deaktivieren
- App-Oberfläche nach den freigegebenen Entwürfen: Reiter Start, Verlauf, Übungen, Profil; Workout-Logging mit Pausentimer und Rekord-Vorschau; Zusammenfassung; Routinen-Editor mit Supersätzen; Übungsdetail mit Diagramm; Kalender, Statistiken, Meilensteine
- Workout als Bild teilen (1080 × 1350, ohne Notizen und Körperdaten)
- Sync-API für die Handy-App: `POST /sync/push` und `GET /sync/pull` für Ordner, Routinen und Workouts, Löschen gewinnt
- Trainer-API: Kunden fragen per E-Mail an und geben dabei ihre Daten frei, Trainer nehmen an, sehen Verlauf, Statistik und Routinen, weisen Routinen zu und geben Feedback; Beenden widerruft die Freigabe
- Trainer-Bereich im Web (Zwei-Faktor-Pflicht): Anfragen annehmen oder ablehnen, Kundenliste, Kunde mit Statistik, Routinen und Verlauf, Routinen zuweisen und ändern, Feedback zu Workouts
- „Mein Trainer“ in der App: Trainer per E-Mail anfragen und dabei die Freigabe erteilen, Status, Anfrage zurückziehen oder Verbindung beenden (widerruft die Freigabe); Feedback des Trainers in der Workout-Zusammenfassung
- Community-API: Profil mit Nutzername und Sichtbarkeit, Folgen (bei nicht öffentlichem Profil als Anfrage), Blockieren (entfernt Follows, Likes und Kommentare zwischen beiden), Feed nach Sichtbarkeit ohne Notizen und Körperdaten, Likes, Kommentare, Melden mit Rate-Limits; Moderation für Admins mit Ausblenden und Sperren (beendet alle Sitzungen, keine neue Anmeldung)
- Favoriten bei Übungen (Stern im Übungsdetail, in Listen oben) und Ordner für Routinen: anlegen, umbenennen, löschen, Routinen verschieben und kopieren, auf dem Handy auch ohne Netz
- Community in der App (Reiter „Community“, Entwurf Feed A): Profil anlegen, Personen suchen, folgen, Anfragen, Feed mit Rekord, Likes, Kommentare, Melden, Blockieren, Follower verwalten; Sichtbarkeit pro Workout in der Zusammenfassung
- Moderation im Admin-Bereich: Meldungen abweisen, Kommentare ausblenden, Konten sperren (mit Rückfrage) und Sperren aufheben

### Geändert

- Datenschutzerklärung und Verzeichnis der Verarbeitungstätigkeiten: Server der App bei netcup in Nürnberg, Hetzner nur noch für die Sicherungen (#178)
- Grundeinrichtung des API-Servers als Skript statt cloud-init, läuft bei netcup und Hetzner gleich (#174)
- Monatsüberblick: Im laufenden Monat steht dabei, dass mit dem ganzen Vormonat verglichen wird (#161)
- Admin-Bereich: Muskeln im Übungseditor nach Gruppen geordnet wie in der Maske für eigene Übungen (#157)
- Website: Buttons abgerundet wie in der App (Token `button.radius`, 10 px), Abweichung Nr. 18 gegenüber der alten Seite (#153)
- App: Eine Übung, die erst im laufenden Workout dazukommt, zeigt sofort „Letztes Mal“ und die grauen Werte im Feld. Wer einen Satz mit leerem Feld abhakt, übernimmt die grauen Werte, wie bei Hevy (#141)
- App: Mehrzeilige Felder wie die Notiz einer Routine sind leer eine Zeile hoch und wachsen mit dem Text bis 200 px, danach scrollen sie (#140)
- App: Buttons, Satz-Haken und Rekord-Abzeichen abgerundet, Chips als Pillen. Die Radien stehen an einer Stelle (`corner` in `ui/components.tsx`) (#139)
- Android-Build ohne Speicherrechte, die App braucht sie nicht (#122)
- Übungsliste: Übungen mit deutschem Namen vor rein englischen, dunkle Kachel statt weißem Kasten ohne Bild (#123)
- Meilensteine bei gleichem Fortschritt nach Art und kleinstem Ziel sortiert, neue Nutzer sehen zuerst „Erstes Workout“ (#123)
- Leere Zustände bei Routinen und Verlauf erklären, was dort hinkommt (#123)
- API-Log ohne IP-Adressen und ohne Query-Strings (#110)
- Registrierung nennt Mindestalter 16 und verlinkt Nutzungsbedingungen, Konto verlinkt alle Rechtstexte (#110)
- Menüpunkt APP bleibt ausgeblendet, bis die Web-App und der API-Server laufen (#108)
- Kontaktformular verweist aufs Telefon, wenn der Server den Versand nicht anbietet (#108)
- Website: aktuelle Telefonnummer 01767466069 in Header, Buttons, Footer und WhatsApp (vorher 015565896413)

### Entfernt

- Design-Tokens aus der Zeit vor dem geschärften Design: Palette, alte Farben, Schriften (Open Sans), Typografie, Button-, Feld-, Layout- und Radiuswerte samt 115 CSS-Variablen. Website und App sehen unverändert aus (#219)

### Behoben

- iOS und Android: Direkt nach der Anmeldung zeigt der Start nicht mehr „keine Routine“, obwohl Daten da sind; die App wartet den ersten Abgleich ab (#322)
- Web-App: Zeilen, Feed-Karten und Personen, die zu einer anderen Seite führen, sind jetzt echte Links: per Tastatur bedienbar (WCAG 2.1.1) und in neuem Tab zu öffnen (#308)
- App: Ein beendetes Workout wird durch verspätetes Speichern nicht mehr geöffnet; während „Fertig“ sind Eingaben gesperrt (#275)
- App: „Workout minimieren“ bleibt bei Speicherfehler auf der Seite; im Web übersteht Ungespeichertes das Neuladen und wird nachgesendet (#275)
- App: Nach einem gescheiterten Speichern prüft die App den Serverstand: Ein beendetes oder anderswo geändertes Workout wird nicht überschrieben, „Verwerfen“ löscht kein beendetes, und eine Meldung sagt, was nicht übernommen wurde (#275)
- App: Der Entwurf im Browser gehört zum Konto, verfällt nach 7 Tagen und enthält keine Werte vom letzten Mal; vor dem Abmelden wird gespeichert, sonst fragt die App nach (#275)
- App: Die Diagrammachse nennt Tage, wenn alle Werte nah beieinander liegen; kein Vormonatsvergleich ohne Vorwert; Zahl und Einheit sowie „nur ich“ bleiben zusammen (#270)
- App: Ladefehler in den Reitern und bei der Übung lassen sich erneut versuchen (#270)
- App: Auch Statistik und Routinenauswahl der Übung, Kalender, Monatsüberblick und „Ältere laden“ lassen sich erneut versuchen; neben der Fehlermeldung dreht sich kein Spinner mehr (#270)
- App: Die Diagrammachse zeigt keine doppelten Beschriftungen; große Werte und „Meiste Wiederholungen“ brechen nicht mehr mitten durch; das Android-Icon bleibt in der sicheren Zone; „Hauptmuskel“ auch in der Hilfsmuskel-Auswahl; die Rechtstext-Links der Anmeldung stehen leiser in einer Zeile (#270)
- App: Der Hinweis zu den Ersatzcodes verspricht nicht mehr, dass man sich damit anmelden kann (#270)
- App: Nach der Übungswahl bleibt der Fokus bei der neuen Übung, sofort Getipptes geht nicht mehr verloren (#255)
- App: „Fertig“ schließt das Workout nicht mehr ab, wenn sich die letzten Eingaben nicht speichern ließen (#255)
- App: Ohne Werte vom letzten Mal steht keine leere Zeile „Letztes Mal:“ mehr (#255)
- App: Folge-Anfrage ablehnen, Meldung abweisen und Entfolgen eines nicht öffentlichen Profils fragen nach (#255)
- App: Ein Mehrfachtipp trifft in Anfragen, Followern, Blockierten, Meldungen, Sperren und Kommentaren keine zweite Zeile; nach Abbrechen kehrt der Fokus zum Auslöser zurück (#255)
- App: Follower entfernen, Kommentar löschen und Blockieren fragen nach; Sperren und Ausblenden in der Moderation nutzen dieselbe geschützte Rückfrage (#255)
- App: „Letzten Satz entfernen“ lässt sich rückgängig machen (#255)
- App, Bedienhilfen: Ansagen kommen auch im Web an; eine früh gedrückte Leertaste bestätigt beim Loslassen nicht mehr (#255)
- App im Web: Schnell getippte Ziffern gehen im Satzfeld nicht mehr verloren (#220)
- App: „Fertig“ mit offenen Sätzen und „Übung entfernen“ mit eingetragenen Sätzen fragen nach, ebenso das Löschen eines Körpermaßes; im Web bricht Escape solche Rückfragen ab (#220)
- App: Ein Doppelklick auf „Gefällt mir“ zeigt nichts anderes mehr als der Server; bei 320 px passen Zielwerte im Routine-Editor und lange Kennzahlen, lange Kopfzeilentitel brechen um; die Zusammenfassung hält Platz für die Sichtbarkeit frei (#220)
- App: Schnelles Mehrfachtippen bestätigt keine Rückfrage und löst keinen nachgerückten Löschknopf aus; erst ein Druck nach einer halben Sekunde Ruhe zählt (#235)
- App: Eine eigene Übung wird erst nach einer Rückfrage auf der Seite gelöscht, ein Doppelklick im Menü reicht nicht mehr
- App, Bedienhilfen: Nach dem Entfernen einer leeren Übung, dem Löschen eines Ordners oder des letzten Körpermaßes geht der Fokus nicht mehr verloren
- App, Bedienhilfen: Die Satzart steht im Namen des Hakens, wiederholte Fehler werden erneut angesagt, die Leertaste rollt nicht mehr mit, das Pausenende wird unter Android nur einmal angesagt (#220)
- App: Gewichte, Zeiten und Strecken sind auch bei 320 px vollständig lesbar (unter 420 px steht „Letztes Mal“ unter der Zeile), lange Titel brechen um, jede Ansicht hat genau eine Hauptüberschrift (#209)
- App: Screenreader bekommen Fehler, Rückfragen, Like-Zustand, Feed-Kennzahlen und Diagramme angesagt; die Anmeldung zeigt die Meldung zur E-Mail-Adresse deutsch, Lizenzlinks öffnen nur per https, und ältere Browser starten ohne den Fokusring-Zusatz statt leer zu bleiben (#209)
- Deploy der Website (Staging und live): Ein Verbindungs-Timeout beim Hochladen lässt den Lauf nicht mehr sofort scheitern, der Upload versucht es bis zu dreimal (#211)
- API-Deploy: Der SSH-Schlüssel wird auch nach einem Fehler gelöscht, ein Fehler beim Packen des Images bricht den Lauf ab, eine hängende Verbindung endet nach einer Zeitgrenze (#217)
- Website live: Bei unerwarteter Antwort der Vorabprüfung nennt die Fehlermeldung den gelesenen Wert (#217)
- Website: Im Bild zur Neujahrsaktion steht „Reden ist Silber“ statt „Rede ist Silber“. Bild, Beitragstext, Frist und Schlagwort gelten für 2027, `/tag/2026/` leitet auf `/tag/2027/` weiter (#213)
- Tests: Ein Lauf mit Datenbank bekommt keinen Turbo-Cache-Treffer mehr von einem Lauf ohne, bei dem die Datenbanktests übersprungen wurden (`DATABASE_ADMIN_URL` zählt jetzt zum Cache-Schlüssel)
- App: Läuft die Sitzung ab, während offline Eingetragenes noch nicht übertragen ist, bleibt es auf dem Gerät und geht nach der nächsten Anmeldung mit demselben Konto raus. Vorher löschte die App es. Abmelden mit abgelaufener Sitzung führt jetzt zur Anmeldung (#184)
- Erster Deploy auf den Server: Caddy kann das Caddyfile lesen, die API ist auch über IPv6 erreichbar, `deploy.sh` bricht ohne ältere Images nicht mehr ab. Der Probelauf in der CI überträgt die Dateien jetzt wie der Deploy und startet über `deploy.sh` (#176)
- App: Späte Antworten überschreiben keine neueren mehr. Nach schnellem Blättern zeigte der Monatsüberblick sonst den falschen Monat, betroffen waren auch Kalender, Statistik-Zeitraum und Übungssuche (#165)
- Widerruf einer Einwilligung scheitert nicht mehr, wenn die Uhr des Servers zurückspringt (#132)
- Ausgeblendete Kommentare sah die Eigentümerin des Workouts noch; jetzt nur noch ihr Autor
- Eigene Übungen erschienen in geteilten Workouts (Community, Trainer-Bereich) ohne Namen
- „Workout abschließen“ direkt nach dem Start schlug fehl, wenn die Uhr der Datenbank leicht vorging
- Tests: `kontakt-php` wartet bis zu 60 s auf den PHP-Server in Docker statt rund 10 s und räumt auch nach einem gescheiterten Start auf (#212)

### Sicherheit

- `domutils` auf 4.1.2 und `css-what` auf 8.1.0 angehoben (u. a. GHSA-42h4-gpjh-8xhf, GHSA-67qx-9g9r-35qr), dafür `css-select` auf 7.0.0 (nur Build-Werkzeug über react-native-svg und svgo)
- `minimatch` auf 11.0.10 angehoben (GHSA-3924-r96c-gp9w, nur Entwicklungsabhängigkeit über ESLint) (#180)
- `cross-spawn` auf 7.1.2 angehoben (GHSA-ghv9-86vm-4v8m)
