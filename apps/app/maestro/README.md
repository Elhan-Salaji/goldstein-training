# UI-Abläufe mit Maestro (iOS-Simulator)

Rauchtests für die Handy-App (#86) auf dem iOS-Simulator und dem Android-Emulator. Braucht Maestro (`brew install mobile-dev-inc/tap/maestro`), laufende API und Mailpit, die Entwicklungs-App (`expo run:ios` bzw. `expo run:android`) und Metro auf Port 8081.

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
maestro test -e TRAINER_EMAIL=… maestro/mein-trainer.yaml # Trainer anfragen und zurückziehen (lokales Trainerkonto)
maestro test maestro/routinen-ordner.yaml # Ordner anlegen, verschieben, kopieren, löschen
maestro test maestro/abmelden.yaml        # Abmelden, nach Neustart wieder Anmeldung
```

Android: Mit `--device emulator-5554` und `-e DEV_LINK='goldsteintraining://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081'` laufen dieselben Abläufe. Der Emulator erreicht den Rechner unter 10.0.2.2, die App nutzt das in der Entwicklung von selbst. `adb reverse` ist nicht nötig, Maestro startet den ADB-Server ohnehin neu.

Kennungen: Knöpfe haben `button:<Beschriftung>`, Felder `field:<Label>`. Maestro liest `id` als regulären Ausdruck, ein `+` braucht deshalb `\+`.
