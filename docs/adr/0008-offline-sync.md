# 0008: Offline-Sync mit SQLite und Outbox

**Status:** Vorgeschlagen

## Kontext

Die App muss im Studio ohne Netz funktionieren und danach synchronisieren. Workouts gehören genau einem Nutzer. Gleichzeitige Änderungen am selben Datensatz kommen selten vor (Trainer und Kunde an derselben Routine).

## Entscheidung

- Lokale Datenbank: expo-sqlite mit Drizzle, gleiches Schema wie der Server für die synchronisierten Tabellen.
- Schreiben: App schreibt lokal und legt die Änderung in eine Outbox. IDs erzeugt die App (UUIDv7).
- Push: `POST /sync/push` mit einem Stapel Änderungen, idempotent über die IDs.
- Pull: `GET /sync/pull?since=<server_seq>` liefert alle Änderungen seit dem letzten Stand inklusive Löschungen (`deleted_at`).
- Konflikte: Der zuletzt beim Server eingegangene Stand gewinnt pro Datensatz. Bei Routinen, die Trainer und Kunde bearbeiten, zeigt die App einen Hinweis.
- Web: arbeitet online über TanStack Query. Ein Repository-Interface verbirgt, ob lokal oder per API gelesen wird.

## Konsequenzen

- Kein zusätzlicher Sync-Dienst und keine Kosten.
- Wir testen den Sync mit Szenarien: Flugmodus, doppelter Push, Löschung auf Gerät A und Änderung auf Gerät B.

## Verworfen

- **PowerSync:** ausgereift und für Postgres gebaut, aber Cloud kostet ab ca. 49 $/Monat oder braucht eigenen Betrieb.
- **ElectricSQL, WatermelonDB:** zusätzliche Abhängigkeit für einen überschaubaren Anwendungsfall.
