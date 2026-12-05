# App in die Stores bringen

iOS und Android entstehen mit EAS Build von Expo aus `apps/app` (#111). Texte und Datenschutz-Angaben für beide Stores stehen in [docs/store/eintraege.md](../store/eintraege.md).

Voraussetzungen: api.goldsteinpt.de läuft ([server.md](server.md)), die Rechtstexte sind live, Furkans Apple- und Google-Konten sind bestätigt.

## Was schon im Repo steht

| Was                          | Wo                                                                                                                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App-Name, Bundle-ID, Version | `apps/app/app.json` (`de.goldsteinpt.training`, Version 1.0.0)                                                                                             |
| Build-Profile                | `apps/app/eas.json`: `vorschau` (interne Tests), `production` (Stores)                                                                                     |
| API-Adresse im Build         | `EXPO_PUBLIC_API_URL=https://api.goldsteinpt.de` in beiden Profilen                                                                                        |
| iOS-Privacy-Manifest         | `app.json` → `ios.privacyManifests`, kein Tracking                                                                                                         |
| Android-Berechtigungen       | `app.json` → `android.blockedPermissions` (keine Biometrie, kein Push, kein Speicher), `android.permissions` („Wecker & Erinnerungen“ für den Pausentimer) |
| Konto löschen im Web         | https://goldsteinpt.de/konto-loeschen/, Skript `konto-loeschen`                                                                                            |

Build-Nummern zählt EAS selbst hoch (`appVersionSource: remote`). Für ein Update nur `version` in `app.json` erhöhen.

## Einmalig

### Expo

1. Kostenloses Konto auf expo.dev anlegen. Besser als Organisation „goldstein-training“, in die Furkan und Elhan eingeladen werden.
2. In `apps/app`: `pnpm dlx eas-cli@latest login`, dann `pnpm dlx eas-cli@latest init`. Das trägt `extra.eas.projectId` und `owner` in `app.json` ein. Änderung per PR einchecken.

### Apple

1. App Store Connect → Apps → „+“ → Neue App: Plattform iOS, Name „Goldstein Training“, Sprache Deutsch, Bundle-ID `de.goldsteinpt.training` (legt EAS beim ersten Build an, sonst unter Certificates, Identifiers & Profiles), SKU `goldstein-training`.
2. App-Informationen: Kategorie, Datenschutz-URL, Altersfreigabe-Fragebogen und App-Datenschutz nach [eintraege.md](../store/eintraege.md).
3. Unter „Benutzer und Zugriff“ Elhan als Entwickler oder App-Manager einladen.

### Google

1. Play Console → App erstellen: Name „Goldstein Training“, Standardsprache Deutsch, App, kostenlos.
2. Abschnitt „App einrichten“ vollständig ausfüllen nach [eintraege.md](../store/eintraege.md): Datenschutzerklärung, App-Zugriff (Testkonto), Werbung (keine), Altersfreigabe, Zielgruppe (ab 16), Datensicherheit, Gesundheits-Apps (Kategorie Fitness), Kontolöschung (URL oben).
3. Unter „Nutzer und Berechtigungen“ Elhan einladen.

### Testkonto für die Prüfung

In hPanel ein Postfach oder eine Weiterleitung `review@goldsteinpt.de` anlegen. Damit in der App registrieren, Mail bestätigen und zwei, drei Workouts eintragen. Zugangsdaten nur in die Felder der Store-Konsolen, nie ins Repo.

## Bauen

```sh
cd apps/app
pnpm dlx eas-cli@latest build --platform all --profile production
```

- iOS: EAS fragt beim ersten Mal nach der Apple-ID und legt Zertifikat und Provisioning-Profil an.
- Android: EAS erzeugt den Upload-Schlüssel. Sofort sichern: `eas credentials` → Android → Keystore herunterladen und mit Passwörtern in den Passwort-Manager. Den eigentlichen Signaturschlüssel verwaltet Google (Play App Signing).

Zum Ausprobieren auf eigenen Geräten ohne Store: Profil `vorschau` (Android als APK, iOS für registrierte Geräte).

## Testen vor der Veröffentlichung

1. iOS: Build mit `eas submit --platform ios` hochladen. In App Store Connect unter TestFlight interne Tester per E-Mail einladen (bis zu 100, ohne Prüfung).
2. Android: Den ersten Build lädt Google nur von Hand an: `.aab` aus der EAS-Build-Seite herunterladen, in der Play Console unter Testen → Interner Test → Release erstellen. Tester per E-Mail-Liste einladen. Spätere Builds gehen mit `eas submit --platform android` (braucht einen Dienstkonto-Schlüssel der Play Console, siehe Expo-Doku).
3. Ein privates Google-Konto (ohne D-U-N-S) muss vor der Veröffentlichung 14 Tage lang mit mindestens 12 Testern im geschlossenen Test laufen. Mit Organisationskonto entfällt das.
4. Prüfen: Registrieren, Mail bestätigen, App schließen und neu öffnen (bleibt angemeldet), Workout offline eintragen und später synchronisieren, Konto löschen, Links zu Datenschutz und Nutzungsbedingungen.

Vorher lokal: Release-Builds auf dem Android-Emulator und dem iOS-Simulator mit den Maestro-Abläufen (`-e RELEASE=1`), siehe [apps/app/maestro/README.md](../../apps/app/maestro/README.md). Stand 1.0.0 (Dezember 2026) laufen alle Abläufe auf beiden durch (#122, #137).

## Einreichen

- iOS: In App Store Connect die Version anlegen, Screenshots (6,9 Zoll) und Texte eintragen, Build auswählen, Hinweise für die Prüfung mit dem Testkonto, „Zur Prüfung einreichen“. Prüfung meist 1 bis 3 Tage.
- Android: Im Produktions-Track einen Release mit demselben Build erstellen, Store-Eintrag und Screenshots ausfüllen, zur Prüfung senden. Bei neuen Konten oft mehrere Tage.

**„Wecker & Erinnerungen“ bei Google Play:** Die App erklärt `SCHEDULE_EXACT_ALARM`. Ab Android 14 erteilt der Nutzer es selbst, über den Hinweis „Pünktlich erinnern“ im Pausentimer. Eine Erklärung in der Play Console sehen die Richtlinien nur für `USE_EXACT_ALARM` vor (Stand Dezember 2026), das die App nicht nutzt. Fragt die Konsole trotzdem, diese Begründung eintragen:

```
Der Nutzer startet mit dem Abhaken eines Satzes einen Pausentimer. Am Ende
der Pause erinnert eine Mitteilung daran, weiterzutrainieren. Das Recht
erteilt der Nutzer selbst in den Systemeinstellungen. Ohne funktioniert die
App weiter, die Mitteilung kommt dann verspätet.
```

Nach der Freigabe veröffentlichen. Auf Wunsch in Stufen: Apple „Phasenweise Veröffentlichung“, Google gestaffelter Rollout.

## Update

1. Änderungen über PR nach `main`, API vorher deployen, falls die App neue Endpunkte braucht.
2. `version` in `app.json` erhöhen (1.0.1 für Fehlerbehebungen, 1.1.0 für neue Funktionen).
3. Bauen, testen, einreichen wie oben.

Die App lädt keine Updates an den Stores vorbei nach (kein `expo-updates`). Jede Änderung geht durch die Prüfung.

## Ohne Expo-Konto

Möglich, aber mehr Handarbeit: `pnpm --filter @gt/app exec expo prebuild`, dann iOS in Xcode archivieren und hochladen, Android mit `./gradlew bundleRelease` und eigenem Keystore. Signatur, Zertifikate und Profile verwaltet man dann selbst.
