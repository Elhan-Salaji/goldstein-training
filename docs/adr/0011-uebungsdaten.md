# 0011: Übungsdaten aus wger

**Status:** Vorgeschlagen

## Kontext

Startbestand aus einer offenen Datenbank, Lizenz geprüft, Quellenangabe dokumentiert. Die App ist deutschsprachig.

## Lizenzprüfung (02.12.2026)

| Quelle                     | Lizenz                                                                                                                          | Umfang                                                             | Bewertung                                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| wger (wger.de)             | Code AGPL-3.0, Übungsdaten pro Eintrag CC-BY-SA 4.0, Bilder pro Bild eigene Lizenz mit Autor (CC-BY-SA 3.0/4.0, CC-BY 4.0, CC0) | 979 Übungen, 638 mit deutscher Übersetzung, 395 Bilder, 176 Videos | geeignet, Lizenzdaten maschinenlesbar über die API                                                                                                                   |
| free-exercise-db (yuhonas) | Unlicense                                                                                                                       | über 800 Übungen, je 2 Bilder, nur Englisch                        | Herkunft der Bilder ungeklärt: Der Datensatz basiert auf wrkout/exercises.json, dessen Anbieter einen kommerziellen Bilddatensatz verkauft. Kein Import ohne Klärung |

Die AGPL betrifft nur den Code von wger. Wir nutzen ausschließlich die Daten über die API.

## Entscheidung

Import aus wger mit einem Werkzeug unter `tools/wger-import`:

- pro Übung und Bild `source = wger`, `source_ref`, Lizenz, Autor und Link speichern
- Übungsdetail zeigt die Quellenangabe, eine Seite „Quellen und Lizenzen“ listet alle Autoren
- Übungen ohne deutsche Übersetzung zeigen den englischen Text, der Admin übersetzt nach und nach
- Bilder und Videos lädt das Werkzeug einmal herunter und speichert sie selbst, kein Hotlinking

## Konsequenzen

- Geänderte oder übersetzte wger-Texte bleiben CC-BY-SA (Weitergabe unter gleichen Bedingungen). Eigene Übungen des Admins und der Nutzer fallen nicht darunter.
- Bei Updates in wger hilft `source_ref`, Änderungen gezielt zu übernehmen.
- Etwa 40 % der Übungen haben kein Bild. Der Admin ergänzt eigene Bilder.

## Verworfen

- **free-exercise-db:** ungeklärte Bildrechte.
- **Kommerzielle Datensätze:** Kosten.
