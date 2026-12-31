# Server für die API

Ein netcup-VPS mit Debian 13 (2 vCPU x86, 4 GB RAM, 64 GB, Standort Nürnberg) trägt die API unter https://api.goldsteinpt.de. Caddy liefert von dort auch Website, Staging und Web-App aus. Bis zum Umschalten des DNS liegen diese bei Hostinger. Hintergrund: [ADR 0016](../adr/0016-server-betrieb.md), [ADR 0017](../adr/0017-website-auf-dem-server.md).

```
Internet ─► 80/443 ─► Caddy (TLS) ─► API (Node) ─► PostgreSQL (internes Netz)
                                        │
                                   Medien-Volume
Nachts: Dump + Medien + Konfiguration ─► restic ─► Hetzner Storage Box
```

Alle Dateien liegen auf dem Server in `/srv/goldstein`. Aus dem Repo kommen `compose.yaml`, `Caddyfile`, `deploy.sh`, `einrichten.sh`, `sicherung/` und `systemd/`; der Deploy-Workflow kopiert sie jedes Mal neu, mit den Rechten aus `uebertragen.sh`. `compose.yaml` und das Caddyfile kommen als `*.neu` an, `deploy.sh` setzt sie nach der Prüfung ein. Nur auf dem Server liegen `.env`, `api.env`, `werkzeug.env`, `sicherung.env` und `ssh/`.

## Einmalige Einrichtung

Erst nach Freigabe von Kosten und Bestellung durch Elhan und Furkan.

### 1. Schlüssel auf dem Mac

```sh
ssh-keygen -t ed25519 -C elhan-goldstein-server -f ~/.ssh/goldstein_server
ssh-keygen -t ed25519 -N "" -C goldstein-server-deploy -f ~/.ssh/goldstein_server_deploy
```

Der erste bekommt eine Passphrase und ist für Elhan. Der zweite ist für GitHub Actions.

### 2. Server mit Debian 13

**netcup** (bestellt, Standort Nürnberg, nicht Manassas in den USA), im SCP unter servercontrolpanel.de:

1. „SSH-Schlüssel“: Inhalt von `~/.ssh/goldstein_server.pub` hinterlegen.
2. Server → „Medien“ → „Images“ → Debian 13 → Minimal. Große Partition wählen, die Auslieferung nutzt nur einen Teil der Platte. Zeitzone Europe/Berlin, den hinterlegten SSH-Schlüssel auswählen, installieren. Das löscht alles auf dem Server.
3. Das Root-Passwort, das das SCP danach anzeigt, in den Passwort-Manager. Es dient nur der Konsole im SCP, falls SSH einmal nicht geht.
4. IPv4 und IPv6 stehen in der Übersicht des Servers unter „Netzwerk“.

**Hetzner** (Alternative): Cloud-Server CX23 (2 vCPU, 4 GB, x86), Standort Nürnberg oder Falkenstein, Image Debian 13, IPv4 und IPv6, Backups an, als SSH-Key `~/.ssh/goldstein_server.pub`. Firewall in der Hetzner-Konsole anlegen und zuweisen: eingehend nur TCP 22, 80, 443, UDP 443 und ICMP. Ist der CX23 ausverkauft, geht der gleich große ARM-Server CAX11.

Für jeden ARM-Server (Hetzner CAX, netcup ARM) in GitHub unter Settings → Secrets and variables → Actions → Variables die Variable `API_RUNNER` mit dem Wert `ubuntu-24.04-arm` anlegen. Dann baut der Deploy das Image für ARM, am Code ändert sich nichts. Preise und Größen: [kosten.md](../phase-0/kosten.md).

Für die Sicherung eine Storage Box BX11 bei Hetzner bestellen, in den Einstellungen SSH-Support und externe Erreichbarkeit einschalten.

### 3. Grundeinrichtung

Vom Mac aus im Repo, `<IP>` ist die IPv4:

```sh
ssh-add --apple-use-keychain ~/.ssh/goldstein_server
scp infra/server/grundeinrichtung.sh infra/server/protokolle.sh ~/.ssh/goldstein_server.pub ~/.ssh/goldstein_server_deploy.pub root@<IP>:
ssh root@<IP> bash grundeinrichtung.sh goldstein_server.pub goldstein_server_deploy.pub
```

Das Skript bringt Debian auf den neuesten Stand und legt `elhan` (sudo) und `deploy` (Docker) an. Danach geht SSH nur noch mit Schlüssel und nur für diese beiden, root kommt nicht mehr herein. Dazu kommen Firewall, Docker, automatische Updates und `/srv/goldstein`. Ein zweiter Lauf schadet nicht.

Am Ende zeigt das Skript den Fingerabdruck des Servers und ob ausgehende Mails zu smtp.hostinger.com:465 durchkommen. Kommen sie nicht durch, sperrt bei netcup die Firewall-Regel „netcup Mail block“ den Versand. Sie lässt sich im SCP unter „Firewall“ entfernen.

Dann in einem neuen Fenster:

```sh
ssh elhan@<IP> sudo true
ssh -i ~/.ssh/goldstein_server_deploy deploy@<IP> docker ps
```

Den Fingerabdruck, den SSH beim allerersten Verbinden angezeigt hat, über die Konsole im SCP gegenprüfen: dort als root mit dem Passwort aus dem Passwort-Manager anmelden und `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` eingeben. Nur so steht fest, dass die erste Verbindung beim eigenen Server ankam.

### 4. DNS

Bei Hostinger in der DNS-Zone von goldsteinpt.de zwei neue Einträge anlegen, vorher die Zone als Screenshot sichern. Bestehende Einträge bleiben unverändert.

| Typ  | Name | Ziel             | TTL  |
| ---- | ---- | ---------------- | ---- |
| A    | api  | IPv4 des Servers | 3600 |
| AAAA | api  | IPv6 des Servers | 3600 |

### 5. Geheimnisse anlegen

`einrichten.sh` vom Mac auf den Server kopieren und dort als `deploy` ausführen:

```sh
scp -i ~/.ssh/goldstein_server_deploy infra/server/einrichten.sh deploy@<IP>:/srv/goldstein/
ssh -i ~/.ssh/goldstein_server_deploy deploy@<IP>
cd /srv/goldstein && ./einrichten.sh
```

Danach von Hand ergänzen:

