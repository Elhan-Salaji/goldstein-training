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
