# Phase 0: Analyse und Entwurf

Stand: 02.12.2026. Grundlage sind die öffentlich abrufbaren Seiten, Stylesheets, Sitemaps und die WordPress-REST-API von goldsteinpt.de. Am WordPress wurde nichts verändert.

| Dokument                                           | Inhalt                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| [live-analyse.md](live-analyse.md)                 | Design-Tokens, Seiten, Formulare, SEO, URL-Inventar, Abweichungsliste           |
| [exporte.md](exporte.md)                           | Was aus WordPress und Hostinger noch gebraucht wird                             |
| [kosten.md](kosten.md)                             | Laufende Kosten bei 100, 1.000 und 10.000 Nutzern, Betrieb von Dependency-Track |
| [datenmodell.md](datenmodell.md)                   | Tabellen, Beziehungen, Zugriffsregeln                                           |
| [bedrohungsmodell.md](bedrohungsmodell.md)         | STRIDE-Analyse mit Gegenmaßnahmen                                               |
| [datenschutz-hinweise.md](datenschutz-hinweise.md) | Punkte für die rechtliche Prüfung                                               |
| [../adr/](../adr/)                                 | Architekturentscheidungen 0001 bis 0015, Status „Vorgeschlagen“                 |

## Entscheidungen aus den Rückfragen

| Thema                 | Entscheidung                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| App-Name              | Goldstein Training, Bundle-ID-Vorschlag `de.goldsteinpt.training`                                          |
| Sprachen              | V1 Deutsch. Alle Texte liegen in i18n-Dateien, Englisch und Türkisch kommen später ohne Umbau dazu         |
| Farbmodus             | Nur dunkel wie die Website. Tokens sind semantisch benannt, ein heller Modus lässt sich nachrüsten         |
| Kunde und Trainer     | Der Kunde schickt eine Anfrage, der Trainer bestätigt. Die Datenfreigabe erteilt der Kunde mit der Anfrage |
| Trainer               | Datenmodell kennt mehrere Trainer, die Oberfläche zeigt in V1 nur Furkan                                   |
| Fehler der Live-Seite | Werden korrigiert. Jede Korrektur steht in der Abweichungsliste und braucht eine Freigabe                  |
| Hosting               | Website und Web-App statisch auf Hostinger Premium, Backend auf einem eigenen Hetzner-Server               |
| Repository            | Öffentlich auf GitHub. Furkan muss zustimmen, dass der Code sichtbar ist                                   |
| Wartung               | Elhan, später Übergabe an eine zweite Person. Runbooks und Betriebsdoku entstehen von Anfang an            |
| Menüpunkt             | APP, verlinkt auf `/app`. Abgemeldete Besucher sehen dort den Login                                        |