- `api.env`: `SMTP_URL` mit dem Passwort des Postfachs noreply@goldsteinpt.de (in hPanel anlegen). Sonderzeichen URL-kodieren, kein Leerzeichen im Passwort.
- `sicherung.env`: `STORAGEBOX` (Benutzer und Host aus der Hetzner-Konsole) und `ALARM_AN` (Elhans Adresse).
- `RESTIC_PASSWORD` aus `sicherung.env` in den Passwort-Manager übernehmen. Ohne dieses Passwort lässt sich keine Sicherung lesen.

### 6. Zugang zur Storage Box

Als `deploy` in `/srv/goldstein`:

```sh
ssh-keygen -t ed25519 -N "" -C goldstein-sicherung -f ssh/storagebox
cat ssh/storagebox.pub | ssh -p 23 <u…>@<u…>.your-storagebox.de install-ssh-key
ssh-keyscan -p 23 <u…>.your-storagebox.de > ssh/known_hosts
```

`install-ssh-key` fragt einmal nach dem Passwort der Storage Box. Die Fingerabdrücke in `ssh/known_hosts` mit denen in der Hetzner-Dokumentation zur Storage Box vergleichen.

### 7. GitHub

1. Umgebung `production-api` anlegen: nur Branch `main`, Freigabe durch Elhan.
2. Secrets in dieser Umgebung:
   - `SERVER_SSH_KEY`: Inhalt von `~/.ssh/goldstein_server_deploy`
   - `SERVER_SSH_HOST`: IPv4 des Servers
   - `SERVER_KNOWN_HOSTS`: Ausgabe von `ssh-keyscan -t ed25519 <IP>`, Fingerabdruck wie in Schritt 3 geprüft

### 8. Erster Deploy und Daten

1. GitHub → Actions → API deploy → Run workflow.
2. Übungen und Bilder aus wger, einmalig:
   ```sh
   cd /srv/goldstein
   docker compose run --rm werkzeug node scripts/wger-import.ts
   docker compose run --rm werkzeug node scripts/wger-images.ts
   ```
3. Furkan registriert sich in der App, bestätigt die Mail und richtet 2FA ein. Dann:
   ```sh
   docker compose run --rm werkzeug node scripts/role.ts grant <Furkans Adresse> admin
   docker compose run --rm werkzeug node scripts/role.ts grant <Furkans Adresse> trainer
   ```

### 9. Sicherung einschalten und testen

```sh
sudo install -m 644 /srv/goldstein/systemd/* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now goldstein-sicherung.timer goldstein-pruefung.timer goldstein-waechter.timer
sudo systemctl start goldstein-sicherung.service   # erste Sicherung, legt das Repo an
sudo systemctl start goldstein-pruefung.service    # Wiederherstellung probieren
sudo systemctl start goldstein-meldung@test.service  # Alarm-Mail kommt bei ALARM_AN an
journalctl -u goldstein-sicherung -u goldstein-pruefung -n 50
```

## Betrieb

| Aufgabe                     | Befehl (in `/srv/goldstein`)                                               |
| --------------------------- | -------------------------------------------------------------------------- |
| Status                      | `docker compose ps`                                                        |
| Logs der API                | `docker compose logs -f --tail 100 api`                                    |
| Neue Version                | GitHub → Actions → API deploy                                              |
| Zurück zur vorigen Version  | `docker image ls goldstein-api`, dann `./deploy.sh goldstein-api:<commit>` |
| Neustart eines Dienstes     | `docker compose restart api`                                               |
| Sicherung von Hand          | `sicherung/sichern.sh`                                                     |
| Wiederherstellung probieren | `sicherung/pruefen.sh`                                                     |
| Letzte Sicherungen          | `source sicherung/gemeinsam.sh && restic snapshots`                        |

Anfragen zu Konten (Löschen, Datenexport, Abdruck gesperrter Adressen): [konto-anfragen.md](konto-anfragen.md).

Zwei-Faktor für ein Konto zurücksetzen: [zwei-faktor-ruecksetzen.md](zwei-faktor-ruecksetzen.md).

Updates von Debian und Docker spielt der Server selbst ein und startet bei Bedarf um 04:30 neu. Die Container starten danach von allein. Sicherung um 03:15, Probe der Wiederherstellung am ersten Sonntag im Monat um 05:00. Schlägt eins davon fehl, kommt eine Mail an `ALARM_AN`.

Ändert ein Deploy die Netze in `compose.yaml`, baut Compose das Netz neu und verbindet die Container ohne ihre Dienstnamen. Caddy findet `api` dann nicht mehr und antwortet mit 502. Abhilfe in `/srv/goldstein`: `docker compose up -d --force-recreate`.

Migrationen laufen nur vorwärts. Ein Zurück auf eine ältere Version klappt nur, wenn deren Code zum aktuellen Schema passt. Im Zweifel die Datenbank aus der Sicherung vor dem Deploy zurückholen.

## Deploy: Sperre und Abbruch

`deploy.sh goldstein-api:<commit>` prüft das Caddyfile, spielt die Migrationen ein und startet die Dienste. Scheitert die Prüfung oder die Migration, bleiben `compose.yaml`, Caddyfile und `API_IMAGE` beim alten Stand. Die neuen Dateien heißen dann `*.abgelehnt`, ein `./deploy.sh goldstein-api:<alter commit>` geht ohne weitere Handgriffe. War `postgres` schon neu erstellt, startet das Skript `postgres`, `api` und `caddy` wieder mit der alten `compose.yaml` und prüft, ob alle drei gesund sind. Gelingt das nicht, endet es mit „UNVOLLSTÄNDIG“ und Exit 70. Ändert sich das Caddyfile, erstellt Compose den Caddy-Container neu (Website und API sind dann wenige Sekunden weg), sonst läuft er weiter.

Ein zweiter Lauf zur selben Zeit endet mit „Es läuft schon ein Deploy“ (Exit 75). Der Lauf hängt nicht an der SSH-Sitzung. Bricht die Verbindung ab, meldet der Workflow „Verbindung abgebrochen, Ergebnis unbekannt“ und ist rot, der Deploy läuft auf dem Server weiter. Das Ergebnis:

```sh
cd /srv/goldstein && ./deploy.sh --status
```

| Ausgabe                       | Exit | Bedeutung                                                                                         |
| ----------------------------- | ---- | ------------------------------------------------------------------------------------------------- |
| `Ein Deploy läuft: …`         | 75   | warten, nichts anfassen                                                                           |
| `beendet exit=0 …`            | 0    | erfolgreich                                                                                       |
| `beendet exit=<n> …`          | n    | gescheitert, Ursache steht im Protokoll (`.deploy.log`)                                           |
| `Abgebrochen ohne Ergebnis …` | 1    | Server neu gestartet oder Prozess beendet: in GitHub den Workflow „API deploy“ erneut starten     |
| `beendet exit=70 …`           | 70   | gescheitert und nicht vollständig zurückgenommen: Meldungen in `.deploy.log` lesen, Ordner prüfen |

