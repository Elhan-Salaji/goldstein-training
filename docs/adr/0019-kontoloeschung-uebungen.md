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

Eine Regel für alle, die schreiben: Zuerst alle betroffenen Sync-Sperren (`app.sync_lock_key`, mehrere aufsteigend nach Schlüssel, auch die des gelöschten Kontos), erst danach Zeilensperren, Trigger und Kaskaden.

- Die Löschung betrifft das Konto selbst und alle, deren Sync-Zeilen sie ändert (`app.lock_for_account_deletion`): Kunden, betreute wie frühere, verlieren den Zuweiser ihrer Routinen. Die API ruft die Funktion über den Hook `databaseHooks.user.delete.before` als erste schreibende Anweisung der Löschtransaktion auf, vor Sitzungen, Konto und Nutzerzeile. Jeder andere Löschweg tut dasselbe selbst: `scripts/konto-loeschen.ts` über dieselbe Funktion, `app.aufraeumen` mit den Sperren der Konten eines Blocks als erster Anweisung. Ein Aufruf löscht höchstens 500 Zeilen je Art, die API ruft in eigenen Transaktionen wiederholt auf (#315); in einer Transaktion reichte die Sperrtabelle zwischen 16.000 und 20.000 Konten nicht mehr. Der Trigger ruft die Funktion noch einmal auf, stellt die Reihenfolge aber nicht her, weil die Nutzerzeile dann schon gesperrt ist.
- Wer vorhandene Zeilen ändert, ruft zuerst `lockSync` auf. Einfügungen erfüllen die Regel über den Sync-Trigger, er läuft vor der Prüfung der Fremdschlüssel. Die Zuweisung durch den Trainer holt beide Sperren vorab und prüft danach die Betreuung erneut.
- Wer ein Konto von Hand in SQL löscht, ruft die Funktion in derselben Transaktion vor dem `DELETE` auf. Sonst hält er die Nutzerzeile schon, wenn der Trigger sperrt.
- Bei 200 Kunden mit 500 Übungen dauert die Löschung 40 bis 50 ms, so lange warten deren Syncs. Die Sperren liegen in der gemeinsamen Sperrtabelle (`max_locks_per_transaction` mal Verbindungen, Vorgabe rund 6.400).
- Eine Wiederholung bei 40P01 gibt es nicht: Better Auth meldet den Datenbankfehler nur als 500. Die Person kann erneut auf Löschen tippen, dabei bleibt nichts halb.

## Konsequenzen

- Die Löschung hängt nicht davon ab, was andere mit den Übungen gemacht haben.
- Wer eine neue Tabelle mit Verweis auf `exercise` anlegt, ergänzt beide Trigger. Ohne das scheitert die Löschung wieder.
- Rückweg: `app.aufraeumen(integer)` entfernen und `app.aufraeumen()` auf den Stand aus 0031 setzen samt `GRANT` an `api`, beide Trigger und Funktionen entfernen, die Regeln auf `exercise` zurücksetzen. Spalte und Bedingungen bleiben, damit verwaiste Zeilen erhalten bleiben.
- Löschen zwei Kunden gleichzeitig ihr Konto, kann eine verwaiste Zeile ohne Verweise liegen bleiben. Die nächste Kontolöschung nimmt sie mit.
- Konto-Löschseite und Datenschutzerklärung nennen diese Ausnahme noch nicht.

## Verworfene Alternativen

- Name und Typ in die Zeilen des Kunden kopieren: `exercise_id` müsste leer sein dürfen, Statistik, Rekorde, Sync und App müssten beide Formen kennen.
- Nur `owner_id` leeren: Aktive Übungen ohne Besitzer sind globale Übungen und für alle sichtbar.
- Platzhalter-Konto als Besitzer: ein Scheinnutzer in `user`, den jede Abfrage ausnehmen müsste.
- Aufräumen in der API (`beforeDelete`): nicht in derselben Transaktion, und Löschen von Hand oder durch die nächtliche Aufgabe liefe daran vorbei.
