# Datenmodell (Entwurf)

PostgreSQL. Entwurf für Phase 2, Spaltennamen können sich bei der Umsetzung noch ändern.

## Grundregeln

- **IDs:** UUIDv7. Die App erzeugt sie offline selbst, die Zeitordnung bleibt erhalten. Übungen behalten ihre ID für immer, auch wenn Name, Bild oder Typ sich ändern. Logs verweisen nur auf die ID.
- **Sync-Spalten** an allen nutzerbezogenen Tabellen: `created_at`, `updated_at`, `deleted_at` (Soft-Delete, damit Löschungen synchronisiert werden), `server_seq` (fortlaufende Nummer aus einer Sequenz, setzt ein Trigger bei jedem Schreiben).
- **Einheiten:** Gespeichert wird metrisch (kg, m, s). Umrechnung in lb oder Meilen passiert nur in der Anzeige.
- **Zugriff:** Jede Tabelle mit Nutzerdaten hat Row Level Security. Die API setzt pro Transaktion `SET LOCAL app.user_id`. Die Rolle der API besitzt keine Tabellen und hat kein `BYPASSRLS`.

## Bereiche

### Konto und Rollen

| Tabelle                                                                                | Zweck                                                                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `user`, `session`, `account`, `verification`, `two_factor`                             | von Better Auth verwaltet                                                                         |
| `user_role(user_id, role)`                                                             | `admin`, `trainer`. „Nutzer“ ist jeder, „Kunde“ ergibt sich aus einer aktiven Trainer-Verknüpfung |
| `profile(user_id, username, display_name, bio, avatar_media_id, privacy, unit_system)` | `privacy`: `public`, `followers`, `private`                                                       |
| `consent(id, user_id, purpose, version, granted_at, revoked_at)`                       | nur anhängend. Zwecke: `terms`, `privacy`, `health_data`, `trainer_sharing`                       |

### Trainer und Kunden

