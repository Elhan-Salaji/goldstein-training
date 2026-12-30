# 0020: Unsichtbare Übungen in eigenen Daten

Status: Vorgeschlagen, 30.12.2026

## Kontext

Routinen und Workouts können Übungen enthalten, die ihr Besitzer nicht lesen darf: die eigene Übung eines Trainers, eine verwaiste (ADR 0019), eine gelöschte oder ausgeblendete. Ohne Namen, Typ und Muskeln zeigt die App „Übung“, nimmt `weight_reps` an und verliert Workouts im Sync; die Muskel-Auswertung lässt Sätze weg; das Speichern einer Routine scheitert.

## Entscheidung

- `GET /exercises?ids=` liefert solche Übungen aus eigenen Routinen und Workouts mit: Name, Typ, Muskeln, `status: "hidden"`, `own: false`, sonst leer. Nur beim reinen Abruf nach IDs (ohne Suche, Filter, `scope`, `offset`). Unbekannte und fremde IDs fehlen beide, die Antwort bleibt 200.
- Die Muskel-Auswertung zählt sie mit. Die Zuordnung bleibt laut ADR 0019 erhalten, und ein Satz bleibt ein Satz.
- Beim Speichern einer Routine bleibt zulässig, was schon in ihr steht. Neu hinzufügen kann der Trainer nur, was er selbst sieht. Eine Routine ändert weiterhin nur, wer sie zugewiesen hat.
- `GET /exercises/:id` bleibt 404. Das Detail besteht aus Anleitung und Bildern, die nicht geteilt werden; Name und Typ stehen in Routine, Workout und im Abruf nach IDs.

## Offen

Ein früherer Trainer kann durch Umbenennen ändern, was der Kunde liest. Namen beim Zuweisen festzuhalten braucht eigene Spalten oder eine Tabelle je Kunde, Anpassungen an allen Namensabfragen und eine Befüllung der Bestandsdaten. Das ist ein eigenes Ticket.

## Verworfene Alternativen

- Namen und Typ im Sync-Pull mitschicken: neuer Teil im Vertrag und im Speicher der App. Den Abruf nach IDs nutzt sie schon.
- Leseregel auf `exercise` öffnen: Die Übung stünde in Suche und Liste, samt Anleitung und Bildern.
