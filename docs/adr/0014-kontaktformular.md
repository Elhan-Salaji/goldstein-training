# 0014: Kontaktformular ohne Drittanbieter

**Status:** Vorgeschlagen

## Kontext

Das Erstgespräch- und das Paket-Formular sollen genauso funktionieren wie heute und Anfragen an info@goldsteinpt.de zustellen. Sie brauchen Schutz gegen Spam und Missbrauch.

## Entscheidung

- Endpunkt `POST /contact` in der API, Validierung mit demselben Zod-Schema wie im Browser.
- Schutz: Rate Limit pro IP, Honeypot-Feld, Mindestzeit zwischen Laden und Absenden, ALTCHA (Proof-of-Work, Open Source, läuft auf unserem Server, setzt keine Cookies).
- Versand per SMTP über ein Hostinger-Postfach `noreply@goldsteinpt.de`, Antwort-an ist die Absender-E-Mail, falls angegeben.
- Keine Speicherung der Anfrage. Im Log steht nur Zeitpunkt und Ergebnis.
- Erfolgs- und Fehlermeldungen mit den heutigen Texten.

## Umsetzung (Phase 2, 03.12.2026)

- Endpunkte heißen `GET /kontakt/challenge` und `POST /kontakt` (deutsche Pfade wie die Website).
- ALTCHA v2 mit SHA-256 und `cost` 300: am Desktop etwa 0,2 s, auf älteren Handys bis 2 s. Jede Lösung gilt einmal und läuft nach 10 Minuten ab.
- altcha-lib rechnet die Schlüsselableitung mit `node:crypto`, das es im Browser nicht gibt. Die Browser-Fassung mit Web Crypto liegt in `@gt/contracts` (`deriveKeySha`), ein Test prüft sie gegen altcha-lib.
- Die Mindestzeit zwischen Laden und Absenden entfällt. Das Rätsel kostet selbst Zeit, und ein Bot kann einfach warten.
- Rate Limit: 5 Anfragen pro Stunde und IP, 30 Rätsel pro Minute.

## Konsequenzen

- Die Formulare brauchen die API. Der Livegang der Website setzt also den Hetzner-Server voraus.

## Verworfen

- **Cloudflare Turnstile, hCaptcha, reCAPTCHA:** Drittanbieter, Einwilligung nötig.
- **PHP-Mailer auf Hostinger:** zweite Sprache und zweite Angriffsfläche.

## Nachtrag (05.12.2026): Übergang per PHP

Die Website soll so schnell wie möglich live gehen, noch bevor der Hetzner-Server bestellt ist. Bis dahin nimmt ein PHP-Skript bei Hostinger (`apps/website/public/kontakt.php`) die Anfragen an. Die Website spricht es unter denselben Pfaden an wie später die API (`/kontakt/challenge`, `/kontakt`).

- Gleiche Regeln wie die API: Felder wie `contactRequestSchema`, Honeypot, ALTCHA v2 (SHA-256, `cost` 300, Ablauf nach 10 Minuten, jede Lösung einmal), 5 Anfragen pro Stunde und 30 Rätsel pro Minute je IP.
- Versand mit PHP `mail()` über Hostinger, Betreff und Text Base64-kodiert, damit keine Eingabe in die Kopfzeilen gelangt.
- Gespeichert werden nur Zeitstempel fürs Rate-Limit (IP nur als HMAC) und Prüfsummen benutzter Rätsel. Die Konfiguration mit dem Geheimnis liegt im Home-Verzeichnis außerhalb des Webroots, ohne sie antwortet das Skript mit 503 und das Formular verweist aufs Telefon.
- Tests mit PHP 8.2 (wie Hostinger) in `apps/website/test/kontakt-php.test.ts`, darunter Rätsel aus altcha-lib, damit beide Seiten zusammenpassen.

Damit gilt für die Übergangszeit, was oben unter „Verworfen“ steht: eine zweite Sprache und eine zweite Angriffsfläche. Das nehmen wir für einen früheren Start in Kauf. Sobald die API läuft, wird das Skript gelöscht (Runbook `docs/runbooks/website-live.md`).

## Nachtrag 24.12.2026

Mit ADR 0017 entfällt das PHP-Skript. Caddy reicht `/kontakt` auf goldsteinpt.de an die API weiter.

- **Versandfehler:** Die API antwortet mit 503, das Formular zeigt dann die Telefonnummer. SMTP hat kurze Zeitlimits (10 s bis zur Begrüßung, 20 s Stille).
- **Kein Speichern:** Die Anfrage landet weder in der Datenbank noch im Log. Die Mail ist die einzige Kopie, nach einem Versandfehler ist die Anfrage weg.
- **Zähler:** Je IP 5 Anfragen pro Stunde und 30 Rätsel pro Minute, in festen Zeitfenstern ab der ersten Anfrage (PHP: gleitend). Die IP (bei IPv6 das /64-Netz) steht im Klartext nur im Arbeitsspeicher, nicht im Log. Ein Timer löscht sie am Ende des Fensters, also nach höchstens einer Stunde. Das gilt für alle Limits des Plugins. Sind 5000 Schlüssel belegt, fällt der älteste heraus, nicht der am längsten ungenutzte.

### Nachtrag nach der Prüfung

- **Protokoll:** Ins API-Log kommen weder Query-Strings noch der Code aus dem Reset-Link. Fehler erscheinen nur mit ausgewählten Feldern, Datenbankfehler ohne Meldung und Parameter. Better Auth schreibt über denselben Weg. Das PostgreSQL-Log ist davon nicht erfasst.
- **Versand:** Nach 45 s insgesamt schließt die API die Verbindung.
- **SMTP in Produktion:** `smtp://` zu einem fremden Server sendet nur mit STARTTLS. Ausgenommen sind `localhost`, Loopback-Adressen und `mailpit` aus der Probe in Compose. Jede Query an der `SMTP_URL` verhindert den Start.
- **Felder:** Steuerzeichen und Zeilentrenner werden in der Mail zu Leerzeichen.
