# 0015: Eigener Cookie-Banner

**Status:** Ersetzt (24.12.2026)

## Neue Entscheidung (24.12.2026)

Die Website hat keinen Cookie-Banner mehr, der Speicherwert `gt-consent` entfällt. Grund: Die Website setzt keine Cookies, nutzt keinen Web-Speicher und lädt nichts von Dritten, von einer Zustimmung hängt also nichts ab. Gespeichert würde nur die Antwort auf den Banner selbst. Kommt ein Dienst mit Einwilligungspflicht dazu, braucht es vorher eine neue Entscheidung. Der folgende Text beschreibt den früheren Stand.

## Kontext

Complianz verschwindet mit WordPress. Der Banner soll gleich aussehen und korrekt deutsch sein. GTranslate fällt weg, Tracking gibt es nicht.

## Entscheidung

Eigene kleine Komponente in Astro, ohne externe Skripte. Kategorien wie heute (Funktional immer aktiv, Präferenzen, Statistik, Marketing), Buttons Akzeptieren, Ablehnen, Einstellungen. Die Wahl liegt in `localStorage` mit Version, damit eine geänderte Fassung neu fragt. Ein Link im Footer öffnet die Einstellungen erneut. `/cookie-richtlinie/` bekommt einen Text, der zum tatsächlichen Stand passt.

## Konsequenzen

- Solange nur technisch nötige Speicher genutzt werden, schaltet keine Kategorie etwas frei. Der Anwalt klärt, ob der Banner dann bleiben muss (siehe Datenschutz-Hinweise).
- Kommt später ein Dienst mit Einwilligungspflicht dazu, lädt die Komponente ihn erst nach Zustimmung.

## Verworfen

- **Consent-Management-Plattform als SaaS:** Kosten, Drittanbieter-Skript.
