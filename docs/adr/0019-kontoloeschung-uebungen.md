# 0019: Kontolöschung und eigene Übungen, die andere benutzen

Status: Vorgeschlagen, 30.12.2026

## Kontext

Das eigene Konto muss sich immer löschen lassen (Art. 17 DSGVO, Vorgabe von Apple und Google). Eigene Übungen hängen per `ON DELETE CASCADE` am Konto, Routinen, Workouts und Rekorde verweisen ohne Kaskade auf die Übung. Hat ein Trainer eine eigene Übung in die Routine eines Kunden gelegt, scheiterte seine Löschung mit 500 (23503). Dasselbe gilt, wenn ein Admin fremde Übungen verwendet.

## Entscheidung

- Eigene Übungen, auf die Zeilen anderer zeigen, bleiben als verwaiste Übung zurück: `owner_id` leer, `orphaned_at` gesetzt, `status = 'hidden'`, `deleted_at` gesetzt. Alle anderen löscht die Kaskade.
- Von der Übung bleiben Name, Typ, Kategorie, Muskeln und Geräte. Anleitung, Bilder, Favoriten und Lizenzangaben werden entfernt.
- Keine Regel auf `exercise` zeigt die Zeile, auch nicht für Admins. Kunden sehen Name und Typ über `app.shared_exercise_labels` und `app.own_exercise_types`.
- Ein Trigger auf `user` erledigt das in der Transaktion der Löschung, für jeden Löschweg. Ein zweiter entfernt verwaiste Zeilen, sobald niemand mehr auf sie zeigt.
- Der Name ist frei getippt und könnte einen Personenbezug enthalten. Er bleibt trotzdem: Die Kunden haben ihn schon in ihrem Verlauf, sonst sieht ihn niemand, und ändern lässt er sich nicht mehr. Auf Bitte entfernt ihn der Betreiber von Hand.

Gelöschte Zeilen (`deleted_at`) zählen für `app.own_exercise_types`, damit sich der Verlauf nach Änderungen speichern lässt. Die Statistik (`canAccessExercise`) zählt nur lebende Zeilen und antwortet sonst mit 404.

## Sperrreihenfolge

Eine Regel für alle, die schreiben: erst die Kontozeile, dann die Sync-Sperre des Nutzers (bei mehreren in aufsteigender Reihenfolge), dann Datenzeilen.

- `app.lock_user` macht beides: `FOR KEY SHARE` auf das Konto, dann die Sync-Sperre. Der Sync-Trigger ruft sie je Zeile auf, die API (`lockSync`) vor jeder Änderung vorhandener Zeilen.
- Die Löschung hält ihr Konto schon mit `FOR UPDATE`, bevor ein Trigger läuft. Darum beginnt die Regel bei der Kontozeile: Sync, Workout-Start oder Zuweisung der gelöschten Person warten dort, statt sich zu verklemmen.
- Danach nimmt der Trigger die Sperren der Person und aller Kunden, deren Routinen den Zuweiser verlieren. Bei 200 Kunden mit 500 Übungen dauert die Löschung 40 bis 50 ms, so lange warten deren Syncs. Die Sperren liegen in der gemeinsamen Sperrtabelle (`max_locks_per_transaction` mal Verbindungen, Vorgabe rund 6.400).
- Preis: Der Sync-Trigger braucht je Zeile rund 20 statt 3 Mikrosekunden.
- Eine Wiederholung bei 40P01 in der API gibt es nicht: Better Auth führt die Löschung aus und meldet den Datenbankfehler nur als 500, sie ließe sich nur durch Nachbauen der Anfrage wiederholen. Die Person kann erneut auf Löschen tippen, dabei bleibt nichts halb.

## Konsequenzen

- Die Löschung hängt nicht davon ab, was andere mit den Übungen gemacht haben.
- Wer eine neue Tabelle mit Verweis auf `exercise` anlegt, ergänzt beide Trigger. Ohne das scheitert die Löschung wieder.
- Rückweg: beide Trigger und Funktionen entfernen, die Regeln auf `exercise` zurücksetzen. Spalte und Bedingungen bleiben, damit verwaiste Zeilen erhalten bleiben.
- Löschen zwei Kunden gleichzeitig ihr Konto, kann eine verwaiste Zeile ohne Verweise liegen bleiben. Die nächste Kontolöschung nimmt sie mit.
- Konto-Löschseite und Datenschutzerklärung nennen diese Ausnahme noch nicht.

## Verworfene Alternativen

- Name und Typ in die Zeilen des Kunden kopieren: `exercise_id` müsste leer sein dürfen, Statistik, Rekorde, Sync und App müssten beide Formen kennen.
- Nur `owner_id` leeren: Aktive Übungen ohne Besitzer sind globale Übungen und für alle sichtbar.
- Platzhalter-Konto als Besitzer: ein Scheinnutzer in `user`, den jede Abfrage ausnehmen müsste.
- Aufräumen in der API (`beforeDelete`): nicht in derselben Transaktion, und Löschen von Hand oder durch die nächtliche Aufgabe liefe daran vorbei.
