# Go-Live: der Weg zum Start

Stand 13.12.2026. Alles im Repo ist fertig und getestet. Offen sind nur Konten, Verträge, Bestellungen und die Deploys. Die Schritte im Detail stehen in den verlinkten Runbooks. Wer was macht: **F** = Furkan, **E** = Elhan.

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

Braucht keinen Server und kann sofort laufen. Runbook: [website-live.md](website-live.md).

1. F gibt Website und Rechtstexte auf staging.goldsteinpt.de frei (offene Punkte: `apps/website/src/content/legal/README.md`).
2. E gleicht Datenschutzerklärung und Impressum mit einem Generator einer Fachkanzlei ab.
3. Sicherung in hPanel, Konfiguration für das Kontaktformular, WordPress aus dem Webroot verschieben.
4. Workflow **Website live** mit `mit_app = false`.
5. Formulare testen, LiteSpeed-Cache leeren, Sitemap in der Search Console einreichen.

## C. API-Server

Runbook: [server.md](server.md), Hintergrund in ADR 0016.

1. **Erledigt:** Debian 13 mit Elhans Schlüssel installieren, `infra/server/grundeinrichtung.sh` ausführen, Anmeldung als `elhan` und `deploy` prüfen.
2. **Erledigt:** DNS bei Hostinger: A- und AAAA-Eintrag `api` auf den Server (vorher Zone sichern).
3. `einrichten.sh` (erledigt). Offen: SMTP-Passwort, Storage Box, restic-Passwort in den Passwort-Manager.
4. **Erledigt:** GitHub-Umgebung `production-api` mit Secrets, Workflow **API deploy** (erster Deploy am 13.12.2026).
5. Übungen aus wger importieren (erledigt: 984 Übungen, 401 Bilder). Offen: Sicherung einschalten und einmal zurückspielen.
6. F registriert sich, richtet 2FA ein, E vergibt die Rollen admin und trainer.

## D. Web-App unter /app

Workflow **Website live** erneut, diesmal mit `mit_app = true`. Das bringt die Web-App unter goldsteinpt.de/app und den Menüpunkt APP.

## E. Apps in den Stores

Runbook: [app-release.md](app-release.md), Texte: [docs/store/eintraege.md](../store/eintraege.md).

1. Apps in App Store Connect und Play Console anlegen, Fragebögen und Datenschutz-Angaben ausfüllen.
2. `eas init`, erster Build mit Profil `production`, Android-Keystore sichern.
3. TestFlight und interner Test bei Google mit den Testpersonen.
4. Testkonto für die Prüfung, Screenshots, Einreichen.
5. Nach der Freigabe veröffentlichen.

## F. Nach dem Start

- Körpermaße bleiben aus, bis F entscheidet. Einschalten im Admin-Bereich unter „Funktionen“, vorher Datenschutzerklärung 4.4 und die Store-Angaben (Gesundheitsdaten) anpassen.
- Kontaktformular auf die API umstellen, sobald sie läuft: `PUBLIC_CONTACT_ENDPOINT=https://api.goldsteinpt.de/kontakt` im Workflow, `kontakt.php` löschen (siehe [website-live.md](website-live.md)).
- Vier Wochen nach dem Livegang der Website: altes WordPress mit den Formular-Anfragen löschen (mit Furkans OK, [website-live.md](website-live.md)).
- Vor Ende des Hostinger-Vertrags 2027: Umzug von Website, Mail und Domain ([umzug-hostinger.md](umzug-hostinger.md), #119).
- Monatlich: Mail der Wiederherstellungsprobe prüfen, offene Meldungen im Admin-Bereich bearbeiten.
- Jährlich: Apple-Mitgliedschaft verlängern, Rechtstexte gegen den Stand der App prüfen.

## Was nicht mehr nötig ist

Kein Code, keine Tests, keine Konfiguration im Repo. Ändert sich bis zum Start noch etwas an der App, läuft es wie bisher über Issue, Branch und Pull Request.
