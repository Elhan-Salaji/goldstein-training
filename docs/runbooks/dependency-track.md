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
2. `http://127.0.0.1:8080` öffnen, mit `admin` / `admin` anmelden. Dependency-Track verlangt sofort ein neues Passwort. Ein langes Passwort wählen und im Passwortmanager speichern.
3. **Administration → Access Management → Teams → Automation:** Berechtigungen `BOM_UPLOAD`, `PROJECT_CREATION_UPLOAD`, `VIEW_PORTFOLIO`, `VIEW_VULNERABILITY` und `POLICY_MANAGEMENT` setzen, dann einen API-Schlüssel erzeugen.
4. Den Schlüssel in den Schlüsselbund legen (der Befehl fragt nach dem Wert, er landet nicht in der Shell-Historie):

   ```sh
   security add-generic-password -s goldstein-dependency-track -a api-key -w
   ```

5. Lizenz-Policy anlegen: `tools/dependency-track/create-license-policy.sh`.
6. Täglichen Import einrichten: `tools/dependency-track/install-launchd.sh`.

Beim ersten Start lädt Dependency-Track die Schwachstellen-Datenbanken. Das dauert je nach Leitung 15 bis 60 Minuten, bis dahin fehlen Ergebnisse.

## Täglicher Ablauf

Der launchd-Job startet `tools/dependency-track/dt-sync.sh` täglich um 9:30 Uhr oder beim nächsten Aufwachen:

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

Vor einem Major-Update (z. B. 5.x auf 6.x) die Upgrade-Hinweise unter dependencytrack.github.io lesen.

## Wenn eine Lücke gemeldet wird

1. In Dependency-Track das Projekt öffnen, Lücke und betroffene Komponente prüfen.
2. Gibt es eine gepatchte Version, die älter als sieben Tage ist: normales Update per PR.
3. Ist der Patch jünger: genau diese Version in `pnpm-workspace.yaml` unter `minimumReleaseAgeExclude` eintragen, mit Advisory-ID und Datum im Kommentar. Den Eintrag entfernen, sobald die Frist abgelaufen ist.
4. Gibt es keinen Patch oder ist die Lücke nicht ausnutzbar: in Dependency-Track als Analyse mit Begründung festhalten (z. B. „Not affected: nur Windows“).
