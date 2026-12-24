# 0017: Website auf dem netcup-Server

**Status:** Vorgeschlagen (24.12.2026)

## Kontext

Hostinger soll gekündigt werden. Die neue Website geht deshalb direkt bei netcup live. Mail und Domain bleiben vorerst bei Hostinger und ziehen um, sobald ein Mail-Paket bestellt ist. Der netcup-VPS (ADR 0016) läuft bereits mit Caddy vor der API. Die Website ist ein statischer Build ohne eigene Daten, nur das Formular braucht einen Dienst.

Kriterien, in dieser Reihenfolge: keine neue Ausgabe ohne Freigabe, gleiches Verhalten wie die `.htaccess`, Sicherheit der App-Daten, Betriebsaufwand für eine Person, Rückweg.

## Entscheidung

Der vorhandene VPS liefert über das vorhandene Caddy auch `goldsteinpt.de`, `www`, `staging` und die Web-App unter `/app` aus.

- **Formular unter derselben Adresse:** Caddy reicht auf `goldsteinpt.de` genau `/kontakt` und `/kontakt/challenge` an `api:3000` weiter. `PUBLIC_CONTACT_ENDPOINT` bleibt `/kontakt`. Die Runbooks sahen `https://api.goldsteinpt.de/kontakt` vor. Der neue Weg braucht kein CORS, und die Prüfungen in `tools/staging/pruefen.sh` gelten weiter.
- **Eigener Benutzer für den Upload** ohne Docker und ohne sudo. Der Schlüssel von `deploy` ist faktisch root und wird dafür nicht benutzt.
- **PHP und `.htaccess` entfallen.** Das alte WordPress bleibt bei Hostinger unberührt.

### Was gegen einen Server für alles spricht

