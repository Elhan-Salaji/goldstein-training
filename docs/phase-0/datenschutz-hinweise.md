# Datenschutz: Punkte für die rechtliche Prüfung

Dieses Dokument ist keine Rechtsberatung. Es sammelt, was ein Anwalt oder Datenschutzbeauftragter vor dem Livegang prüfen sollte.

## Gesundheitsdaten

- Körpergewicht, Körpermaße und Körperfett zählen zu den Gesundheitsdaten nach Art. 9 DSGVO. Verarbeitung nur mit ausdrücklicher Einwilligung nach Art. 9 Abs. 2 lit. a. Die App fragt sie getrennt ab, die Funktion bleibt optional, der Widerruf ist jederzeit in den Einstellungen möglich und löscht die Werte.
- Freitext-Notizen (z. B. zu Schmerzen) und Trainer-Feedback können ebenfalls Gesundheitsdaten enthalten. Zu klären: Gilt dafür dieselbe Einwilligung, oder genügt ein Hinweis?
- Trainingsdaten allein (Gewichte, Wiederholungen) sind nach gängiger Auffassung keine Gesundheitsdaten. Das sollte der Anwalt bestätigen.

## Trainer-Zugriff

- Der Kunde gibt mit seiner Anfrage frei, was der Trainer sieht (Workouts, Rekorde, optional Körperdaten). Eigene Einwilligung, getrennt von den Nutzungsbedingungen, jederzeit widerrufbar.
- Zu klären: Ist der Trainer gegenüber den Kunden eigener Verantwortlicher oder handelt die App als Plattform des Trainers? Davon hängt ab, wer Verantwortlicher im Sinne der DSGVO ist (Furkan als Betreiber, solange er der einzige Trainer ist).

## Verträge (Art. 28 DSGVO)

| Anbieter              | Rolle                            | Ab wann                                                                           |
| --------------------- | -------------------------------- | --------------------------------------------------------------------------------- |
| Hetzner Online GmbH   | Server, Backups, Storage Box     | vor dem Livegang                                                                  |
| Hostinger             | Website-Hosting, E-Mail          | besteht bereits, prüfen ob AVV abgeschlossen                                      |
| GitHub                | Code und CI, keine Personendaten | kein AVV nötig, solange keine echten Daten in CI                                  |
| Apple, Google         | Store, Push, Sign-in             | Phase 6                                                                           |
| Expo (650 Industries) | Push-Zustellung, Builds          | Phase 6, US-Anbieter, Standardvertragsklauseln bzw. Data Privacy Framework prüfen |

## Dokumente

- Neue Datenschutzerklärung für Website und App. Die aktuelle ist als KI-Entwurf gekennzeichnet und deckt weder Konto noch App ab.
- Impressum auf aktuelle Rechtsgrundlagen umstellen (§ 5 DDG, § 18 MStV statt § 55 RStV).
- Nutzungsbedingungen mit Mindestalter. Für die eigene Einwilligung in Deutschland gilt 16 Jahre (Art. 8 DSGVO).
- Verzeichnis von Verarbeitungstätigkeiten (Art. 30).
- Prüfen, ob eine Datenschutz-Folgenabschätzung nach Art. 35 nötig ist (Gesundheitsdaten, aber kleiner Umfang).
- Cookie-Banner: Die neue Website setzt ohne Einwilligung nur technisch nötige Speicher. Zu klären: Ist ein Banner nach § 25 TDDDG dann noch nötig? Er bleibt bis zur Klärung drin, weil er zum heutigen Funktionsumfang gehört.

## Rechte der Nutzer

- Auskunft und Datenexport (Art. 15, 20): Download als JSON und CSV direkt in der App und im Web.
- Löschung (Art. 17): Konto löschen in der App, Pflicht in beiden Stores. Harte Löschung sofort, Ausnahmen in ADR 0019 und im Verarbeitungsverzeichnis. Sicherungen gibt es derzeit nicht; vor dem Einschalten Frist festlegen und in den Texten ergänzen.
- Berichtigung: viele Daten in der App bearbeitbar; die E-Mail-Adresse ändert der Betreiber auf Anfrage.

## Store-Angaben

- Apple: App Privacy Details, Begründung für Gesundheitsdaten, Konto-Löschung in der App.
- Google: Data-Safety-Formular, Löschanleitung auch per Web-URL.

## Vorfälle

- Incident-Plan mit Meldung an den Landesbeauftragten für Datenschutz Baden-Württemberg binnen 72 Stunden (Art. 33), Benachrichtigung Betroffener bei hohem Risiko (Art. 34).
- Wer meldet: Furkan als Verantwortlicher, Elhan liefert die technischen Fakten. Details folgen in `SECURITY.md`.

## Penetrationstest

Ein externer Test vor dem Start lohnt sich, weil Gesundheitsdaten und Trainer-Zugriffe im Spiel sind. Umfang Web, API und App, grob 3 bis 8 Personentage. Die genaue Empfehlung mit Angeboten folgt vor dem Livegang.
