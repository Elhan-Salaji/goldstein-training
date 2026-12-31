# Go-Live: der Weg zum Start

Stand 25.12.2026. Alles im Repo ist fertig und getestet. Offen sind nur Konten, Verträge, Bestellungen und die Deploys. Die Schritte im Detail stehen in den verlinkten Runbooks. Wer was macht: **F** = Furkan, **E** = Elhan.

## A. Konten und Verträge

Kostet Geld oder schließt Verträge. Erst nach Furkans Freigabe.

| #   | Schritt                                                                                                                                                                             | Wer | Kosten (Stand 05.12.2026)              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------------------------------------- |
| A1  | D-U-N-S-Nummer beantragen, nur nötig, wenn Google Play als Organisation laufen soll (A3)                                                                                            | F   | kostenlos                              |
| A2  | Apple Developer Program als Einzelperson. **Erledigt** (Dezember 2026)                                                                                                              | F   | 99 USD pro Jahr                        |
| A3  | Google Play Console als Organisation (braucht A1) oder als Privatperson, dann vor der Veröffentlichung 14 Tage geschlossener Test mit 12 Testern ([app-release.md](app-release.md)) | F   | 25 USD einmalig                        |
| A4  | Server bei netcup, VPS 500 G12.5 in Nürnberg. **Erledigt**, API läuft seit 13.12.2026 ([server.md](server.md)). Offen: Storage Box BX11 bei Hetzner für die Sicherungen             | F   | Storage Box ca. 3,81 € brutto im Monat |
| A5  | Verträge zur Auftragsverarbeitung bei Hostinger (hPanel), netcup (CCP) und Hetzner (Konsole, nur mit Storage Box)                                                                   | F   | kostenlos                              |
| A6  | Expo-Konto oder -Organisation ([app-release.md](app-release.md))                                                                                                                    | E   | kostenlos                              |
| A7  | Postfächer `noreply@goldsteinpt.de` (Mails der App) und `review@goldsteinpt.de`, in hPanel oder nach dem Umzug bei netcup ([umzug-hostinger.md](umzug-hostinger.md))                | E   | im Paket des Anbieters                 |
| A8  | Authenticator-App auf Furkans Handy (für Admin- und Trainer-Zugang)                                                                                                                 | F   | kostenlos                              |

## B. Website live

Braucht den API-Server (C). Runbook: [website-live.md](website-live.md), Reihenfolge im Umschaltplan von ADR 0017.

1. E erledigt die einmalige Einrichtung des Uploads ([server.md](server.md), „Vom Aufsichtsrat einmalig zu tun“): Benutzer `web`, Schlüssel, Umgebung `production` mit Freigabe, Secrets, SMTP, DNS, Variablen.
2. F gibt Website und Rechtstexte auf staging.goldsteinpt.de frei (offene Punkte: `apps/website/src/content/legal/README.md`).
3. E gleicht Datenschutzerklärung und Impressum mit einem Generator einer Fachkanzlei ab.
4. Sicherung in hPanel, Workflow **Website live** mit `vor_dns`, dann DNS umstellen.
5. Formulare testen, Sitemap in der Search Console einreichen.

## C. API-Server

Runbook: [server.md](server.md), Hintergrund in ADR 0016.

1. **Erledigt:** Debian 13 mit Elhans Schlüssel installieren, `infra/server/grundeinrichtung.sh` ausführen, Anmeldung als `elhan` und `deploy` prüfen.
2. **Erledigt:** DNS bei Hostinger: A- und AAAA-Eintrag `api` auf den Server (vorher Zone sichern).
3. `einrichten.sh` (erledigt). Offen: SMTP-Passwort, Storage Box, restic-Passwort in den Passwort-Manager.
4. **Erledigt:** GitHub-Umgebung `production-api` mit Secrets, Workflow **API deploy** (erster Deploy am 13.12.2026).
5. Übungen aus wger importieren (erledigt: 984 Übungen, 401 Bilder). Offen: Sicherung einschalten und einmal zurückspielen.
6. F registriert sich, richtet 2FA ein, E vergibt die Rollen admin und trainer.

## D. Web-App unter /app

Mit Freigabe des Aufsichtsrats und laufender Sicherung: Workflow **Website live** mit `mit_app = true`. Das bringt die Web-App unter goldsteinpt.de/app und den Menüpunkt APP.

## E. Apps in den Stores

Runbook: [app-release.md](app-release.md), Texte: [docs/store/eintraege.md](../store/eintraege.md).

1. Apps in App Store Connect und Play Console anlegen, Fragebögen und Datenschutz-Angaben ausfüllen.
2. `eas init`, erster Build mit Profil `production`, Android-Keystore sichern.
3. TestFlight und interner Test bei Google mit den Testpersonen.
4. Testkonto für die Prüfung, Screenshots, Einreichen.
5. Nach der Freigabe veröffentlichen.

## F. Nach dem Start

