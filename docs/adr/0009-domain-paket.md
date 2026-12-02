# 0009: Geschäftslogik als geteiltes Paket

**Status:** Vorgeschlagen

## Kontext

Rekorde sollen beim Loggen sofort erscheinen, auch offline. Gleichzeitig muss der Server verbindlich entscheiden, was ein Rekord ist und welcher Meilenstein erreicht wurde.

## Entscheidung

Paket `@gt/domain` mit reinen Funktionen ohne Ein- und Ausgabe:

- geschätztes 1RM (Epley als Standard, Brzycki als Option, nur bis 12 Wiederholungen aussagekräftig)
- Volumen pro Satz und Workout, Aufwärmsätze ausgenommen
- Rekorderkennung für die fünf Rekordarten
- Trainingsserien (Wochen in Folge mit mindestens einem Workout)
- Auswertung der Meilenstein-Regeln
- Einheitenumrechnung

Die App ruft die Funktionen lokal auf, die API beim Abschließen eines Workouts und bei Änderungen an alten Workouts.

## Konsequenzen

- Eine Implementierung, Tests mit Vitest, Ziel 100 % Zweigabdeckung für dieses Paket.
- Edge Cases als Testfälle: Gleichstand, gelöschtes Workout, das einen Rekord hielt, Einheitenwechsel, Drop-Sätze.

## Verworfen

- **Logik in SQL-Funktionen:** zweite Sprache, schwer testbar, nicht offline nutzbar.