**Vor jedem Neustart des Servers** und vor Arbeiten in `/srv/goldstein` von Hand: `./deploy.sh --status`. Läuft ein Deploy, erst das Ende abwarten. Ein Neustart mitten in den Migrationen hinterlässt einen halben Stand.

### Einmalig beim ersten Deploy mit den Website-Blöcken

- `api`, `caddy` und `postgres` werden neu erstellt. Die API ist rund 3 bis 4 s nicht erreichbar.
- **Dabei verschwinden die bisherigen Protokolle aller drei Container.** Die Freigabe des Aufsichtsrats für diesen Deploy nennt das ausdrücklich. Wer aus den alten Protokollen noch etwas braucht, klärt das vorher.
- `postgres` bekommt neue Protokoll-Einstellungen. Compose erstellt den Container schon vor den Migrationen neu und startet ihn auf demselben Volume, die Datenbank wird nicht neu angelegt. Anfragen mit Datenbankzugriff scheitern in diesem Moment.
- Docker legt `/srv/goldstein-web` als `root:root` mit 755 an, falls es fehlt. Die Unterordner `live` und `staging` legt `upload-benutzer.sh` an (unten). Bis dahin antworten die Website-Hosts mit 404.

**Vor dem Deploy**, auf dem Server in `/srv/goldstein`:

1. `docker compose version` zeigt mindestens 2.38. Ältere Versionen weist `deploy.sh` ab, mit 2.26 aus dem Debian-Paket scheitert schon die Prüfung des Caddyfiles. Nötig ist `docker-compose-plugin` aus dem Docker-Repository (`grundeinrichtung.sh`).
2. `SMTP_URL` prüfen, ohne den Wert anzuzeigen. Die Ausgabe muss `1` sein:
   ```sh
   grep -E '^SMTP_URL=smtps?://[^:/?#@ ]+:[^:/?#@ ]+@[A-Za-z0-9.-]+(:[0-9]+)?/?$' api.env | grep -vc ':PASSWORT@'
   ```
   Bei `0` die Zeile im Editor prüfen: Sonderzeichen in Name und Passwort prozentkodiert (`@` als `%40`, `:` als `%3A`, `/` als `%2F`, `?` als `%3F`, `#` als `%23`), nichts hinter einem `?`, und statt des Platzhalters `PASSWORT` steht das echte Passwort. Sonst startet die API nicht oder verschickt keine Mails. Den Grund nennt `docker compose logs api` ohne den Wert.
3. Einmal die Datenbank sichern und außerhalb des Servers ablegen, vom Mac aus in einem Ordner außerhalb des Repos. Der Abzug enthält alle Nutzerdaten und die Passwort-Hashes. `<IP>` zweimal durch die IPv4 ersetzen. Vorher im Passwort-Manager eine lange Zufallspassphrase anlegen (mindestens 30 Zeichen) und erst eingeben, wenn `openssl` danach fragt, nie in der Befehlszeile. Den Block am Stück einfügen: Er sichert, liest den ganzen Abzug zur Kontrolle, verschlüsselt und löscht erst dann den Klartext.
   ```sh
   (umask 077
     for f in goldstein-vor-deploy.dump goldstein-vor-deploy.dump.enc goldstein-vor-deploy.dump.enc.teil; do
       [ ! -e "$f" ] || { echo "$f gibt es schon, nichts getan: erst umbenennen oder wegsichern"; exit 1; }
     done
     trap 'rm -f goldstein-vor-deploy.dump goldstein-vor-deploy.dump.enc.teil' EXIT
     trap 'exit 130' INT HUP TERM
     ssh -i ~/.ssh/goldstein_server_deploy "deploy@<IP>" \
       'cd /srv/goldstein && docker compose exec -T postgres pg_dump -U postgres -d goldstein --format=custom' \
       > goldstein-vor-deploy.dump &&
     ssh -i ~/.ssh/goldstein_server_deploy "deploy@<IP>" \
       'cd /srv/goldstein && docker compose exec -T postgres pg_restore -f /dev/null' \
       < goldstein-vor-deploy.dump &&
     openssl enc -aes-256-cbc -md sha256 -pbkdf2 -iter 600000 -salt \
       -in goldstein-vor-deploy.dump -out goldstein-vor-deploy.dump.enc.teil &&
     mv goldstein-vor-deploy.dump.enc.teil goldstein-vor-deploy.dump.enc &&
     rm goldstein-vor-deploy.dump &&
     echo 'Abzug geprueft und verschluesselt')
   ```
   Fehlt die letzte Zeile der Ausgabe, ist etwas gescheitert. Der Block löscht dann den Klartext selbst, auch nach Strg-C oder beim Schließen des Fensters: Ursache beheben und den Block erneut ausführen. `goldstein-vor-deploy.dump.enc` entsteht erst, wenn die Verschlüsselung ganz durchgelaufen ist. Gibt es die Datei von einem früheren Lauf, bricht der Block vor dem Abziehen ab und lässt sie unverändert: die alte Datei umbenennen oder wegsichern. Nur wenn der Prozess hart beendet wird (`kill -9`, Absturz), bleiben `goldstein-vor-deploy.dump` (Klartext) oder `goldstein-vor-deploy.dump.enc.teil` liegen und sind von Hand zu löschen. Entschlüsseln, ebenfalls am Stück und mit ersetztem `<IP>`. Die Datei `goldstein-vor-deploy.dump` entsteht nur, wenn die Passphrase stimmt und der Abzug sich ganz lesen lässt, sonst bleibt nichts liegen. Gibt es die Datei schon, bricht der Block ab:
   ```sh
   (umask 077
     [ ! -e goldstein-vor-deploy.dump ] ||
       { echo 'goldstein-vor-deploy.dump gibt es schon, nichts getan'; exit 1; }
     trap 'rm -f goldstein-vor-deploy.dump.teil' EXIT
     trap 'exit 130' INT HUP TERM
     openssl enc -d -aes-256-cbc -md sha256 -pbkdf2 -iter 600000 \
       -in goldstein-vor-deploy.dump.enc -out goldstein-vor-deploy.dump.teil &&
     ssh -i ~/.ssh/goldstein_server_deploy "deploy@<IP>" \
       'cd /srv/goldstein && docker compose exec -T postgres pg_restore -f /dev/null' \
       < goldstein-vor-deploy.dump.teil &&
     mv goldstein-vor-deploy.dump.teil goldstein-vor-deploy.dump &&
     echo 'Abzug entschluesselt und geprueft')
   ```
   Auch die verschlüsselte Datei wird gelöscht, sobald der neue Stand läuft und die nächtliche Sicherung eingerichtet ist.
