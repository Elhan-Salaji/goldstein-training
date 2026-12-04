# UI-Abläufe mit Maestro (iOS-Simulator)

Rauchtests für die Handy-App (#86). Braucht Maestro (`brew install mobile-dev-inc/tap/maestro`), laufende API und Mailpit, die Entwicklungs-App auf dem Simulator (`expo run:ios`) und Metro auf Port 8081.

```sh
eval "$(node scripts/testkonto.mts)"      # lokales Testkonto, nie ein echtes
export MAESTRO_CLI_NO_ANALYTICS=1
maestro test -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" maestro/anmelden.yaml
maestro test maestro/vorbereiten.yaml     # online: Übung in den Zwischenspeicher
# API stoppen (wie Flugmodus), dann:
maestro test maestro/offline-workout.yaml # Workout ohne Netz loggen und abschließen
# API wieder starten: Die App überträgt beim nächsten Sync (spätestens nach einer Minute).
maestro test maestro/native-funktionen.yaml # Mitteilung erlauben, Workout als Bild teilen
maestro test maestro/export.yaml          # Neustart mit Sitzung, Datenexport ins Teilen-Menü
maestro test maestro/abmelden.yaml        # Abmelden, nach Neustart wieder Anmeldung
```

Kennungen: Knöpfe haben `button:<Beschriftung>`, Felder `field:<Label>`. Maestro liest `id` als regulären Ausdruck, ein `+` braucht deshalb `\+`.
