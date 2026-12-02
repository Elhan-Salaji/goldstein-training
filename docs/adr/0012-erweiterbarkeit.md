# 0012: Erweiterbarkeit über Messgrößen und Feature-Flags

**Status:** Vorgeschlagen

## Kontext

Neue Übungstypen, Funktionen und später ein Bezahlmodell sollen ohne Umbau dazukommen.

## Entscheidung

- **Messgrößen als Daten:** `metric_definition` und `exercise_type_metric` legen fest, welche Felder ein Satz hat. Eine neue Messgröße (z. B. Höhenmeter) braucht einen Eintrag und eine Übersetzung, keine Migration.
- **Feature-Module:** API und App sind nach Funktionen geschnitten (`workouts`, `routines`, `records`, `social`, `trainer`, `admin`, `blog`). Ein Modul bringt Routen, Schema, Policies und Tests mit.
- **Feature-Flags:** Tabelle `feature_flag`, schaltbar in der Admin-Ansicht, gecacht in API und App. Unfertige Funktionen liegen hinter Flags.
- **Berechtigungen zentral:** `can(user, feature)` prüft Rolle und Flag. Für ein Bezahlmodell kommt später die Prüfung von Entitlements dazu.

## Konsequenzen

- Statistiken und Rekorde müssen mit unbekannten Messgrößen umgehen können. Rekorde gelten zunächst für Gewicht, Wiederholungen, Dauer und Distanz.
- Flags brauchen Aufräumen: Jedes Flag bekommt ein Ablaufdatum im Code-Kommentar.

## Verworfen

- **Feste Spalten pro Messgröße:** jede neue Größe eine Migration.
- **Externer Flag-Dienst:** Kosten und Drittanbieter.