- Fällt der Server aus, sind Website und API weg. netcup garantiert für VPS [keine Mindestverfügbarkeit](https://www.netcup.com/de/server/vps), die 99,9 % gelten dort nur für Root-Server.
- Last oder ein Angriff auf die Website trifft auch die API.
- Ein Fehler im Caddyfile legt beides lahm.

Es trägt hier trotzdem: Server, TLS und Updates laufen schon, die Website lässt sich aus dem Repo jederzeit neu ausliefern, und Formular und Web-App brauchen die API ohnehin. Statische Dateien bringen keinen neuen Programmcode auf den Server. Den Fehler im Caddyfile fangen CI und `caddy validate` ab.

### Alternativen

| Weg                                                                            | Preis (24.12.2026)                                                                               | Warum nicht                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [netcup Webhosting 1000](https://www.netcup.com/en/hosting/hosting-comparison) | 2,69 € brutto im Monat, 12 Monate Laufzeit, eine .de-Domain enthalten                            | Trennt Website und API, `.htaccess` könnte wohl bleiben. Kostet aber sofort Geld und braucht einen zweiten Deploy-Weg. Ob SSH enthalten ist, sagt die Seite widersprüchlich. Bleibt Kandidat für Mail und Domain |
| [Hetzner Webhosting](https://www.hetzner.com/de/webhosting) S                  | 1,90 € brutto im Monat, Domain extra ab 5,83 € im Jahr                                           | Ohne SSH, damit kein Deploy wie heute. SSH gibt es erst ab L für 9,90 €                                                                                                                                          |
| Bei Hostinger bleiben                                                          | bis Vertragsende 2027 bezahlt, danach ca. 11 USD im Monat laut [kosten.md](../phase-0/kosten.md) | Geringster Aufwand heute, aber ein zweiter Umzug und das PHP-Skript bliebe                                                                                                                                       |
| Objektspeicher mit CDN                                                         | nicht ermittelt                                                                                  | Ein weiterer Auftragsverarbeiter ohne Bedarf bei dieser Größe                                                                                                                                                    |

**Kipppunkt:** Die Website fällt wiederholt durch API-Deploys oder Serverlast aus, oder netcup drosselt den Verkehr. Dann zieht die statische Website in den Webspace des Mail-Pakets um. Der Preis dafür sind ein zweiter Deploy-Weg und ein Formular über CORS.

## Zielbild

| Hostname                 | Verhalten                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `goldsteinpt.de`         | Dateien aus `live`, Formular an die API, `/app` als Web-App                                               |
| `www.goldsteinpt.de`     | 301 auf `https://goldsteinpt.de` mit Pfad und Query                                                       |
| `staging.goldsteinpt.de` | Dateien aus `staging`, gleiche Regeln, dazu `X-Robots-Tag: noindex, nofollow`. Formular antwortet mit 503 |
| `api.goldsteinpt.de`     | unverändert                                                                                               |

- **Dateien:** `/srv/goldstein-web/live` und `/srv/goldstein-web/staging`, zusammen read-only in den Caddy-Container gemountet. Bewusst nicht unter `/srv/goldstein`, dort liegen die Geheimnisse, und restic sichert den ganzen Ordner. Ordner 755, Dateien 644: Caddy läuft ohne Capabilities und liest wie ein fremder Benutzer.
- **Gemeinsame Regeln** stehen in einem Snippet für live und Staging. Damit prüft Staging auch die Live-Regeln.
- **Staging ohne Passwort** wie bisher (Entscheidung vom 03.12.2026). Es zeigt nur, was bald öffentlich ist. Das 503 verhindert, dass Testanfragen echte Mails auslösen.
- **Start entkoppeln:** `depends_on: api: service_healthy` bei Caddy entfällt. Sonst kann nach einem missglückten API-Deploy auch die Website nicht starten.

### Zertifikate

Let's Encrypt prüft über [Port 80 oder 443](https://caddyserver.com/docs/automatic-https). Für `goldsteinpt.de` geht das erst, wenn DNS auf den Server zeigt. Vorher würde Caddy vergeblich anfragen: Erlaubt sind [5 Fehlversuche je Name und Stunde](https://letsencrypt.org/docs/rate-limits/), und Caddy wartet nach Fehlern immer länger, bis zu einem Tag.

Deshalb steht in den neuen Blöcken `tls {$LIVE_TLS}` und `tls {$STAGING_TLS}`. Caddy ersetzt [Umgebungsvariablen vor dem Lesen der Datei](https://caddyserver.com/docs/caddyfile/concepts).

1. Vor der Umstellung gilt `internal`: Caddy nimmt ein [eigenes Zertifikat](https://caddyserver.com/docs/caddyfile/directives/tls), die Seite lässt sich unter dem echten Namen prüfen.
2. Nach der Umstellung gilt `force_automate`: Caddy holt das echte Zertifikat.
3. Nach dem Livegang wird `force_automate` die Vorgabe in `compose.yaml`, damit ein neu aufgebauter Server ohne Handgriff startet.

Zwischen DNS-Änderung und Zertifikat sehen Besucher mit neuem DNS eine Warnung, geschätzt wenige Minuten. Ohne Lücke ginge es mit einem vorab per TXT-Eintrag geholten Zertifikat. Für eine Seite dieser Größe lohnt der Aufwand nicht, ein ruhiger Zeitpunkt reicht.

## Übersetzung der `.htaccess`

| Regel heute                                                           | In Caddy                                      | Worauf achten                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTPS erzwingen                                                       | eigener Block `http://…` mit `redir … 301`    | Caddys automatische Umleitung nimmt [308](https://caddyserver.com/docs/caddyfile/directives/redir), `pruefen.sh` erwartet 301. Die Zertifikatsprüfung stört der Block nicht, sie läuft [vor den eigenen Regeln](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/server.go) |
| `www` entfernen                                                       | eigener Block mit `redir` und `{uri}`         | braucht ein eigenes Zertifikat                                                                                                                                                                                                                                                                 |
| 301-Liste, Avada-Reste, Yoast-Sitemaps                                | `path_regexp` und `redir … 301`               | Apache behält die Query, in Caddy `{?query}` anhängen                                                                                                                                                                                                                                          |
| Schrägstrich am Ende (macht Apache selbst)                            | macht `file_server` selbst                    | [308 statt 301](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/fileserver/staticfiles.go), die Query bleibt. Als Abweichung akzeptiert                                                                                                                                    |
| `/feed/` liefert `/feed.xml`                                          | `rewrite`                                     | Content-Type `application/rss+xml; charset=utf-8` setzen                                                                                                                                                                                                                                       |
| UTF-8 für `.xml` und `.txt`                                           | `header Content-Type`                         | im Probelauf prüfen                                                                                                                                                                                                                                                                            |
| 410 für WordPress-Pfade                                               | `respond 410`                                 |                                                                                                                                                                                                                                                                                                |
| `ErrorDocument 404`                                                   | `handle_errors` mit `/404.html`               | `file_server` [behält den Status 404](https://caddyserver.com/docs/caddyfile/directives/handle_errors). Sicherheits-Header im Probelauf auch auf der 404-Seite prüfen                                                                                                                          |
| CSP und Sicherheits-Header                                            | `header` im Snippet                           | nur für Dateien, nicht für `/kontakt`: Die API setzt eigene Header, sonst stehen sie doppelt da                                                                                                                                                                                                |
| Cache `no-cache` für HTML, XML, TXT                                   | Vorgabe für alles ohne eigene Regel           | `/blog/` endet nicht auf `.html`, eine Regel nur nach Endung greift dort nicht                                                                                                                                                                                                                 |
| Cache ein Jahr für Dateien mit Hash, 30 Tage für Bilder und Schriften | `header` mit `path_regexp` **und** `file`     | nur für vorhandene Dateien, sonst bleibt eine Fehlerseite ein Jahr im Browser                                                                                                                                                                                                                  |
| Kein Verzeichnislisting                                               | Vorgabe von `file_server`                     |                                                                                                                                                                                                                                                                                                |
| Punktdateien (sperrt Apache für `.ht*` selbst)                        | 404 für `/.*` und `*.php`                     | Caddy [versteckt Punktdateien nicht](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/fileserver/staticfiles.go) und würde PHP als Text zeigen. Die 410-Regeln gehen vor                                                                                                    |
| zwei Regeln für `kontakt.php`                                         | `reverse_proxy api:3000` für genau zwei Pfade | ist die API nicht erreichbar: 503 mit JSON statt 502, dann zeigt das Formular die Telefonnummer                                                                                                                                                                                                |

### Web-App unter `/app`

- `/app` leitet auf `/app/` um. Vorhandene Dateien gehen direkt raus, alles andere bekommt `index.html` (`try_files`).
- Alle Sicherheits-Header der Website gelten auch hier, nur die CSP ist eine andere.
- `index.html` immer `no-cache`. `immutable` nur für vorhandene Dateien mit `-<32 Hexzeichen>.js`. Eine fehlende Datei liefert sonst `index.html` unter einer JS-Adresse, die ein Jahr im Cache bleibt.
- Die CSP zieht in ein Snippet `(app_csp)` im Caddyfile und steht nur noch dort. `apps/app/scripts/check-csp.mts` und `tools/e2e/scripts/serve.ts` lesen sie heute aus der `.htaccess` und müssen auf das Snippet umgestellt werden, nicht auf die erste CSP im Caddyfile. In Turborepo gehört das Caddyfile zu den Eingaben des App-Builds, sonst überspringt der Cache die Prüfung.

### Nachweis

`pruefen.sh` läuft dreimal: im Probelauf der CI (`api-image.yml`), gegen Staging und gegen live. Damit es ohne DNS geht, nimmt es zusätzliche curl-Optionen an, etwa `--connect-to` und `--insecure`. Neu zu prüfen sind Query bei Weiterleitungen, `www`, Yoast-Sitemaps, Cache-Header für HTML, Hash-Dateien und fehlende Dateien, Header der 404-Seite, Punktdateien, `/app` und eine unbekannte Route darunter.

## Deploy

**Upload.** Benutzer `web` mit zwei Schlüsseln, je einer für live und Staging. Jeder ist in `authorized_keys` mit `restrict` und `rrsync -wo -munge <Ordner>` auf seinen Ordner beschränkt. [`rrsync`](https://github.com/RsyncProject/rsync/blob/master/support/rrsync) erlaubt damit nur Schreiben, entschärft Symlinks und lässt je Ordner nur einen Lauf zu. In GitHub liegen die Schlüssel in den Umgebungen `staging` und `production`, beide nur für `main`, `production` mit Freigabe. `production` gibt es noch nicht: Sie muss vor dem ersten Lauf angelegt sein, sonst entsteht sie ohne Freigaberegel.

**Kein Release-Ordner mit Symlink.** Caddy folgt [Symlinks auch aus dem Webroot hinaus](https://caddyserver.com/docs/caddyfile/directives/file_server). Ein untergeschobener Symlink könnte auf `/data` mit den privaten TLS-Schlüsseln zeigen. Stattdessen lädt `rsync` ohne `-l`, mit `--delay-updates --delete-delay`: Neue Dateien werden erst am Ende getauscht, alte danach gelöscht. Für Sekundenbruchteile kann der Stand gemischt sein, das ist vertretbar. Vor dem Löschen prüft der Workflow, dass `dist/index.html` existiert. Zurück geht es, indem der alte Stand erneut ausgeliefert wird.

**Caddyfile.** Es kommt weiter über „API deploy“ auf den Server, wird dort heute aber **nicht aktiv**: `deploy.sh` ruft nur `docker compose up -d` auf, und Compose erstellt Container nur bei [geänderter Konfiguration oder neuem Image](https://docs.docker.com/reference/cli/docker/compose/up/) neu. Ein Fehler fiele erst beim nächsten Neustart auf und träfe dann auch die API. `deploy.sh` prüft die neue Datei deshalb mit `caddy validate` in einem Einmal-Container und startet Caddy danach neu. Scheitert die Prüfung, bricht der Deploy vor den Migrationen ab.

**Reihenfolge ohne Störung der API:**

1. `web`, Ordner und Schlüssel anlegen. Ein eigenes kleines Skript macht das, nicht ein zweiter Lauf der ganzen Grundeinrichtung mit `full-upgrade`. `AllowUsers` und der Benutzer kommen zusätzlich in `grundeinrichtung.sh`, für einen Neuaufbau.
2. `deploy.sh` absichern: Sperre mit `flock`, Lauf unabhängig von der SSH-Sitzung, Prüfung des Caddyfiles.
3. „API deploy“ mit neuem Mount und neuen Blöcken. Caddy wird einmal neu erstellt, die API ist dabei wenige Sekunden nicht erreichbar.
4. Staging hochladen und prüfen, danach live.

## Kontaktformular über die API

Verglichen wurden `apps/api/src/routes/kontakt.ts` und `kontakt.php`.

| Punkt                                                                 | Ergebnis                                                                                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Felder, Honeypot, ALTCHA, 5 Anfragen pro Stunde, 30 Rätsel pro Minute | gleich                                                                                                                  |
| Speicherung                                                           | Die API speichert die Anfrage **nicht**, auch nicht in der Datenbank. Die Mail ist die einzige Kopie                    |
| Zähler und benutzte Rätsel                                            | im Arbeitsspeicher statt in Dateien, nach einem Neustart leer. Vertretbar. Die IP steht dort im Klartext statt als HMAC |
| CORS, CSP                                                             | entfällt durch dieselbe Adresse, `connect-src 'self'` reicht                                                            |
| Fehlertexte                                                           | gleich, außer beim Rate-Limit. Die Website zeigt ohnehin eigene Texte                                                   |

**Das fehlt:**

1. Scheitert der Versand, antwortet die API mit 500. Das Formular rät dann zu einem späteren Versuch. Mit 503 zeigt es die Telefonnummer.
2. Der Mailtext behauptet noch „Die Person hat der Verarbeitung … zugestimmt“. Seit PR #223 gibt es keine Einwilligung mehr, Rechtsgrundlage ist die Vertragsanbahnung. Der Satz entfällt.
3. Kurze Zeitlimits für SMTP, sonst wartet der Besucher lange, wenn netcup den Mailversand sperrt.
4. Ohne JavaScript sendet das Formular per POST an die Seite selbst. Das hat nie funktioniert, Caddy antwortet darauf aber mit [405](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/fileserver/staticfiles.go) statt mit der Seite. Ein `noscript`-Hinweis mit Telefon und Mailadresse schließt die Lücke.

**Ohne SMTP-Zugang zum Livegang:** Die Website wird mit leerem `PUBLIC_CONTACT_ENDPOINT` gebaut. Das Formular verweist dann aufs Telefon, das kann der Code schon. `pruefen.sh` braucht dafür einen Schalter, live verlangt es sonst 200 für das Rätsel. Die Bestätigungsmails der App gehen ohne SMTP auch nicht raus, die Web-App bleibt dann aus (`mit_app = false`).

## Umschaltplan

**E** = Aufsichtsrat (hPanel, Freigaben, sudo auf dem Server), **D** = devops, **Q** = qa-tester.

| #   | Schritt                                                                                                                                             | Wer               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| 1   | Tickets A bis D gemergt. `web` und Ordner auf dem Server angelegt, Schlüssel und Umgebungen in GitHub                                               | D, E              |
| 2   | „API deploy“, danach `https://api.goldsteinpt.de/health` prüfen                                                                                     | E gibt frei, D    |
| 3   | Zone in hPanel sichern (Screenshot oder Export). TTL von `@`, `www` und `staging` auf 300 senken, dann die alte TTL abwarten, mindestens 24 Stunden | E                 |
| 4   | `staging` umstellen (Tabelle unten), `STAGING_TLS` umschalten, Workflow „Staging“, `pruefen.sh`                                                     | E, D, Q           |
| 5   | SMTP-Passwort in `api.env` eintragen, Testmail über die API                                                                                         | E, D              |
| 6   | „Website live“ auf den Server laden, noch ohne DNS. Prüfen mit `--connect-to` auf die IPv4 und die IPv6                                             | E gibt frei, D, Q |
| 7   | Restlaufzeit des Zertifikats auf dem alten goldsteinpt.de notieren. Sie begrenzt den Rückweg                                                        | D                 |
| 8   | **Livegang**, unter der Woche zu ruhiger Zeit: `@` A **und** AAAA ändern                                                                            | E                 |
| 9   | Zeigen die Nameserver die neuen Werte: `LIVE_TLS` auf `force_automate`, `docker compose up -d caddy`. Zertifikat für `@` und `www` abwarten         | D                 |
| 10  | `pruefen.sh https://goldsteinpt.de` über IPv4 und IPv6, beide Formulare absenden, Mail bei info@ prüfen, auch im Spam                               | Q, E              |
| 11  | Sitemap `https://goldsteinpt.de/sitemap_index.xml` in der Search Console neu einreichen                                                             | E                 |
| 12  | Nach einer Woche ohne Störung TTL auf 3600                                                                                                          | E                 |

### DNS am Umschalttag

Werte aus `live-analyse.md`, am Tag selbst gilt, was in hPanel steht.

| Typ   | Name      | Heute                           | Neu                                                         | TTL |
| ----- | --------- | ------------------------------- | ----------------------------------------------------------- | --- |
| A     | `@`       | 82.198.227.192                  | IPv4 des Servers, wie bei `api`                             | 300 |
| AAAA  | `@`       | 2a02:4780:3f:2169:0:182b:ea93:2 | IPv6 des Servers, wie bei `api`                             | 300 |
| `www` | `www`     | zeigt auf goldsteinpt.de        | unverändert, wenn CNAME. Hat es eigene A/AAAA, beide ändern | 300 |
| A     | `staging` | Webspace bei Hostinger          | IPv4 des Servers (Schritt 4)                                | 300 |
| AAAA  | `staging` | Webspace bei Hostinger          | IPv6 des Servers (Schritt 4)                                | 300 |

**Unverändert bleiben** `api`, die Nameserver, MX (mx1 und mx2.hostinger.com), SPF, DKIM, `_dmarc`, `autodiscover` und der TXT-Eintrag der Search Console.

- Bleibt der alte AAAA-Eintrag stehen, landen Besucher mit IPv6 weiter beim WordPress, und das Zertifikat kann scheitern.
- Steht bei `@` statt A und AAAA ein ALIAS oder CNAME auf ein Hostinger-CDN, wird er durch A und AAAA ersetzt.
- Gibt es CAA-Einträge, müssen sie Let's Encrypt erlauben. `api` hat bereits ein Zertifikat, das spricht dafür.

### Rückweg

- **Fehler in der Website:** den vorigen Stand erneut ausliefern.
- **Fehler am Server:** `@` A und AAAA auf die alten Werte, nach etwa 5 Minuten zeigt die Domain wieder das WordPress. MX war nie betroffen.
- **Grenze:** Hostinger kann das alte Zertifikat vermutlich nicht erneuern, solange DNS woanders hinzeigt (Annahme). Nach dessen Ablauf muss es nach dem Zurückstellen erst neu ausgestellt werden. Wegen HSTS können Besucher eine Warnung in dieser Zeit nicht übergehen.
- **Ende des Rückwegs:** mit dem Löschen des WordPress.

### Vom Aufsichtsrat gebraucht

| Was                                                       | Wofür                                                                                  | Wann                 |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------- |
| hPanel, DNS-Zone                                          | Sicherung, TTL, `staging`, `@`                                                         | Schritte 3, 4, 8, 12 |
| Postfach `noreply@goldsteinpt.de` und sein Passwort       | `SMTP_URL`, Formular und Mails der App. Direkt auf dem Server eintragen, nicht im Chat | Schritt 5            |
| netcup SCP                                                | Firewall-Regel „netcup Mail block“ entfernen, falls sie noch greift                    | Schritt 5            |
| Einmal sudo als `elhan`                                   | Benutzer `web` anlegen                                                                 | Schritt 1            |
| Umgebung `production` in GitHub mit Freigaberegel         | schützt den Livegang                                                                   | Schritt 1            |
| Freigabe des Livegangs                                    | Einzelentscheidung                                                                     | Schritt 8            |
| Mail-Paket bestellen, Transfer-Code (AuthInfo) aus hPanel | Umzug von Mail und Domain                                                              | später               |

### Folgen für den Umzug von Mail und Domain

`umzug-hostinger.md` schrumpft: Website, Staging, Deploy und Formular sind dann schon umgezogen. Übrig bleiben Postfächer, alte Mails, `SMTP_URL` und der Transfer. In der neuen Zone zeigen `@`, `www`, `staging` und `api` auf den Server, nur MX, SPF und DKIM kommen vom neuen Anbieter. Hostinger wird erst gekündigt, wenn Mail und Domain eine Woche beim neuen Anbieter laufen: Mit dem Vertrag enden auch Postfächer und DNS.

## Betrieb

- **Last:** Der Speicher ist der Engpass (ADR 0016), statische Dateien brauchen davon wenig. netcup nennt den [Traffic als enthalten](https://www.netcup.com/en/server/vps). Vergleichsseiten berichten von einer Drosselung auf 200 Mbit/s ab 2 TB in 24 Stunden, auf der Seite von netcup steht das nicht. Beispielrechnung: 1.000 Aufrufe am Tag mit je 10 MB sind 10 GB.
- **Überwachung:** heute gibt es keine von außen. Ein geplanter GitHub-Workflow prüft alle zwei Stunden Startseite, `/kontakt/challenge`, `/health` und die Restlaufzeit der Zertifikate, GitHub meldet Fehler per Mail. Das kostet nichts, aber GitHub startet geplante Läufe nicht pünktlich. Ob Mails ankommen, zeigt nur eine Testanfrage, einmal im Monat.
- **Sicherung:** Die Website braucht keine, sie entsteht aus dem Repo, Zertifikate holt Caddy neu. Formular-Anfragen liegen nur im Postfach und sind deshalb auch später nicht in der Server-Sicherung. Für Konten und Trainingsdaten gilt: Die Sicherung wird bewusst später eingerichtet, das Risiko ist angenommen. Sie sollte laufen, bevor `/app` öffentlich wird.
- **IP-Adressen in Protokollen:** Zugriffe protokolliert Caddy nicht. Bei Fehlern ab Status 500 schreibt es aber die ganze Anfrage mit [IP-Adresse und Kopfzeilen](https://github.com/caddyserver/caddy/blob/v2.11.9/modules/caddyhttp/marshalers.go). Die Datenschutzerklärung sagt, die Protokolle enthielten keine IP-Adressen. Ein Filter im globalen `log`-Block entfernt diese Felder.

## Personenbezogene Daten und Vertrauensgrenzen

| Grenze                | Daten                                    | Schutz                                                   |
| --------------------- | ---------------------------------------- | -------------------------------------------------------- |
| Browser zu Caddy      | IP-Adresse, Browser, Formulardaten       | TLS, keine Zugriffsprotokolle, Filter im Fehlerprotokoll |
| Caddy zu API          | Formulardaten, nur zwei Pfade            | internes Docker-Netz                                     |
| API zu Hostinger SMTP | Name, Telefon, E-Mail, Trainingsziel     | TLS, keine Speicherung                                   |
| GitHub zu Server      | keine, aber Schreibrecht auf die Website | `rrsync` je Ordner, getrennt von `deploy`                |

**Auftrag für Datenschutzerklärung und Verarbeitungsverzeichnis** (Umsetzung durch `frontend`, Prüfung durch `compliance`):

- 3.1: Die Website liegt bei netcup in Nürnberg statt bei Hostinger. Der Satz über die Server-Protokolle von Hostinger entfällt, neu gilt der tatsächliche Stand nach dem Filter. Die Anschrift von Hostinger zieht in Abschnitt 5 um, der heute auf 3.1 verweist.
- 3.3: Die Anfrage läuft über unseren Server bei netcup ins Postfach bei Hostinger. Die Zähler liegen mit der IP-Adresse höchstens eine Stunde im Arbeitsspeicher, nicht als HMAC auf der Platte. Aufbewahrung im Speicher vorher am Code prüfen.
- 5: netcup für Website und App, Hostinger nur noch für Postfächer und Mailversand. Hetzner und die nächtliche Sicherung stehen dort als laufend, obwohl beides noch nicht eingerichtet ist: Text an den Stand zum Livegang anpassen.
- Verarbeitungsverzeichnis: Liste der Auftragsverarbeiter, Tätigkeit 1 (Empfänger, Löschung) und Tätigkeit 2 (Empfänger, Zähler).
- Der Aufsichtsrat hat bestätigt, dass die AV-Verträge vorliegen. Der mit netcup muss auch die Website abdecken.

## Konsequenzen

- Keine neuen Kosten, eine Sprache weniger, ein Zugang weniger bei Hostinger.
- Ein Ausfall des Servers trifft jetzt auch die Website. Ein Neustart nach Updates um 04:30 unterbricht sie etwa eine Minute.
- Änderungen an Weiterleitungen und Headern brauchen einen „API deploy“, nicht mehr nur einen Website-Deploy.
- Das alte WordPress bleibt unter der IP von Hostinger erreichbar und enthält alte Anfragen. Nach vier Wochen wird es mit Zustimmung von Furkan gelöscht (`website-live.md`).

## Auflagen vor dem Livegang

1. `caddy validate` und Neustart von Caddy im Deploy, Probelauf der CI mit allen Hostnamen grün.
2. Eigener Benutzer `web` mit beschränkten Schlüsseln, Umgebung `production` mit Freigabe.
3. A und AAAA gemeinsam umstellen, über IPv4 und IPv6 prüfen.
4. Versandfehler zeigen die Telefonnummer, Testmail bei info@ angekommen. Oder bewusst ohne Formular starten.
5. Datenschutztexte passen zu Hoster, Formular und Protokollen.

## Umsetzung

Jedes Ticket endet mit einem Merge erst nach APPROVED von `qa-tester`.

| Ticket                      | Ziel                                                                                   | Dateien                                                                                                                                                                                                                                        | Rollen                                                     | Fertig, wenn                                                                                                                                       | Nach                  |
| --------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| **A** Caddy und `deploy.sh` | Caddy kann Website, Staging und `/app` ausliefern, Änderungen werden geprüft und aktiv | `infra/server/` (`Caddyfile`, `compose.yaml`, `compose.probe.yaml`, `deploy.sh`), `api-image.yml`, `api-deploy.yml`, `tools/staging/pruefen.sh`, `check-csp.mts`, `serve.ts`, `turbo.json`                                                     | `devops`, `secops`, `compliance`, `qa-tester`              | `pruefen.sh` mit den neuen Fällen läuft in der CI gegen den Probelauf, ein kaputtes Caddyfile bricht den Deploy ab, die API-Prüfungen bleiben grün | –                     |
| **B** Upload                | Eigener Benutzer und Workflows für den Server, PHP weg                                 | neues Skript in `infra/server/`, `grundeinrichtung.sh`, `staging.yml`, `website-live.yml`, neuer Workflow zur Überwachung, beide `.htaccess`, `kontakt.php` und sein Test, Runbooks `server.md`, `staging.md`, `website-live.md`, `go-live.md` | `devops`, `secops`, `compliance`, `qa-tester`              | Mit jedem Schlüssel lässt sich nur der eigene Ordner beschreiben, keine Shell und kein Lesen, Symlinks kommen nicht an                             | A, PR #223            |
| **C** Formular              | 503 bei Versandfehler, richtiger Mailtext, Zeitlimits, Hinweis ohne JavaScript         | `apps/api/src/routes/kontakt.ts`, `mail.ts`, `apps/api/test/kontakt.test.ts`, `ContactForm.astro`                                                                                                                                              | `backend`, `frontend`, `secops`, `compliance`, `qa-tester` | Tests für jeden der vier Punkte, Protokoll ohne Formulardaten                                                                                      | PR #223               |
| **D** Datenschutztexte      | Texte und Verzeichnis passen zum neuen Stand                                           | `datenschutzerklarung.html`, `apps/website/src/content/legal/README.md`, `verarbeitungsverzeichnis.md`                                                                                                                                         | `frontend`, `compliance`, `qa-tester`                      | `compliance` hat jeden Punkt des Auftrags oben geprüft                                                                                             | PR #223, Filter aus A |
| **E** Umschalten            | Schritte 1 bis 12, erst Staging, dann live                                             | keine, danach Vorgabe für `force_automate` in `compose.yaml`                                                                                                                                                                                   | `devops`, `secops`, `compliance`, `qa-tester`              | Schritt 10 grün, Testmail angekommen                                                                                                               | A bis D, Zugänge      |
| **F** Mail und Domain       | Hostinger wird überflüssig                                                             | `umzug-hostinger.md`, `kosten.md`                                                                                                                                                                                                              | `devops`, `compliance`, `secops`, `qa-tester`              | eine Woche Betrieb beim neuen Anbieter, danach Kündigung                                                                                           | E, Mail-Paket         |

A und C laufen parallel. D kann mit dem Text beginnen, sobald der Filter in A feststeht. B folgt auf A. Der Merge von B stellt den Workflow „Staging“ um: Bis Schritt 4 bleibt das Staging bei Hostinger auf dem letzten Stand stehen.

## Annahmen, noch zu prüfen

- `rrsync` liegt in Debian 13 unter `/usr/bin/rrsync` und nimmt die Optionen der Workflows an (Ticket B).
- Der Neustart von Caddy lädt das ausgetauschte Caddyfile, obwohl es als einzelne Datei gemountet ist (Ticket A, im Probelauf).
- `tls force_automate` holt das öffentliche Zertifikat auch nach vorherigem `internal` sofort (Ticket A, spätestens beim Umstellen von Staging).
- Der Mailversand über Port 465 ist bei netcup frei (Schritt 5).