4. `docker ps -a --no-trunc` festhalten.

**Nach dem Deploy** festhalten: Name, Beginn und Ende, URL des Workflow-Laufs, Commit, `docker ps -a --no-trunc` vorher und nachher, dazu die Ausgabe dieses Befehls. Keine Protokollinhalte in den Beleg. Dass die alten Protokolle weg sind, belegt `docker ps`: `api`, `caddy` und `postgres` sind jünger als der Beginn des Deploys. `journalctl` taugt dafür nicht, die Container schreiben mit dem Treiber `local` nicht ins Journal.

```sh
docker compose exec -T postgres psql -U postgres -d goldstein -Atc 'show log_error_verbosity' \
  -c 'show log_min_error_statement' -c 'show log_parameter_max_length_on_error'
# erwartet: terse, panic, 0
```

### Rückweg auf den vorigen Stand

Für den Fall, dass ein Deploy durchlief oder beim Starten scheiterte und der neue Stand Probleme macht. `compose.yaml.vorher` und `Caddyfile.vorher` sind der Stand des letzten erfolgreichen Starts vor der Änderung. Ein erneuter Deploy mit denselben Dateien lässt sie stehen.

```sh
cd /srv/goldstein
./deploy.sh --zurueck
# Nur wenn auch die API ungesund ist: erst das alte Image (docker image ls goldstein-api)
./deploy.sh goldstein-api:<alter commit>
curl --fail --retry 10 --retry-all-errors https://api.goldsteinpt.de/health
```

`--zurueck` läuft unter derselben Sperre wie ein Deploy, prüft das alte Caddyfile, setzt beide Dateien zurück und erstellt nur Caddy neu. Der nächste „API deploy“ bringt wieder den Stand aus dem Repo.

**Achtung:** `--zurueck` holt Caddyfile und `compose.yaml` so zurück, wie sie waren. Stammen sie von vor den Protokollfiltern, protokollieren Caddy und PostgreSQL wieder ungefiltert. Nach dem nächsten erfolgreichen Deploy die Schritte „Nach dem Deploy“ oben wiederholen.

### Alte Container-Protokolle

Protokolle von vor dem Deploy mit diesen Filtern können Reset-Codes, E-Mail-Adressen oder IP-Adressen enthalten. Docker speichert sie je Container und löscht sie mit ihm. Der Deploy erstellt `api`, `caddy` und `postgres` neu, die einmaligen `werkzeug`-Läufe verschwinden durch `--rm`. Nach dem Deploy prüfen (nur lesend):

```sh
docker ps -a --format 'table {{.Names}}\t{{.CreatedAt}}\t{{.Status}}'
```

Jeder Container muss nach dem Zeitpunkt des Deploys erstellt sein. Steht ein älterer da, ihn samt Protokoll erst nach ausdrücklicher Freigabe von Hand löschen: `docker rm <Name>`. Einen laufenden Dienst vorher nicht löschen, sondern mit `docker compose up -d --force-recreate <Dienst>` neu erstellen.

### Fehlerbilder

**Erster Deploy: „Das Volume kann halb angelegt sein“.** Bricht `postgres` beim allerersten Start ab, etwa wegen eines Tippfehlers im `command`, ist das Datenverzeichnis schon angelegt, die Datenbank `goldstein` aber nicht. Spätere Starts überspringen das Anlegen, die Migrationen scheitern dann mit `database "goldstein" does not exist`. Die Meldung erscheint auch, wenn PostgreSQL nur kurz nicht antwortet. Deshalb erst prüfen:

1. Die Ursache in `docker compose logs postgres` bestätigen und in `compose.yaml` beheben.
2. Startet PostgreSQL, muss `goldstein` in der Liste wirklich fehlen:
   ```sh
   cd /srv/goldstein
   docker compose up -d --wait postgres
   docker compose exec -T postgres psql -U postgres -l
   ```
   Steht `goldstein` da, **nichts löschen**, sondern den Workflow „API deploy“ erneut starten.

Nur wenn die Datenbank fehlt, das leere Volume entfernen. **Das ist eine Löschung:** nur beim allerersten Deploy, wenn nie Daten darin waren, und nur mit Freigabe des Auftraggebers. `deploy.sh` löscht nichts selbst.

```sh
cd /srv/goldstein
docker compose rm -sf postgres
docker volume rm goldstein_postgres-data
```

Danach den Workflow „API deploy“ erneut starten.

## Protokolle und Aufbewahrung

Alle Fristen stehen hier.

| Was                                                                                     | Wie lange                                                                           | Wo                                                                  | Wer liest                                                   |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| Journal: SSH samt Fehlversuchen und `sudo`, Konsole, Firewall (mit IP-Adresse), Dienste | rund 7, höchstens 8 Tage                                                            | systemd-Journal                                                     | `elhan` mit `sudo`, `deploy` (Gruppe `systemd-journal`)     |
| Fehlgeschlagene Anmeldungen                                                             | höchstens 7 Tage                                                                    | `/var/log/btmp*`                                                    | `root`, Gruppe `utmp`                                       |
| Erfolgreiche Anmeldungen (mit IP-Adresse)                                               | höchstens 30 Tage                                                                   | `/var/log/goldstein/anmeldungen/`                                   | Dateirechte: nur `root`                                     |
| `sudo`-Aufrufe (mit Befehlszeile)                                                       | höchstens 30 Tage                                                                   | `/var/log/goldstein/sudo/`                                          | Dateirechte: nur `root`                                     |
| Erfolgreiche Anmeldungen in den Systemdateien                                           | höchstens 30 Tage                                                                   | `/var/log/wtmp*`, `/var/log/wtmp.db*`                               | Dateirechte: nur `root`                                     |
| Letzte Anmeldung je Konto                                                               | höchstens 30 Tage                                                                   | `/var/lib/lastlog/lastlog2.db`                                      | Dateirechte: nur `root`                                     |
| Paketverwaltung: `apt`, `dpkg`, `alternatives` (ohne IP-Adresse, ggf. mit Benutzername) | 12 monatlich gedrehte Stände, rund 12 Monate, ohne neue Einträge länger             | `/var/log/apt/`, `/var/log/dpkg.log*`, `/var/log/alternatives.log*` | lokale Benutzer, `term.log` nur `root` und Gruppe `adm`     |
| Container: API, Caddy, PostgreSQL (ohne IP-Adressen)                                    | je Container höchstens 5 Dateien zu 10 MB                                           | Docker-Logtreiber `local`                                           | `deploy` und `root` (`docker compose logs`)                 |
| Sitzungen, Zähler und Anmeldeprotokoll der App                                          | [Verarbeitungsverzeichnis](../datenschutz/verarbeitungsverzeichnis.md), Tätigkeit 3 | Datenbank                                                           | wer Zugriff auf die Datenbank hat                           |
| Sicherung der Datenbank (noch nicht eingerichtet)                                       | 7 Tage, 4 Wochen, 3 Monate                                                          | Storage Box, verschlüsselt                                          | wer `RESTIC_PASSWORD` und den Schlüssel zur Storage Box hat |
| Export bei einem Vorfall                                                                | bis zur Klärung                                                                     | eigener Rechner, verschlüsselt                                      | wer die Passphrase hat                                      |

