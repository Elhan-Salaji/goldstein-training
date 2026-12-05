# Rechtstexte

| Datei                       | Inhalt                                       | Stand                            |
| --------------------------- | -------------------------------------------- | -------------------------------- |
| `impressum.html`            | Impressum nach § 5 DDG und § 18 MStV         | 05.12.2026, Entwurf zur Freigabe |
| `datenschutzerklarung.html` | Datenschutzerklärung für Website und App     | 05.12.2026, Entwurf zur Freigabe |
| `nutzungsbedingungen.html`  | Nutzungsbedingungen der App (neu, #110)      | 05.12.2026, Entwurf zur Freigabe |
| `cookie-richtlinie.html`    | Was Website und Web-App im Browser speichern | 05.12.2026, Entwurf zur Freigabe |

Nur einfache Tags (Überschriften, Absätze, Listen, Fett, Links, Tabellen). Externe Links bekommen `rel="noopener noreferrer"`.

## Wie die Texte entstanden sind

Entscheidung vom 05.12.2026: kein Anwalt, damit Website und App schnell starten. Die Texte beschreiben, was der Code tatsächlich tut (Stand der Commits zu #110). Ein Restrisiko trägt Furkan als Betreiber. Diese Texte sind keine Rechtsberatung.

## Vor dem Livegang

1. Elhan gleicht Datenschutzerklärung und Impressum mit dem Generator einer Fachkanzlei ab (z. B. Dr. Schwenke oder eRecht24) und ergänzt, was dort zusätzlich verlangt wird.
2. Furkan prüft auf staging.goldsteinpt.de die Angaben zu seiner Person und gibt frei. Offen von Furkan:
   - Geschäftsbezeichnung: steht so „Goldstein Personal Training“?
   - Umsatzsteuer-Identifikationsnummer, falls vorhanden (gehört dann ins Impressum)
   - Löscht er Anfragen ohne Vertrag nach spätestens sechs Monaten? (Datenschutzerklärung 3.3)
   - Nutzt er WhatsApp Business oder privates WhatsApp für Anfragen?
3. Vor der Veröffentlichung prüfen:
   - Anschriften von Hostinger und Hetzner gegen deren Impressum
   - Standort des Hostinger-Rechenzentrums in hPanel (EU erwartet)
   - Verträge zur Auftragsverarbeitung mit Hostinger und Hetzner abgeschlossen
   - Abschnitt 4.4 (Körpermaße) an die Entscheidung zum Start anpassen, solange der Schalter aus ist, stimmt „Sobald wir diese Funktion anbieten“
   - Benachrichtigung bei Moderation per Mail umgesetzt (#115), sonst stimmt Abschnitt 6 der Nutzungsbedingungen nicht
4. Bei jeder Änderung an Datenflüssen (neuer Dienstleister, neue Funktion, Push-Nachrichten, Analyse) die Texte mitziehen. Verzeichnis der Verarbeitungstätigkeiten: `docs/datenschutz/verarbeitungsverzeichnis.md`.
