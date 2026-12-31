# 0018: Wortfilter und Mail zu Meldungen

Status: Vorgeschlagen, 30.12.2026

## Kontext

Apple (Richtlinie 1.2) verlangt für Nutzerinhalte ein Filtern anstößiger Inhalte und eine zeitnahe Reaktion auf Meldungen. Melden, Blockieren und Sperren gab es, einen Filter und einen Hinweis an den Betreiber nicht. Veröffentlicht werden Nutzername, Anzeigename, Profiltext, Kommentare, Workout-Titel und Übungsnamen. Workouts und Übungen entstehen offline und kommen per Sync (ADR 0008).

## Entscheidung

- Eine eigene Wortliste (Deutsch, Englisch, Türkisch) und ein Abgleich an Wortgrenzen in der API, ohne Abhängigkeit und ohne externen Dienst.
- Profil und Kommentare werden beim Schreiben abgelehnt. Workout-Titel und Übungsnamen werden unverändert gespeichert und erst bei der Ausgabe in der Community durch `***` ersetzt.
- Neue Meldungen gehen per Mail an `CONTACT_TO`, höchstens eine Mail je Stunde, dazwischen gesammelt. Der Zähler liegt im Speicher der API.

- Der Autor erfährt, was ersetzt wird: `filtered` (Titel, Übungs-IDs) in den eigenen Community-Antworten und beim Ändern der Sichtbarkeit, ohne zusätzliche Anfrage und ohne Änderung am Sync (Art. 17 DSA).
- Zum Meldegrund kommt „Rechtswidriger Inhalt“ und eine freiwillige Begründung in der neuen Spalte `report.details` (Art. 16 DSA). Sie steht getrennt vom Grund, weil die App den Grund als Begründung für die betroffene Person vorschlägt. Der Wortfilter prüft sie nicht, sie steht nie in der Mail. Die Antwort mit `id` und `receivedAt` ist die Eingangsbestätigung. Eine zweite Meldung zur offenen ergänzt sie mit Zeitpunkt (angehängt, damit nichts verloren geht); dafür darf die meldende Person `reason` und `details` ihrer offenen Meldung ändern.

## Konsequenzen

- Ein abgelehntes Wort hält nie den Sync auf. Die Liste lässt sich ändern und wirkt auf alte Titel sofort, auf alte Profile und Kommentare nicht.
- Eine Liste erkennt keine Zusammenhänge und lässt sich umgehen (andere Schriften, Umschreibungen). Melden und Blockieren bleiben nötig.
- Beim Herunterfahren geht Gesammeltes sofort raus, bei einem Absturz geht nur der Hinweis verloren, die Meldung steht in der Datenbank. Bei mehreren API-Instanzen gäbe es ein Fenster je Instanz.

## Grenzen des Filters

Bewusst nicht erkannt werden Leerzeichen mitten im Wort („Ar sch loch“), Sternchen und andere ersetzte Buchstaben („Arschl*ch“), angehängte Wörter und neue Zusammensetzungen, rein kyrillisch oder griechisch geschriebene Umgehungen sowie Nachnamen und Vereinskürzel, die wie Schimpfwörter lauten („Fick“, „Wank“, „FCK“). Jede strengere Regel träfe harmlose Wörter. Dafür gibt es Melden und Sperren.

Vor dem Abgleich werden Folgen gleicher Zeichen auf drei gekürzt, damit die Laufzeit linear bleibt.

## Verworfene Alternativen

- Externer Moderationsdienst: neuer Auftragsverarbeiter, Inhalte verlassen den Server, Kosten.
- Fremde Wortliste oder Bibliothek: Lizenz oft unklar, viele Falschtreffer, neue Abhängigkeit.
- Ablehnen beim Speichern auch für Workouts: Der Offline-Sync bliebe an der Änderung hängen.
- Gebündelte Mail über eine Tabelle: braucht eine Schemaänderung, der Nutzen ist bei einer Instanz gering.