„Nur `root`“ beschreibt die Dateirechte. `deploy` ist über die Gruppe `docker` faktisch `root` und kommt an alle Dateien.

Die Obergrenzen erzwingen zwei Timer, sie gelten also, solange der Server läuft; ein verpasster Lauf wird nach dem Start nachgeholt (`Persistent=true`). `goldstein-protokolle.timer` (stündlich) liest neue Anmeldungen aus, löscht abgelaufene Tagesdateien und alles, was nicht in die Ablage gehört, schließt einmal am Tag die Journal-Datei ab, löscht daraus Älteres als 7 Tage und räumt `lastlog2`. Scheitert das Auslesen, laufen die Löschungen trotzdem. `logrotate.timer` (täglich) dreht `btmp`, `wtmp`, `wtmp.db` und `sudo.log`. Dreht er `sudo.log` nicht, übernimmt das der stündliche Lauf, sobald der erste Eintrag 36 Stunden alt ist (`sudo.log.selbst-*`, nach 29 Tagen gelöscht).

`grundeinrichtung.sh` richtet das über `protokolle.sh` ein. Anmeldungen kommen aus dem Journal, und nur solche, die ein Prozess von `root` gemeldet hat. `sudo` schreibt selbst in seine Datei (`/etc/sudoers.d/91-goldstein-protokoll`), weil sich seine Meldungen im Journal nicht sicher von Fälschungen anderer Benutzer unterscheiden lassen; `journalctl -t sudo` ist deshalb kein Beleg. Befehle in einer Root-Shell (`sudo -i`, Konsole) hält die Datei nicht fest, nur den Aufruf von `sudo`. Nichts davon verlässt den Server; Abbilder des ganzen Servers beim Anbieter enthalten die Dateien aber so lange, wie das Abbild besteht. Argumente eines `sudo`-Aufrufs stehen mit darin, deshalb nie Passwörter, Schlüssel oder Daten von Nutzern (Name, E-Mail-Adresse) in die Befehlszeile schreiben; wo nötig, die interne Konto-ID verwenden. Scheitert der Lauf, meldet `systemctl --failed` ihn; per Mail erst, wenn die Sicherung eingerichtet ist (Schritt 9).

Ohne `sudo` zeigt `journalctl` `elhan` die Einträge zu SSH, `sudo` und Firewall nicht und wirkt leer. `deploy` liest sie über die Gruppe `systemd-journal`. Die Container schreiben nicht ins Journal.

### Bei einem Sicherheitsvorfall

Vor Ablauf der Frist nur die betroffenen Einträge exportieren. Journal, jeweils mit `--since <Beginn> --until <Ende>`: Dienst `sudo journalctl -u <Dienst>`, Firewall `sudo journalctl -k -b all`. Erfolgreiche Anmeldungen und `sudo` der letzten 30 Tage: `sudo sh -c "cat /var/log/goldstein/anmeldungen/*.log /var/log/goldstein/sudo/sudo.log*"`. Sitzungen an Konsole und Terminal: `sudo sh -c "for f in /var/log/wtmp.db*; do wtmpdb last -f \$f; done"`.

Furkan entscheidet auf Vorschlag von Elhan, ob und welche Einträge gesichert werden. Festhalten: Anlass, Zeitraum, Datum, Ablageort, Zugriff. Furkan prüft alle 30 Tage, ob der Export noch nötig ist. Geklärt ist der Vorfall, wenn die Ursache behoben ist und kein Verfahren und keine Ansprüche mehr offen sind. Dann löscht Elhan alle Kopien binnen sieben Tagen und vermerkt das Datum. Die Vorfalldokumentation (Art. 33 Abs. 5 DSGVO) bleibt, ohne IP-Adressen.

Die Ablage liegt außerhalb des Servers, verschlüsselt auf dem eigenen Rechner und außerhalb des Repos. Vom Mac aus, je Befehl in eine neue Datei:

```sh
bash -c 'set -o pipefail; umask 077
  [ ! -e "$2" ] || { echo "$2 gibt es schon, nichts getan"; exit 1; }
  ssh -i ~/.ssh/goldstein_server "elhan@<IP>" "$1" |
    openssl enc -aes-256-cbc -md sha256 -pbkdf2 -iter 600000 -salt -out "$2"' - '<Befehl>' <neue-Datei>.enc
```

Das `bash -c` ist nötig: In zsh bricht `openssl` sonst mit `bad password read` ab, sobald `ssh` während der Eingabe fertig wird.

Ansehen ohne Klartextdatei, der Text geht nur in den Pager:

```sh
bash -c 'openssl enc -d -aes-256-cbc -md sha256 -pbkdf2 -iter 600000 -in "$1" |
  { IFS= read -r zeile && { printf "%s\n" "$zeile"; cat; } | LESSSECURE=1 LESSHISTFILE=- less; }' - <Datei>.enc
```

`less` startet erst nach der Passphrase und speichert weder Datei noch Suchbegriffe. Die Ausgabe nicht mit `>` umleiten und nicht in die Zwischenablage kopieren. Nach `q` das Terminalfenster schließen: Rückscroll und die Fensterwiederherstellung von macOS können Angezeigtes behalten. Im Befehlsverlauf steht nur der Befehl, nicht die Passphrase.

### Auf einem schon eingerichteten Server nachholen

**1. Vorher ansehen**, auf dem Server:

```sh
sudo journalctl | head -n 3; sudo journalctl --list-boots
sudo journalctl -u ssh -g Accepted
sudo journalctl -t sudo
```