- Körpermaße bleiben aus, bis F entscheidet. Einschalten im Admin-Bereich unter „Funktionen“, vorher Datenschutzerklärung 4.4 und die Store-Angaben (Gesundheitsdaten) anpassen.
- Vier Wochen nach dem Livegang der Website: altes WordPress mit den Formular-Anfragen löschen (mit Furkans OK, [website-live.md](website-live.md)).
- Vor Ende des Hostinger-Vertrags 2027: Umzug von Mail und Domain ([umzug-hostinger.md](umzug-hostinger.md), #119).
- Täglich: offene Meldungen im Admin-Bereich prüfen, Ziel 24 Stunden (Abschnitt G).
- Monatlich: Mail der Wiederherstellungsprobe prüfen.
- Jährlich: Apple-Mitgliedschaft verlängern, Rechtstexte gegen den Stand der App prüfen.

## G. Meldungen und Moderation

Apple (Richtlinie 1.2) und Google verlangen, dass auf gemeldete Inhalte zeitnah reagiert wird. Internes Ziel sind 24 Stunden. Ob das auch am Wochenende und im Urlaub gilt, ist offen; nach außen sagen wir keine Stundenzahl zu. Vor dem Einreichen müssen beide Namen eingetragen sein, jede der beiden Personen braucht ein Admin-Konto mit Zwei-Faktor-Anmeldung.

| Rolle                               | Name                        | Erreichbar über                             |
| ----------------------------------- | --------------------------- | ------------------------------------------- |
| Zuständige Person                   | Furkan Altuntas             | Admin-Bereich, Postfach info@goldsteinpt.de |
| Vertretung                          | Elhan Salaji                | Admin-Bereich, Postfach info@goldsteinpt.de |
| Entscheidet im Ernstfall (Straftat) | **PLATZHALTER: Name fehlt** | **PLATZHALTER: Kontakt**                    |

### Täglicher Ablauf

1. Postfach aus `CONTACT_TO` und im Admin-Bereich **Meldungen** prüfen. Die Mail zu einer neuen Meldung kommt sofort, weitere innerhalb einer Stunde werden gesammelt. Sie ersetzt den täglichen Blick nicht: Geht eine Mail verloren, steht die Meldung trotzdem im Admin-Bereich.
2. Je Meldung entscheiden: abweisen, Kommentar ausblenden oder Konto sperren. Die Begründung geht an die betroffene Person, das Ergebnis an die meldende.
3. Ein anstößiges Workout oder Profil lässt sich nicht einzeln ausblenden. Dafür bleibt die Sperre.
4. Ist der gemeldete Inhalt für uns nicht mehr sichtbar und nicht belegt (zum Beispiel weil das Workout inzwischen privat ist), sperren wir nicht allein auf die Meldung hin.

### Löschanfrage per E-Mail

Für Menschen, die sich nicht mehr anmelden können, vor allem gesperrte Konten. Frist: sieben Tage (gesetzlich ein Monat).

1. Prüfen, dass die Anfrage von der Adresse des Kontos kommt. Bei Zweifel an diese Adresse zurückfragen und auf die Antwort warten, die Löschung lässt sich nicht zurücknehmen. Läuft zu dem Konto ein Verdacht auf eine Straftat, erst mit der entscheidenden Person klären.
2. Auf dem Server in `/srv/goldstein` löschen (Adresse zweimal, als Schutz gegen Tippfehler): `docker compose run --rm werkzeug node scripts/konto-loeschen.ts <email> <email>`. Das Skript entfernt Konto, Daten und Bilddateien wie „Konto löschen“ in der App und verschickt keine Mail.
3. Die Löschung an die Adresse bestätigen.

Verlangt jemand nur, einzelne Übungsnamen zu entfernen: **OFFEN**, im Repo gibt es dafür weder eine Admin-Funktion noch ein Skript. Die Kontolöschung entfernt sie mit. Bis ein Weg feststeht, die Anfrage an die zuständige Person geben.

### Verdacht auf eine Straftat

Etwa Darstellung von Kindesmissbrauch, ernst gemeinte Drohung, Volksverhetzung oder angekündigte Selbstgefährdung.

1. Bei Gefahr für Leib und Leben sofort die Polizei unter 110 anrufen.
2. Beweise sichern: Meldung, Inhalt, Nutzername, Zeitpunkt notieren (Bildschirmfoto). **Nichts löschen**, auch das Konto nicht, und die Meldung nicht vorschnell schließen. Damit andere den Inhalt nicht mehr sehen, das Konto sperren: Die Daten bleiben gespeichert. Darstellungen von Kindesmissbrauch nicht kopieren oder weiterleiten.
3. Unverzüglich die entscheidende Person informieren. Sie erstattet unverzüglich Anzeige bei der Polizei (jede Polizeidienststelle oder die Onlinewache des Landes) und entscheidet über alles Weitere. Bei Verdacht auf eine Straftat gegen Leben oder Sicherheit einer Person verlangt die Anzeige auch Art. 18 DSA.
4. Bittet die betroffene Person während eines Verfahrens um Löschung, erst mit der entscheidenden Person klären.

### Wortliste erweitern

Der Filter lehnt Profil und Kommentare beim Speichern ab und ersetzt Workout-Titel und Übungsnamen in der Community durch `***`. Die Liste steht in `apps/api/src/community/wortliste.ts`.

1. Ganzes Wort in `WOERTER` eintragen (Beugungen einzeln), klein und mit Umlauten. Schreibweisen wie `4rsch`, `a.r.s.c.h` oder `Arrrsch` erkennt der Filter selbst.
2. Nur wenn das Wort in keinem harmlosen Wort steckt, gehört es in `STAEMME` (trifft auch mitten im Wort).
3. Treffer und harmlose Nachbarn in `apps/api/test/wortfilter.test.ts` ergänzen, `pnpm --filter @gt/api test` ausführen.
4. Wie jede Änderung über Issue, Branch und Pull Request, danach API deployen.

Vorhandene Profile und Kommentare prüft der Filter nicht nachträglich. Sie bleiben bis zu einer Meldung oder einer Änderung durch die Person stehen.

## Was nicht mehr nötig ist

Kein Code, keine Tests, keine Konfiguration im Repo. Ändert sich bis zum Start noch etwas an der App, läuft es wie bisher über Issue, Branch und Pull Request.
