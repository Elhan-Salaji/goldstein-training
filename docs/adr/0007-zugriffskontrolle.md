# 0007: Zugriffskontrolle mit RLS und API-Prüfung

**Status:** Vorgeschlagen

## Kontext

Rechte müssen im Backend gelten. Ein Fehler in einer Abfrage darf nicht dazu führen, dass Nutzer A Daten von Nutzer B sieht.

## Entscheidung

Zwei Ebenen:

1. **API:** Jeder Endpunkt prüft Rolle, Eigentum und Freigaben über einen zentralen Dienst `can(user, action, resource)`.
2. **Datenbank:** Row Level Security auf allen Tabellen mit Nutzerdaten. Die API öffnet jede Transaktion mit `SET LOCAL app.user_id = …`. Policies lesen den Wert über `current_setting`. Hilfsfunktionen wie `app.is_active_trainer_of(client_id)` prüfen Verknüpfung und Einwilligung.

Datenbankrollen: `migrator` (besitzt Schema, nur in CI und beim Deploy), `api` (keine Tabelleneigentümerschaft, kein `BYPASSRLS`), `backup` (nur lesen).

**Was du lernen musst:** Eine Policy ist eine Bedingung, die Postgres an jede Abfrage anhängt, z. B. `USING (user_id = current_setting('app.user_id')::uuid)`. Ohne passende Policy liefert die Tabelle keine Zeilen.

## Konsequenzen

- IDOR-Tests laufen auf beiden Ebenen in der CI.
- Hintergrundjobs ohne Nutzerkontext brauchen eine eigene, eng begrenzte Rolle.

## Verworfen

- **Nur API-Prüfung:** ein vergessenes `WHERE` reicht für ein Datenleck.