Die erste Zeile zeigt, wie weit das Journal zurückreicht. Erwartet sind Anmeldungen mit Schlüssel für `elhan`, `deploy` (Deploys aus GitHub Actions, deshalb wechselnde Adressen) und später `web`, dazu `root` nur am Tag der Grundeinrichtung, und `sudo`-Aufrufe nur von `elhan`. Bei einem unbekannten Eintrag **nichts löschen**, sondern den Auftraggeber informieren.

**2. Nachholen**, vom Mac aus im Repo, `<IP>` ersetzen. **Dabei werden Journal-Einträge gelöscht, die älter als 7 Tage sind, und letzte Anmeldungen in `lastlog2`, die älter als 30 Tage sind. Das ist eine Löschung und braucht vorher die Freigabe des Auftraggebers.** Erfolgreiche Anmeldungen der letzten 30 Tage kopiert das Skript vorher in den Auszug. `sudo`-Aufrufe von früher stehen nur im Journal und verschwinden mit ihm; `sudo.log` beginnt mit dem Einrichten. Ein zweiter Lauf schadet nicht. Fehlt `logrotate`, bricht es ab, bevor sich etwas ändert.

```sh
scp -i ~/.ssh/goldstein_server infra/server/protokolle.sh "elhan@<IP>:"
ssh -i ~/.ssh/goldstein_server "elhan@<IP>" 'sudo bash protokolle.sh'
```

Danach zeigen `sudo journalctl | head -n 3` und `sudo journalctl --list-boots` nichts Älteres als 8 Tage. Dann folgt „Nachweis nach der Einrichtung“.

Was schon in `btmp`, `wtmp` und `wtmp.db` steht, verschwindet erst mit dem Drehen, auch wenn es älter ist als die Frist. **Vor dem Livegang deshalb diese Dateien leeren oder 31 Tage nach dem Einrichten abwarten.** Zum Leeren gehört: Schritt 1 ohne Auffälligkeit, Freigabe von Furkan und Aufsichtsrat (es ist eine Löschung) und ein Beleg ohne Inhalte, also Datum und Dateigrößen. Auf dem Server:

```sh
sudo sh -c 'for f in /var/log/btmp /var/log/wtmp /var/log/wtmp.db; do [ ! -e "$f" ] || truncate -s 0 "$f"; done; rm -f /var/log/btmp.* /var/log/wtmp.[0-9]* /var/log/wtmp.db.*'
```

**3. Weitere Kopien mit IP-Adressen ansehen**, auf dem Server:

```sh
sudo ufw status verbose
dpkg -s rsyslog; systemctl is-active rsyslog
sudo ls -l /var/log /var/lib/wtmpdb
```

- Die Firewall protokolliert auf Stufe `low` (`Logging: on (low)`), `grundeinrichtung.sh` legt das fest. Sonst `sudo ufw logging low`.
- `rsyslog` installiert die Grundeinrichtung nicht. Läuft es trotzdem, liegen unter `/var/log` Textdateien (`auth.log`, `ufw.log`, `syslog`) mit eigener Aufbewahrung, die die Journal-Frist nicht erfasst.
- `btmp`, `wtmp` und `wtmp.db` stehen nach Schritt 2 auf den Fristen der Tabelle: `sudo logrotate -d /etc/logrotate.conf` zeigt, wie sie gedreht werden.

### Nachweis nach der Einrichtung

Auf dem Server, nach `grundeinrichtung.sh` wie nach dem Nachholen:

```sh
systemctl --failed
systemctl list-timers goldstein-protokolle.timer logrotate.timer
sudo journalctl --list-boots
sudo sh -c 'stat -c "%a %U %n" /var/log/goldstein/* /var/log/goldstein/*/* /var/log/wtmp* /var/lib/lastlog/lastlog2.db'
sudo logrotate -d /etc/logrotate.conf
```

Erwartet: keine fehlgeschlagene Unit, beide Timer mit nächstem Lauf, Ordner `700 root`, Dateien `600 root`, und `btmp`, `wtmp`, `wtmp.db` und `sudo.log` mit täglicher Drehung.

Nach 8 und nach 31 Tagen das jeweils Älteste prüfen. Nach 8 Tagen reicht das Journal nicht weiter als 8 Tage zurück, nach 31 Tagen nennt keine der anderen Ausgaben ein älteres Datum:

```sh
sudo journalctl | head -n 3
sudo ls /var/log/goldstein/anmeldungen
sudo sh -c 'head -q -n 1 /var/log/goldstein/sudo/sudo.log*'
sudo sh -c 'for f in /var/log/wtmp.db*; do wtmpdb last -f "$f" | tail -n 3; done'
sudo lastlog2
```

### Falls `sudo` nach der Einrichtung streikt

Im SCP (bei Hetzner in der Cloud-Konsole) die Konsole öffnen, als `root` mit dem Passwort aus dem Passwort-Manager anmelden und die Ergänzung entfernen:

```sh
rm /etc/sudoers.d/91-goldstein-protokoll
visudo -c
```

Danach fehlt die eigene Datei für `sudo`-Aufrufe. Ursache klären und `protokolle.sh` erneut ausführen.

## Website, Staging und TLS

Die Dateien liegen in `/srv/goldstein-web/live` und `/srv/goldstein-web/staging`, Caddy liest sie nur. Ordner brauchen Modus 755, Dateien 644, weil Caddy ohne Capabilities läuft. Außerhalb von `/srv/goldstein`, damit die Sicherung sie nicht mitnimmt. Die Website startet unabhängig von der API. Ist die API weg, antwortet das Kontaktformular mit 503.

Die Zertifikate der Website steuern zwei Werte in `/srv/goldstein/.env`:

| Variable      | Hosts                  | Vorgabe    |
| ------------- | ---------------------- | ---------- |
| `LIVE_TLS`    | goldsteinpt.de, www    | `internal` |
| `STAGING_TLS` | staging.goldsteinpt.de | `internal` |

`internal` ist eine eigene Test-CA von Caddy. Zeigt der DNS-Eintrag auf den Server, den Wert auf `force_automate` setzen und dann in `/srv/goldstein`:

```sh
./deploy.sh --tls
```

Das prüft die Konfiguration mit den neuen Werten und erstellt Caddy erst danach neu. Nicht direkt `docker compose up -d caddy` aufrufen: Ein Tippfehler stoppt Caddy und damit auch die API. Vor dem Umstellen des DNS nicht auf `force_automate` stellen: Let's Encrypt erlaubt nur wenige Fehlversuche je Name und Stunde.

