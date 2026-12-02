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

## Konsequenzen

- Die Formulare brauchen die API. Der Livegang der Website setzt also den Hetzner-Server voraus.

## Verworfen

- **Cloudflare Turnstile, hCaptcha, reCAPTCHA:** Drittanbieter, Einwilligung nötig.
- **PHP-Mailer auf Hostinger:** zweite Sprache und zweite Angriffsfläche.
