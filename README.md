# Goldstein Training

Fitness-App für iOS, Android und Web sowie Neubau der Website [goldsteinpt.de](https://goldsteinpt.de) für Goldstein Personal Training in Stuttgart. Ein Konto gilt für App und Website.

Website, App und API sind gebaut und getestet. Für den Start fehlen der Server für die API und die Konten bei Apple und Google. Die Schritte stehen in der [Go-Live-Checkliste](docs/runbooks/go-live.md).

## Voraussetzungen

| Werkzeug | Version                          | Installation (macOS)                                                                        |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------- |
| Node.js  | 26 (LTS, siehe `.nvmrc`)         | `brew install node@26`                                                                      |
| pnpm     | 12.25.1 (siehe `packageManager`) | `brew install pnpm`                                                                         |
| gitleaks | 8.30+                            | `brew install gitleaks` (für den Pre-Commit-Hook)                                           |
| Docker   | mit Compose                      | Colima: `brew install colima docker docker-compose`, dann `colima start --cpu 4 --memory 8` |
| gh       | 2.x                              | `brew install gh`, `gh auth login` (für den SBOM-Import)                                    |

Optional für lokale Scans: `brew install semgrep trivy osv-scanner`.

## Einrichten

```sh
git clone https://github.com/Elhan-Salaji/goldstein-training.git
cd goldstein-training
pnpm install          # installiert auch die Git-Hooks
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

### API lokal

Die API braucht PostgreSQL und Mailpit aus `infra/compose`. Beides lauscht nur auf `127.0.0.1`.

```sh
cp infra/compose/.env.example infra/compose/.env   # Passwort eintragen: openssl rand -hex 24
docker compose -f infra/compose/compose.yaml up -d
cp apps/api/.env.example apps/api/.env
pnpm --filter @gt/api dev                          # http://127.0.0.1:3000/health
```

Mails, die die API verschickt, landen in Mailpit unter http://127.0.0.1:8025 und gehen nie hinaus.

Die Endpunkte beschreibt http://127.0.0.1:3000/openapi.json (OpenAPI 3.1). Die Beschreibung entsteht aus den Zod-Schemas in `packages/contracts`, ein Test prüft, dass jede beschriebene Route existiert.

### App lokal

Die App (`apps/app`, Expo) hat fünf Reiter: Start (Heute dran, Woche, Rekord, letzte Workouts), Verlauf mit Kalender und Monatsüberblick (Sätze pro Muskelgruppe), Community, Übungen (Suche, Filter nach Muskelgruppe, eigene Übungen anlegen) und Profil. Dazu Workout-Logging mit Pausentimer, Werten vom letzten Mal und Rekord-Vorschau, Zusammenfassung mit teilbarem Bild, Routinen-Editor, Übungsdetail mit Diagramm, Statistiken, Meilensteine, das eigene Konto (Registrierung, Passwort zurücksetzen, Export, Löschen, Körpermaße), den Trainerbereich (Anfragen, Kunden mit Monatsüberblick und Statistik, Routinen zuweisen, Feedback) und den Admin-Bereich (Übungen, Meilensteine, Funktionen, Meldungen, Sperren). Admins brauchen eine bestätigte E-Mail-Adresse, die Rolle `admin` und Zwei-Faktor-Anmeldung. Die 2FA richtet die App beim ersten Anmelden selbst ein.

```sh
pnpm --filter @gt/api wger:import                         # Übungen aus wger
pnpm --filter @gt/api wger:images                         # Bilder dazu, neu kodiert nach apps/api/.data/media
pnpm --filter @gt/api role grant name@example.org admin   # Rolle vergeben (steht im Audit-Log)
pnpm --filter @gt/api dev                                # API auf Port 3000
pnpm --filter @gt/app dev                                # http://localhost:8081
```

Fürs Training reicht ein normales Konto. Die Zeile mit `role grant` braucht es nur für den Admin-Bereich.

Im Browser `localhost` verwenden, nicht `127.0.0.1`. Nur dann liegen App und API auf derselben Site und das Sitzungs-Cookie geht mit. Der Dev-Server liefert die Seiten ohne `/app` aus. Der Export (`pnpm --filter @gt/app build`, Ordner `apps/app/dist`) erwartet `/app` als Pfad. Auf dem Server leitet Caddy unbekannte Pfade unter `/app/` auf `index.html` und setzt die CSP der App (`infra/server/Caddyfile`, Snippet `app_csp`: API in `connect-src` und `img-src`, Hashes statt `'unsafe-inline'` für die Styles). Der Build prüft, dass die Hashes zum Export passen, und bricht sonst ab.

### App auf dem iOS-Simulator

Braucht Xcode mit iOS-Simulator und CocoaPods (`brew install cocoapods`). Ein Apple-Developer-Konto ist für den Simulator nicht nötig. Die Ordner `apps/app/ios` und `apps/app/android` erzeugt Expo bei jedem Build neu, sie stehen nicht im Repo.

```sh
pnpm --filter @gt/api dev                                   # API auf Port 3000
cd apps/app
EXPO_PUBLIC_API_URL=http://localhost:3000 EXPO_PUBLIC_WEB_URL=http://localhost:8081 \
  pnpm exec expo run:ios --device "iPhone 18 Pro"          # baut, installiert, startet Metro
```

Auf iOS und Android meldet sich die App mit einem Bearer-Token an (Better-Auth-Plugin `bearer`). Das Token liegt nur im Keychain bzw. Keystore (`expo-secure-store`, nur dieses Gerät, nur entsperrt), Cookies schickt die App dort nicht mit. Bei Konten mit Zwei-Faktor-Anmeldung folgt ein zweiter Schritt. Dafür reicht die App das Zwischen-Cookie samt Herkunft der Web-App selbst weiter; `EXPO_PUBLIC_WEB_URL` muss deshalb zu `WEB_ORIGINS` der API passen.

### App auf dem Android-Emulator

Ohne Android Studio, nur mit den Kommandozeilenwerkzeugen (rund 6 GB mit einem System-Abbild, Gradle-Cache und NDK kommen beim ersten Build dazu):

```sh
brew install --cask android-commandlinetools && brew install openjdk@17
export JAVA_HOME=/opt/homebrew/opt/openjdk@17 ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
sdkmanager --licenses                                     # Lizenzbedingungen von Google lesen und annehmen
sdkmanager "platform-tools" "emulator" "system-images;android-36;google_apis;arm64-v8a"
avdmanager create avd -n goldstein -k "system-images;android-36;google_apis;arm64-v8a"
$ANDROID_HOME/emulator/emulator -avd goldstein &
cd apps/app && EXPO_PUBLIC_API_URL=http://localhost:3000 EXPO_PUBLIC_WEB_URL=http://localhost:8081 pnpm exec expo run:android
```

Im Emulator ist `localhost` das Gerät selbst. Die Entwicklungs-App spricht deshalb `10.0.2.2` an, und Expo setzt diese Adresse auch in die Links ein. `WEB_ORIGINS` der API enthält dafür `http://10.0.2.2:8081`.

## Befehle

| Befehl                                        | Zweck                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm lint`                                   | ESLint für das ganze Repo und alle Pakete                                                                |
| `pnpm typecheck`                              | TypeScript-Prüfung aller Pakete                                                                          |
| `pnpm test`                                   | Tests aller Pakete                                                                                       |
| `pnpm build`                                  | Build aller Pakete                                                                                       |
| `pnpm format` / `pnpm format:check`           | Prettier anwenden bzw. prüfen                                                                            |
| `tools/dependency-track/setup.sh`             | Dependency-Track lokal starten                                                                           |
| `tools/dependency-track/dt-sync.sh`           | SBOMs aus der CI in Dependency-Track laden                                                               |
| `pnpm --filter @gt/visual-regression compare` | Bildvergleich Live gegen Neubau (Vorschau auf Port 4321 muss laufen), Bericht unter `reports/vergleich/` |
| `tools/e2e/scripts/ci.sh`                     | E2E-Tests wie in der CI, siehe unten                                                                     |

### E2E-Tests

`tools/e2e` prüft Anmeldung, Workout-Logging und den Trainer-Bereich (mit Zwei-Faktor-Einrichtung) im Browser (Playwright, Chromium, Handygröße). Getestet wird der Export mit der CSP aus `infra/server/Caddyfile` (Snippet `app_csp`): Ein CSP-Verstoß landet als Konsolenfehler im Test und lässt ihn scheitern.

`tools/e2e/scripts/ci.sh` braucht eine **leere** Datenbank, denn es legt die Rollen `migrator`, `api` und `auth` mit neuen Zufallspasswörtern an. Gegen die Entwicklungsdatenbank aus `infra/compose` würde das deren Passwörter ändern. Lokal deshalb mit einem Wegwerf-Container (Mailpit aus `infra/compose` muss laufen, Ports 3000 und 8081 frei):

```sh
docker run -d --rm --name gt-e2e-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:5433:5432 postgres:19-alpine
DATABASE_ADMIN_URL=postgres://postgres@127.0.0.1:5433/postgres tools/e2e/scripts/ci.sh
docker stop gt-e2e-pg
```

Mit laufender API und laufendem Export (`node tools/e2e/scripts/serve.ts`) reicht `pnpm --filter @gt/e2e test:e2e`. Bericht unter `reports/e2e/`.

## Struktur

```
apps/            Website (Astro), App (Expo), API (Fastify)
  website/             Neubau von goldsteinpt.de
  app/                 App für iOS, Android und Web (Expo), Web unter /app
  api/                 API mit Fastify, Drizzle und PostgreSQL
packages/        geteilte Pakete
  contracts/           Zod-Schemas für API und App, daraus die OpenAPI-Beschreibung
  domain/              Trainingslogik: 1RM, Rekorde, Volumen, Serien, Meilensteine
  design-tokens/       Farben, Schriften und Abstände von goldsteinpt.de
  config-eslint/       ESLint-Regeln
  config-typescript/   TypeScript-Basis
infra/           Docker Compose und Server-Konfiguration
  compose/             lokaler Stack für die API (PostgreSQL, Mailpit)
  server/              API-Server: Grundeinrichtung, Caddy, API, PostgreSQL, Sicherung
  dependency-track/    lokale Schwachstellen-Überwachung
tools/           Hilfsskripte
  e2e/                 Ende-zu-Ende-Tests der App (Playwright)
  visual-regression/   Bildvergleich Live gegen Neubau
  staging/             Prüfung von staging.goldsteinpt.de nach dem Deploy
  dependency-track/    Einrichtung und SBOM-Import
docs/            Analyse, ADRs, Runbooks, Store-Texte, Verarbeitungsverzeichnis
```

## Architektur

Website, Web-App und API laufen auf einem eigenen Server in Deutschland (Docker mit Caddy, PostgreSQL mit Row Level Security, ADR 0016 und 0017). Website und Web-App sind statische Dateien, die Caddy ausliefert. Bis zum Umschalttag steht unter goldsteinpt.de noch die alte Seite bei Hostinger. Die App für iOS, Android und Web entsteht mit Expo aus einer Codebasis. Begründungen und Alternativen stehen in den Architekturentscheidungen.

| Dokument                                                          | Inhalt                                                                                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [docs/adr/](docs/adr/README.md)                                   | Architekturentscheidungen                                                                  |
| [docs/phase-0/](docs/phase-0/README.md)                           | Analyse der Live-Seite, Kosten, Datenmodell, Bedrohungsmodell, Datenschutz                 |
| [docs/runbooks/](docs/runbooks/)                                  | Go-Live, Server, Website live, Staging, App-Release, Umzug von Hostinger, Dependency-Track |
| [docs/store/](docs/store/eintraege.md)                            | Texte und Datenschutz-Angaben für App Store und Google Play                                |
| [docs/datenschutz/](docs/datenschutz/verarbeitungsverzeichnis.md) | Verzeichnis der Verarbeitungstätigkeiten                                                   |
| [SECURITY.md](SECURITY.md)                                        | Meldeweg, Prüfungen, ASVS- und MASVS-Stand                                                 |
| [CHANGELOG.md](CHANGELOG.md)                                      | Änderungen                                                                                 |

## Arbeitsweise

1. Issue anlegen (User Story mit Akzeptanzkriterien)
2. Branch `feature/<kurzbeschreibung>`
3. Kleine Commits nach [Conventional Commits](https://www.conventionalcommits.org/), jeder mit Verweis auf das Issue, einzeln pushen
4. Pull Request gegen `main`. Mergen geht nur, wenn CI und Sicherheits-Pipeline grün sind

## Deployment

- **Staging:** Jeder Push auf `main`, der die Website ändert, geht nach staging.goldsteinpt.de (Workflow „Staging“, [Runbook](docs/runbooks/staging.md)).
- **Website:** Workflow „Website live“, nur von `main` und mit Freigabe, auf Wunsch mit der Web-App unter `/app` ([Runbook](docs/runbooks/website-live.md)).
- **API:** Workflow „API deploy“ spielt das geprüfte Image nach Freigabe auf den Server ([Runbook](docs/runbooks/server.md)).
- **App:** Builds und Einreichung über EAS ([Runbook](docs/runbooks/app-release.md)).

## Lizenz

Alle Rechte vorbehalten. Der Code ist öffentlich einsehbar, aber nicht zur Weiterverwendung freigegeben. Übungsdaten aus wger stehen unter CC-BY-SA, die Quellen werden in der App genannt.