Prüfen ohne DNS, vom Mac aus im Repo (`<IP>` ist die IPv4, für IPv6 in eckigen Klammern):

```sh
PRUEFE_CADDY=1 tools/staging/pruefen.sh https://goldsteinpt.de --insecure \
  --connect-to goldsteinpt.de:443:<IP>:443 --connect-to goldsteinpt.de:80:<IP>:80
```

Mit `PRUEFE_APP=1` prüft das Skript auch `/app`.

## Upload der Website

Website und Staging kommen nicht über `deploy`, dessen Schlüssel faktisch root ist, sondern über den Benutzer `web`. Er hat je einen Schlüssel für live und Staging, jeder darf nur in seinen Ordner schreiben (`rrsync -wo -munge`).

### Vom Aufsichtsrat einmalig zu tun

**Direkt nach dem Merge: alten Hostinger-Zugang entfernen.** Die Workflows nutzen ihn nicht mehr, der Schlüssel öffnet aber weiter das ganze Hosting-Konto samt Live-WordPress.

1. `gh secret delete STAGING_SSH_KEY --env staging`, ebenso `STAGING_SSH_HOST`, `STAGING_SSH_USER` und `STAGING_KNOWN_HOSTS`. Vorhandene `LIVE_*`-Secrets genauso löschen (`gh secret list`, `gh secret list --env production`).
2. In hPanel unter SSH-Zugang den Schlüssel `github-deploy` entfernen, auch einen für den Live-Deploy, falls eingetragen.
3. Auf dem Mac `~/.ssh/goldstein_staging_deploy` und `.pub` löschen, ebenso `goldstein_live_deploy`, falls vorhanden.
4. Beleg: Datum, Ausgabe von `gh secret list --env staging`, Bildschirmfoto der Schlüsselliste in hPanel.

Dann in dieser Reihenfolge, vor dem Umschalten (ADR 0017, Umschaltplan Schritt 1):

1. **Schlüsselpaare auf dem Mac erzeugen**, je eines für live und Staging, ohne Passphrase, weil GitHub Actions sie nutzt:
   ```sh
   ssh-keygen -t ed25519 -N "" -C goldstein-web-live -f ~/.ssh/goldstein_web_live
   ssh-keygen -t ed25519 -N "" -C goldstein-web-staging -f ~/.ssh/goldstein_web_staging
   ```
   Die `.pub`-Dateien gehen auf den Server, die Dateien ohne Endung nur in GitHub.
2. **Benutzer auf dem Server anlegen**, erst nach der Entscheidung zur Platzgrenze (unten). Vom Mac aus im Repo, erst ansehen, dann ausführen. Das Skript nennt die Version von `rsync` und bricht unter `3.5.0+ds1-0+deb13u1` ab (CVE-2026-53783, DSA-6527-1: Ausbruch aus dem Ordner). Dann erst `sudo apt-get update && sudo apt-get install --only-upgrade rsync`.
   ```sh
   scp infra/server/upload-benutzer.sh ~/.ssh/goldstein_web_live.pub ~/.ssh/goldstein_web_staging.pub elhan@<IP>:
   ssh elhan@<IP> sudo bash upload-benutzer.sh goldstein_web_live.pub goldstein_web_staging.pub
   ssh elhan@<IP> sudo bash upload-benutzer.sh --ausfuehren goldstein_web_live.pub goldstein_web_staging.pub
   ```
   Der erste Aufruf zeigt nur, was sich ändert. Der zweite ändert, prüft die SSH-Konfiguration vor dem Neuladen und gibt am Ende aus, was gilt. Danach in einem neuen Fenster `ssh elhan@<IP> sudo true`.