| Tabelle                                                                                                  | Zweck                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trainer_client_link(id, trainer_id, client_id, status, consent_id, requested_at, decided_at, ended_at)` | Kunde stellt Anfrage (`requested`), Trainer nimmt an (`active`) oder lehnt ab (`declined`). Beide Seiten können beenden (`ended`). Mit dem Ende oder dem Widerruf der Einwilligung verliert der Trainer sofort den Zugriff |
| `trainer_feedback(id, workout_id, trainer_id, body)`                                                     | sehen nur Trainer und Kunde                                                                                                                                                                                                |

### Übungen

| Tabelle                                                                                                                              | Zweck                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `exercise(id, owner_id, source, source_ref, license, license_author, license_url, status, exercise_type, equipment_id, category_id)` | `owner_id NULL` heißt global. `source`: `wger`, `admin`, `user`. `status`: `active`, `hidden` |
| `exercise_translation(exercise_id, locale, name, instructions)`                                                                      | Deutsch zuerst, Englisch als Rückfall                                                         |
| `exercise_muscle(exercise_id, muscle_id, role)`                                                                                      | `primary`, `secondary`                                                                        |
| `exercise_media(exercise_id, media_id, kind, position)`                                                                              | Bild, GIF, Video                                                                              |
| `muscle`, `equipment`, `category`                                                                                                    | Stammdaten mit Übersetzungen                                                                  |
| `muscle_group(id, key, name_de, position)`, `muscle.group_id`                                                                        | Muskelgruppen für Filter und Statistik, jeder Muskel gehört zu genau einer (#142)             |

### Messgrößen (erweiterbar)

| Tabelle                                                               | Zweck                                                                                                                                                    |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `metric_definition(key, unit_dimension, value_type, min, max)`        | z. B. `weight_kg`, `reps`, `duration_s`, `distance_m`, `rpe`. Neue Messgröße = neue Zeile                                                                |
| `exercise_type_metric(exercise_type, metric_key, required, position)` | welcher Übungstyp welche Felder zeigt, z. B. `weight_reps`, `bodyweight_reps`, `assisted_bodyweight`, `duration`, `distance_duration`, `weight_distance` |

Satzwerte liegen in `metrics jsonb`. Die API prüft sie gegen den Übungstyp. Generierte Spalten `weight_kg`, `reps`, `duration_s`, `distance_m` machen die häufigen Werte indizierbar.

### Routinen

| Tabelle                                                                                        | Zweck                                                                   |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `routine_folder(id, owner_id, name, position)`                                                 |                                                                         |
| `routine(id, owner_id, folder_id, name, notes, assigned_by_trainer_id, source_routine_id)`     | Trainer weist eine Kopie zu, `source_routine_id` zeigt auf das Original |
| `routine_exercise(id, routine_id, exercise_id, position, superset_group, rest_seconds, notes)` | gleiche `superset_group` = Supersatz                                    |
| `routine_set(id, routine_exercise_id, position, set_type, target_metrics)`                     | Zielwerte                                                               |

### Workouts

| Tabelle                                                                                        | Zweck                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `workout(id, user_id, routine_id, name, started_at, ended_at, notes, visibility)`              |                                                   |
| `workout_exercise(id, workout_id, exercise_id, position, superset_group, rest_seconds, notes)` |                                                   |
| `workout_set(id, workout_exercise_id, position, set_type, metrics, completed_at)`              | `set_type`: `warmup`, `normal`, `drop`, `failure` |

„Werte vom letzten Mal“ liefert eine Abfrage auf den letzten abgeschlossenen `workout_exercise` derselben Übung.

### Rekorde und Meilensteine

| Tabelle                                                                                                          | Zweck                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `personal_record(id, user_id, exercise_id, type, value, workout_set_id, workout_id, achieved_at, superseded_at)` | `type`: `heaviest_weight`, `best_e1rm`, `most_reps`, `best_set_volume`, `best_workout_volume`. Abgeleitet, jederzeit aus den Sätzen neu berechenbar. Aufwärmsätze zählen nicht                                                      |
| `milestone_definition(id, key, name, description, icon_media_id, rule, active)`                                  | `rule` ist JSON, z. B. `{"metric":"workout_count","threshold":100}`, `{"metric":"streak_weeks","threshold":4}`, `{"metric":"total_volume_kg","threshold":100000}`, `{"metric":"exercise_max_reps","exercise_id":"…","threshold":1}` |
| `user_milestone(user_id, milestone_id, achieved_at, workout_id)`                                                 |                                                                                                                                                                                                                                     |

Der Admin legt neue Meilensteine in der Oberfläche an. Neue Regeltypen (`metric`) brauchen Code im Paket `@gt/domain`, neue Schwellen, Übungen und Texte nicht.

### Körperdaten (Gesundheitsdaten)

| Tabelle                                                         | Zweck                                                                                                                                                                      |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `body_measurement(id, user_id, measured_at, metric_key, value)` | Schreiben nur mit aktiver Einwilligung `health_data`. Nie im Feed. Trainer liest nur mit `trainer_sharing` und aktiver Verknüpfung. Konto löschen entfernt die Zeilen hart |

### Community

| Tabelle                                                                                   | Zweck                                             |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `follow(follower_id, followee_id, status)`                                                | `pending` bei privaten Profilen, sonst `accepted` |
| `block(blocker_id, blocked_id)`                                                           | blendet beidseitig aus                            |
| `workout_like(workout_id, user_id)`                                                       |                                                   |
| `workout_comment(id, workout_id, author_id, body, moderation_status)`                     |                                                   |
| `report(id, reporter_id, target_type, target_id, reason, status, handled_by, handled_at)` | Moderation in der Admin-Ansicht                   |

### Betrieb

| Tabelle                                                                                                                                    | Zweck                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| `feature_flag(key, enabled, rules, description, updated_by)`                                                                               | `rules` erlaubt später Freischaltung nach Rolle oder Nutzergruppe |
| `media(id, owner_id, kind, storage_key, mime, bytes, width, height, sha256, visibility, status)`                                           | Dateien liegen außerhalb der Datenbank                            |
| `audit_log(id, at, actor_id, action, target_type, target_id, ip_hash, meta)`                                                               | Die API-Rolle darf nur `INSERT`. Keine Gesundheitsdaten im `meta` |
| `blog_post(id, slug, title, excerpt, body, cover_media_id, status, published_at, seo_title, seo_description)`, `blog_category`, `blog_tag` | Slugs der heutigen URLs bleiben                                   |

Für ein späteres Bezahlmodell kommen `plan` und `entitlement` dazu. Der Dienst `can(user, feature)` prüft heute Rolle und Feature-Flag und kann dann auch Entitlements auswerten, ohne dass sich Aufrufer ändern.

## Beziehungen (Kern)

```mermaid
erDiagram
    USER ||--|| PROFILE : hat
    USER ||--o{ USER_ROLE : hat
    USER ||--o{ CONSENT : erteilt
    USER ||--o{ TRAINER_CLIENT_LINK : "ist Kunde"
    USER ||--o{ TRAINER_CLIENT_LINK : "ist Trainer"
    USER ||--o{ EXERCISE : "legt eigene an"
    EXERCISE ||--o{ EXERCISE_TRANSLATION : hat
    EXERCISE ||--o{ EXERCISE_MUSCLE : trainiert
    EXERCISE ||--o{ EXERCISE_MEDIA : zeigt
    USER ||--o{ ROUTINE_FOLDER : besitzt
    ROUTINE_FOLDER ||--o{ ROUTINE : enthält
    ROUTINE ||--o{ ROUTINE_EXERCISE : enthält
    ROUTINE_EXERCISE ||--o{ ROUTINE_SET : plant
    USER ||--o{ WORKOUT : loggt
    WORKOUT ||--o{ WORKOUT_EXERCISE : enthält
    WORKOUT_EXERCISE }o--|| EXERCISE : verweist
    WORKOUT_EXERCISE ||--o{ WORKOUT_SET : enthält
    WORKOUT_SET ||--o{ PERSONAL_RECORD : begründet
    USER ||--o{ USER_MILESTONE : erreicht
    MILESTONE_DEFINITION ||--o{ USER_MILESTONE : vergibt
    USER ||--o{ BODY_MEASUREMENT : misst
    WORKOUT ||--o{ WORKOUT_COMMENT : bekommt
    WORKOUT ||--o{ TRAINER_FEEDBACK : bekommt
    USER ||--o{ FOLLOW : folgt
```

## Zugriffsregeln (Auszug)

| Tabelle                                | Lesen                                                                                                                            | Schreiben                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `workout` und Kinder                   | Eigentümer; Follower bzw. alle je nach `privacy`/`visibility`, außer bei Block; Trainer mit aktiver Verknüpfung und Einwilligung | nur Eigentümer                                |
| `exercise`                             | global aktive für alle angemeldeten; eigene nur Eigentümer; versteckte nur Admin                                                 | global: Admin; eigene: Eigentümer             |
| `body_measurement`                     | Eigentümer; Trainer mit `trainer_sharing`                                                                                        | Eigentümer mit `health_data`                  |
| `routine`                              | Eigentümer; zuweisender Trainer                                                                                                  | Eigentümer; Trainer bei zugewiesenen Routinen |
| `milestone_definition`, `feature_flag` | alle angemeldeten (nur aktive)                                                                                                   | Admin mit 2FA-Session                         |
| `audit_log`                            | Admin                                                                                                                            | API-Rolle nur `INSERT`                        |

Phase 2 beweist jede Regel mit Tests: Nutzer A versucht, Daten von Nutzer B zu lesen, zu ändern und zu löschen, über die API und direkt in SQL unter der API-Rolle.
