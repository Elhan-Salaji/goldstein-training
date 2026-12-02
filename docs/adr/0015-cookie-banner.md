# 0015: Eigener Cookie-Banner

**Status:** Vorgeschlagen

## Kontext

Complianz verschwindet mit WordPress. Der Banner soll gleich aussehen und korrekt deutsch sein. GTranslate fällt weg, Tracking gibt es nicht.

## Entscheidung

Eigene kleine Komponente in Astro, ohne externe Skripte. Kategorien wie heute (Funktional immer aktiv, Präferenzen, Statistik, Marketing), Buttons Akzeptieren, Ablehnen, Einstellungen. Die Wahl liegt in `localStorage` mit Version, damit eine geänderte Fassung neu fragt. Ein Link im Footer öffnet die Einstellungen erneut. `/cookie-richtlinie/` bekommt einen Text, der zum tatsächlichen Stand passt.

## Konsequenzen

- Solange nur technisch nötige Speicher genutzt werden, schaltet keine Kategorie etwas frei. Der Anwalt klärt, ob der Banner dann bleiben muss (siehe Datenschutz-Hinweise).
- Kommt später ein Dienst mit Einwilligungspflicht dazu, lädt die Komponente ihn erst nach Zustimmung.

## Verworfen

- **Consent-Management-Plattform als SaaS:** Kosten, Drittanbieter-Skript.
