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
maestro test maestro/uebung-erstellen.yaml # eigene Übung mit Muskeln anlegen, prüfen, löschen
maestro test maestro/monatsueberblick.yaml # Monatsüberblick im Verlauf, einen Monat zurück
maestro test maestro/pausentimer-android.yaml # nur Android: Hinweis „Pünktlich erinnern“ im Pausentimer
maestro test maestro/abmelden.yaml        # Abmelden, nach Neustart wieder Anmeldung
```

Android: Mit `--device emulator-5554` und `-e DEV_LINK='goldsteintraining://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081'` laufen dieselben Abläufe. Der Emulator erreicht den Rechner unter 10.0.2.2, die App nutzt das in der Entwicklung von selbst. `adb reverse` ist nicht nötig, Maestro startet den ADB-Server ohnehin neu.

Jeder Ablauf startet die App selbst und wartet auf die Startseite (`teile/start.yaml`), er hängt also nicht davon ab, wo der vorige aufgehört hat. Die Reihenfolge oben zählt trotzdem für die Daten: `vorbereiten` legt die Übung in den Zwischenspeicher, die der Offline-Ablauf braucht. Liegt von einem abgebrochenen Lauf noch ein offenes Workout vor, setzen die Abläufe es fort. Dann das Workout zuerst in der App verwerfen.

## Release-Build auf dem Android-Emulator

Prüft die App so, wie sie in den Store geht: JavaScript im APK, kein Metro (#122).

```sh
CI=1 pnpm exec expo prebuild --platform android --clean
# Nur lokal (android/ ist nicht eingecheckt): HTTP zur lokalen API erlauben.
sed -i '' 's/<application /<application android:usesCleartextTraffic="true" /' android/app/src/main/AndroidManifest.xml
(cd android && EXPO_PUBLIC_API_URL=http://10.0.2.2:3000 ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a)
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

Die Abläufe dann mit `-e RELEASE=1` starten, dann öffnen sie keinen Link zum Metro-Server. Der Release-Build schickt bei der Anmeldung Links auf `https://goldsteinpt.de` mit, die lokale API muss diese Herkunft kennen: in `apps/api` mit `WEB_ORIGINS=<Wert aus .env>,https://goldsteinpt.de pnpm dev` starten. Auf dem Server steht sie ohnehin.

Für `pausentimer-android.yaml` das Recht vorher zurücksetzen: `adb shell appops set --uid de.goldsteinpt.training SCHEDULE_EXACT_ALARM default`. Ab Android 14 haben neue Apps es nicht. Ohne kommt „Pause vorbei“ im Hintergrund bis zu drei Viertel der Pause zu spät (bei 120 Sekunden gemessen: 90 Sekunden), mit dem Recht pünktlich.

Berechtigungen des fertigen APK zeigt `aapt dump permissions app-release.apk` (aus den Android-Build-Tools). Stand 1.0.0: Internet, Netzwerkstatus, Vibration, Wach-Halten, Start nach Neustart (geplante Mitteilungen), Mitteilungen, „Wecker & Erinnerungen“ und die Badge-Rechte einiger Launcher aus expo-notifications. Kein Speicher, keine Kamera, kein Standort, kein Push.

## Release-Build auf dem iOS-Simulator

Wie unter Android, aber ohne Anpassung: HTTP zur lokalen API erlaubt iOS über `NSAllowsLocalNetworking` (#137).

```sh
CI=1 pnpm exec expo prebuild --platform ios --clean
cd ios && EXPO_PUBLIC_API_URL=http://localhost:3000 xcodebuild -workspace GoldsteinTraining.xcworkspace \
  -scheme GoldsteinTraining -configuration Release -sdk iphonesimulator \
  -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath build/release build
xcrun simctl install booted build/release/Build/Products/Release-iphonesimulator/GoldsteinTraining.app
```

Abläufe mit `-e RELEASE=1` und `--device <Simulator-ID>`. Im Release-Build gibt es keinen Dev-Client. Ein Link mit eigenem Schema löst unter iOS die Systemfrage „In … öffnen?“ aus, die Maestro nicht beantworten kann, deshalb der Schalter. Bleibt eine Frage nach Mitteilungen unbeantwortet, zeigt iOS sie beim nächsten Start wieder, auch nach einer Neuinstallation. Dann mit einem frischen Testgerät weitermachen: `xcrun simctl create gt-test "iPhone 17"`, nach dem Test `xcrun simctl delete gt-test`.

Kennungen: Knöpfe haben `button:<Beschriftung>`, Felder `field:<Label>`. Maestro liest `id` als regulären Ausdruck, ein `+` braucht deshalb `\+`.
