# Runbook: Dependency-Track

OWASP Dependency-Track überwacht alle Abhängigkeiten von Website, App und API auf bekannte Schwachstellen und Lizenzen, auch nach dem Release. Es läuft lokal auf dem Entwickler-Mac und ist nur unter `http://127.0.0.1:8080` erreichbar.

## Aufbau

| Container       | Aufgabe                                                            | Speichergrenze |
| --------------- | ------------------------------------------------------------------ | -------------- |
| `proxy` (Caddy) | einziger offener Port, nur `127.0.0.1:8080`, setzt Security-Header | 128 MB         |
| `frontend`      | Weboberfläche                                                      | 256 MB         |
| `apiserver`     | API, Analyse, Abgleich mit NVD, GitHub Advisories, OSV             | 3 GB           |
| `postgres`      | Datenbank                                                          | 3 GB           |

Konfiguration: `infra/dependency-track/compose.yaml`. Alle Images sind auf Version und Digest gepinnt, Dependabot schlägt Updates vor.

**Ressourcen:** Docker (Colima) braucht mindestens 4 CPUs und 8 GB RAM (`colima start --cpu 4 --memory 8`). Im Leerlauf belegt Dependency-Track etwa 0,5 GB, während einer Analyse bis zu 3 GB. Auf der Platte wachsen die Schwachstellen-Datenbanken auf einige GB.

## Erster Start

1. `tools/dependency-track/setup.sh` ausführen. Das Skript legt beim ersten Mal `infra/dependency-track/.env` mit einem zufälligen Datenbank-Passwort an und startet die Container.
2. Neues Passwort **zuerst im Passwortmanager** anlegen. Dann `http://127.0.0.1:8080` öffnen und mit `admin` / `admin` anmelden. Der Benutzername ist klein geschrieben, Groß- und Kleinschreibung zählen. Dependency-Track verlangt sofort das neue Passwort. Danach einmal ab- und wieder anmelden, um es zu testen.
3. **Administration → Access Management → Teams → Automation:** Das Team hat ab Werk `BOM_UPLOAD` und `VIEW_PORTFOLIO`. Dazu kommen `PROJECT_CREATION_UPLOAD` (dauerhaft) und `POLICY_MANAGEMENT` (nur für Schritt 6, danach wieder entfernen). Dann einen API-Schlüssel erzeugen.
4. Den Schlüssel im **Terminal-Programm von macOS** in den Schlüsselbund legen. Der Befehl fragt den Wert verdeckt ab, er landet nicht in der Shell-Historie. Über das `!`-Präfix in einer Claude-Code-Sitzung klappt das nicht, weil dort keine interaktive Eingabe möglich ist. Dann landet ein leerer Wert im Schlüsselbund.

   ```sh
   security add-generic-password -U -s goldstein-dependency-track -a api-key -w
   ```

5. **Administration → Vulnerability Sources → OSV:** aktivieren und das Ökosystem `npm` auswählen. Ab Werk ist nur die NVD aktiv, und die erkennt npm-Pakete schlecht. Kommen Docker-Images dazu (ab Phase 2), auch `Alpine` bzw. `Debian` auswählen.
6. Lizenz-Policy anlegen: `tools/dependency-track/create-license-policy.sh`. Das Skript legt die Policy „Lizenz-Risiken“ an (Copyleft, Weak Copyleft, Non-Commercial, Stufe Warnung) und lässt sich gefahrlos wiederholen. Danach `POLICY_MANAGEMENT` beim Team Automation wieder entfernen.
7. Täglichen Import einrichten: `tools/dependency-track/install-launchd.sh`.

Beim ersten Start lädt Dependency-Track die Schwachstellen-Datenbanken. Die NVD dauert etwa 4 Minuten, OSV einige Minuten mehr, bis dahin fehlen Ergebnisse.

### Einrichtung prüfen

Ein Import mit 0 Lücken beweist nur, dass nichts gefunden wurde. Ob überhaupt etwas gefunden werden kann, zeigt ein Testprojekt mit einer bekannt verwundbaren Komponente (z. B. `cross-spawn@7.0.6`, GHSA-ghv9-86vm-4v8m). Taucht die Lücke dort nicht auf, ist eine Quelle aus Schritt 5 nicht aktiv. Das Testprojekt danach löschen.

## Täglicher Ablauf

Der launchd-Job startet eine Kopie von `tools/dependency-track/dt-sync.sh` unter `~/Library/Application Support/goldstein-training/` täglich um 9:30 Uhr oder beim nächsten Aufwachen. macOS lässt Hintergrundjobs nicht auf `~/Documents` zugreifen, deshalb die Kopie. Nach jeder Änderung an `dt-sync.sh` `install-launchd.sh` erneut ausführen. Sofort testen: `launchctl kickstart gui/$(id -u)/de.goldsteinpt.dt-sync`.

Ablauf:

1. Prüft, ob Dependency-Track läuft. Wenn nicht, endet er ohne Fehler.
2. Holt das Artefakt `sbom` des letzten erfolgreichen Laufs von `security.yml` auf `main`.
3. Lädt jede SBOM als Projekt `goldstein-training/<teil>` mit Version `main` hoch.
4. Wartet auf die Analyse und zeigt eine macOS-Mitteilung, wenn kritische oder hohe Lücken offen sind.

Log: `~/Library/Logs/goldstein-training/dt-sync.log`. Manuell für einen anderen Branch: `tools/dependency-track/dt-sync.sh --branch feature/xyz`.

## Wenn der Mac aus ist

Dependency-Track prüft nur, solange es läuft. Zwei Prüfungen laufen unabhängig davon weiter:

- Der nächtliche OSV-Scan in `security.yml` schlägt bei jeder bekannten Lücke fehl. GitHub schickt dann eine Mail.
- Dependabot-Alerts im Security-Tab des Repositorys.

## Stoppen, Updaten, Zurücksetzen

| Aufgabe                         | Befehl                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| Stoppen (Daten bleiben)         | `docker compose --project-directory infra/dependency-track stop`                           |
| Wieder starten                  | `tools/dependency-track/setup.sh`                                                          |
| Update nach Dependabot-PR       | PR mergen, dann `docker compose --project-directory infra/dependency-track up -d`          |
| Logs                            | `docker compose --project-directory infra/dependency-track logs -f apiserver`              |
| Alles löschen (inkl. Datenbank) | `docker compose --project-directory infra/dependency-track down -v`, danach `.env` löschen |

**Admin-Passwort vergessen:** Fehlversuche stehen mit Benutzername im Log (`logs apiserver | grep UserResource`). Ist das Passwort weg, alles löschen und den ersten Start wiederholen. Verloren geht nur der Verlauf in Dependency-Track, die SBOMs liegen 30 Tage in der CI und lassen sich mit `dt-sync.sh` neu laden.

Vor einem Major-Update (z. B. 5.x auf 6.x) die Upgrade-Hinweise unter dependencytrack.github.io lesen.

## Wenn eine Lücke gemeldet wird

1. In Dependency-Track das Projekt öffnen, Lücke und betroffene Komponente prüfen.
2. Gibt es eine gepatchte Version, die älter als sieben Tage ist: normales Update per PR.
3. Ist der Patch jünger: genau diese Version in `pnpm-workspace.yaml` unter `minimumReleaseAgeExclude` eintragen, mit Advisory-ID und Datum im Kommentar. Den Eintrag entfernen, sobald die Frist abgelaufen ist.
4. Gibt es keinen Patch oder ist die Lücke nicht ausnutzbar: in Dependency-Track als Analyse mit Begründung festhalten (z. B. „Not affected: nur Windows“).
