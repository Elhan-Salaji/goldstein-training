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

## Umsetzung der API (04.12.2026, #82)

- **Einheiten statt Zeilen:** Push und Pull arbeiten mit ganzen Ordnern, Routinen und Workouts (mit Übungen und Sätzen), in derselben Form wie die REST-Routen. So gelten dieselben Prüfungen (Messgrößen je Übungstyp, Eigentum, ein laufendes Workout), und die App muss keine Teilzeilen zusammensetzen.
- **Idempotent:** Ein `put` mit der ID der App legt an oder ersetzt. Derselbe Push zweimal ergibt denselben Stand.
- **Löschen gewinnt:** Eine gelöschte Einheit bleibt gelöscht, ein späterer `put` bekommt `deleted` zurück und die App verwirft ihre Fassung. Das schützt vor wieder auftauchenden Workouts, wenn ein zweites Gerät lange offline war.
- **Kein Überspringen beim Pull:** `server_seq` entsteht beim Schreiben, sichtbar wird die Zeile erst beim Commit. Der Sync-Trigger nimmt deshalb eine Transaktionssperre pro Besitzer (`pg_advisory_xact_lock`), und der Pull wartet auf dieselbe Sperre, bevor er liest (Migration 0021). Gleichzeitige Schreibvorgänge desselben Nutzers laufen dadurch nacheinander. Bei einer Person mit wenigen Geräten fällt das nicht ins Gewicht.
- **Abschließen über den Sync:** Kommt ein Workout mit `endedAt` an, entstehen Rekorde und Meilensteine wie bei `POST /workouts/:id/finish`.