3. **Umgebung `production` in GitHub anlegen**, vor dem ersten Lauf von „Website live“: Settings → Environments → New environment `production`, „Required reviewers“ mit Elhan, „Deployment branches“ nur `main`. Die Umgebung `staging` gibt es schon (nur `main`). Der Workflow bricht ab, wenn `production` fehlt, keine Freigabe verlangt oder außer `main` weitere Branches zulässt.

   **Freigaberegel prüfen**, einmal vor dem Umschalttag: Actions → Website live → Run workflow (Branch `main`) mit `nur_pruefen`. Es wird nichts gebaut und nichts hochgeladen, der Lauf muss grün sein. Meldet er, dass sich die Regeln nicht lesen ließen (HTTP 403), liegt es am Recht des Workflow-Tokens, nicht an der Umgebung: devops melden. GitHub nennt für [diese Endpunkte](https://docs.github.com/en/rest/deployments/environments) nur Lesezugriff aufs Repository.

4. **Secrets**, je Umgebung dieselben Namen mit eigenen Werten:

   | Secret            | `staging`                                 | `production`                           |
   | ----------------- | ----------------------------------------- | -------------------------------------- |
   | `WEB_SSH_KEY`     | Inhalt von `~/.ssh/goldstein_web_staging` | Inhalt von `~/.ssh/goldstein_web_live` |
   | `WEB_SSH_HOST`    | IPv4 des Servers                          | IPv4 des Servers                       |
   | `WEB_KNOWN_HOSTS` | Zeile `<IP> ssh-ed25519 …`                | dieselbe Zeile                         |

   Die Zeile für `WEB_KNOWN_HOSTS` nicht über das Netz abfragen, sondern aus dem Server lesen: `ssh elhan@<IP> cat /etc/ssh/ssh_host_ed25519_key.pub`, davor die IPv4 setzen. Den Fingerabdruck mit dem aus der Grundeinrichtung vergleichen.

   ```sh
   gh secret set WEB_SSH_KEY --env staging < ~/.ssh/goldstein_web_staging
   gh secret set WEB_SSH_KEY --env production < ~/.ssh/goldstein_web_live
   ```

   Danach die privaten Schlüssel vom Mac löschen oder in den Passwort-Manager legen.

5. **SMTP** in `/srv/goldstein/api.env`: Passwort in `SMTP_URL` eintragen, Form `smtps://noreply%40goldsteinpt.de:PASSWORT@smtp.hostinger.com:465`. Keine Parameter anhängen (nichts ab einem `?`): Damit startet die API in Produktion nicht (`apps/api/src/config.ts`).
6. **DNS** in hPanel nach ADR 0017, Tabelle „DNS am Umschalttag“: erst TTL senken und warten, dann `staging` (A und AAAA).
7. **Variable `WEBSITE_ZIEL` = `server`** unter Settings → Secrets and variables → Actions → Variables. Ab dann lädt „Staging“ bei jedem passenden Merge hoch.
8. **Nach dem Livegang** (Umschaltplan Schritt 10): Variable `WEBSITE_LIVE_AUF_SERVER` = `ja`.

Bei einem Neuaufbau erledigt `grundeinrichtung.sh` Schritt 2 mit, wenn die beiden `.pub`-Dateien und `upload-benutzer.sh` dabei sind.

### Offene Entscheidung: Platzgrenze für `web`

`web` kann beliebig viel in seine zwei Ordner schreiben. Wer einen der Schlüssel hat, kann die Platte füllen und damit auch die Datenbank anhalten. Der Aufsichtsrat entscheidet, ob eine Grenze kommt. Gebaut ist keine.

| Weg                                                                                           | Aufwand                                                                                       | Wirkung und Risiko                                                                                                                     |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Eigenes Dateisystem fester Größe (Abbilddatei, rund 1 GB, auf `/srv/goldstein-web` gemountet) | gering: kleines Skript und ein Eintrag in `/etc/fstab`                                        | Harte Grenze für Bytes und Dateien. Der Mount muss vor Docker stehen, sonst liefert Caddy nach einem Neustart einen leeren Ordner aus. |
| Quota für den Benutzer `web`                                                                  | mittel bis hoch: Quota auf dem Wurzeldateisystem lässt sich nur im Rettungssystem einschalten | Harte Grenze, aber ein Eingriff an der Systemplatte.                                                                                   |
| Freien Platz im Workflow prüfen                                                               | gering                                                                                        | Schützt nur vor Versehen. Wer den Schlüssel hat, umgeht den Workflow.                                                                  |

Empfehlung: das eigene Dateisystem. Die Entscheidung fällt vor Schritt 2: Die Grenze muss stehen, bevor `web` und die Ordner angelegt werden.

## Überwachung

Der Workflow „Überwachung“ prüft alle zwei Stunden von außen `/health` und das Zertifikat der API, nach Schritt 8 auch Startseite, `/kontakt/challenge` und die Zertifikate der Website-Hosts (Alarm unter 14 Tagen). Schlägt er fehl, schickt GitHub eine Mail an die Person, die den Zeitplan zuletzt geändert hat. Geplante Läufe starten nicht pünktlich, und nach 60 Tagen ohne Aktivität im Repository schaltet GitHub sie ab. Ob Mails aus dem Formular ankommen, zeigt nur eine Testanfrage, einmal im Monat.

Auf dem Server selbst meldet `goldstein-meldung@` per Mail an `ALARM_AN`, sobald Schritt 9 erledigt ist:

| Betreff nennt                      | Bedeutung                                                                                                    | Nachsehen                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `goldstein-sicherung`, `-pruefung` | Sicherung oder Probe der Wiederherstellung gescheitert                                                       | `journalctl -u <Unit>`                             |
| `goldstein-protokolle.service`     | Der stündliche Protokoll-Lauf ist gescheitert                                                                | `sudo journalctl -u <Unit>`                        |
| `goldstein-waechter.service`       | Protokoll-Lauf über zwei Stunden aus, Aufräumen der API gescheitert oder Mails verworfen; die Mail sagt, was | `docker compose logs api`, `systemctl list-timers` |

`sicherung/waechter.sh` läuft stündlich und liest das API-Log seit seinem letzten Lauf. In die Mail kommen nur feste Texte und Anzahlen. Zeilen aus der Zeit vor einem Deploy, der den Container ersetzt, sieht er nicht mehr. Die Alarme gehen über dasselbe Postfach wie die Mails der App: Ist es gestört, kommt auch kein Alarm. Fällt ein Timer oder das Postfach ganz aus, bleibt es still; von Hand prüfen mit `systemctl list-timers 'goldstein-*' && sudo systemctl start goldstein-meldung@test.service` (alle Timer mit nächstem Lauf, die Test-Mail kommt an).

Auf einem schon eingerichteten Server nach dem Deploy `protokolle.sh` erneut ausführen („Protokolle und Aufbewahrung“), dann:

```sh
sudo install -m 644 /srv/goldstein/systemd/* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now goldstein-waechter.timer
```

## Wiederherstellung nach einem Totalausfall

1. Neuen Server wie in Schritt 2 und 3 anlegen, DNS auf die neue IP ändern.
2. Als `deploy` einen neuen Schlüssel für die Storage Box anlegen und eintragen (Schritt 6). Dann die Konfiguration holen:
   ```sh
   cd /srv/goldstein
   export RESTIC_PASSWORD='<aus dem Passwort-Manager>'
   docker run --rm -e RESTIC_PASSWORD -v "$PWD/ssh:/schluessel:ro" -v "$PWD:/ziel" \
     restic/restic:0.20.0 -r sftp:storagebox:goldstein \
     -o sftp.command="ssh -i /schluessel/storagebox -p 23 -o UserKnownHostsFile=/schluessel/known_hosts <u…>@<u…>.your-storagebox.de -s sftp" \
     restore latest --host goldstein --include /daten/konfiguration --target /ziel/wiederhergestellt
   cp -p wiederhergestellt/daten/konfiguration/{.env,api.env,werkzeug.env,sicherung.env} .
   ```
3. Workflow „API deploy“ einmal laufen lassen. Er legt eine leere Datenbank an und startet alles.
4. Daten zurückspielen:
   ```sh
   docker compose stop api caddy
   source sicherung/gemeinsam.sh
   restic dump --host goldstein latest /daten/datenbank/rollen.sql | docker compose exec -T postgres psql -U postgres -q
   docker compose exec -T postgres dropdb -U postgres goldstein
   restic dump --host goldstein latest /daten/datenbank/goldstein.dump \
     | docker compose exec -T postgres pg_restore -U postgres --create -d postgres
   restic restore latest --host goldstein --include /daten/medien --target /tmp/medien
   ```
   Die Medien aus `/tmp/medien/daten/medien` ins Volume kopieren (`docker compose cp`), danach `docker compose up -d`.

## Restrisiko

- Ein Server, eine Datenbank. Fällt der Server aus, ist die App bis zur Wiederherstellung offline. Verlust höchstens die Daten seit der letzten Nacht.
- Der Deploy-Schlüssel darf Docker steuern und ist damit faktisch root auf dem Server. Er liegt nur in der GitHub-Umgebung `production-api`, die nur `main` nutzen darf und eine Freigabe verlangt.
- SSH ist aus dem Internet erreichbar, aber nur mit Schlüssel und nur für drei Benutzer (`elhan`, `deploy`, `web`).
