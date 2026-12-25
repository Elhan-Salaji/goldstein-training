# Staging

https://staging.goldsteinpt.de zeigt den aktuellen Stand von `main`. Die Seite liegt auf dem eigenen Server in `/srv/goldstein-web/staging`, Caddy liefert sie aus (ADR 0017).

Bis zum Umschalttag (Umschaltplan in ADR 0017, Schritt 4) steht die Repository-Variable `WEBSITE_ZIEL` noch nicht auf `server`. Der Workflow baut dann nur, der Lauf heißt „Staging: nur Build, Upload ÜBERSPRUNGEN“, und das Staging bei Hostinger bleibt auf seinem letzten Stand.

## Ablauf

1. Push auf `main`, der die Website betrifft, startet den Workflow `Staging`.
2. Er baut die Website wie für live und sperrt Suchmaschinen aus (`robots.txt` mit `Disallow: /`, den Header `X-Robots-Tag: noindex, nofollow` setzt Caddy).
3. `tools/staging/hochladen.sh` lädt den Build mit `rsync` hoch. Fehlt `index.html`, passiert nichts. Neue Dateien werden erst am Ende getauscht, alte danach gelöscht, Symlinks gehen nicht mit. Bei Verbindungs- und Zeitfehlern versucht es das Skript bis zu dreimal (Pausen 15 s und 45 s). Nennt das Log den Hostkey (`Host key verification failed` oder `REMOTE HOST IDENTIFICATION HAS CHANGED`), den Job nicht neu starten, sondern erst den Fingerabdruck des Servers prüfen.
4. `tools/staging/pruefen.sh` prüft auf dem Server Statuscodes, Weiterleitungen, Cache und Sicherheits-Header. Schlägt eine Prüfung fehl, wird der Workflow rot.

Von Hand: GitHub → Actions → Staging → Run workflow.

## Zugang

Der SSH-Schlüssel darf nur in den Staging-Ordner schreiben: keine Shell, kein Lesen, keine Weiterleitungen (`tools/staging/upload-pruefen.sh` belegt das in der CI). Die GitHub-Umgebung `staging` lässt nur `main` zu und hält die Secrets `WEB_SSH_KEY`, `WEB_SSH_HOST` und `WEB_KNOWN_HOSTS`. Einrichten: [server.md](server.md), Abschnitt „Upload der Website“.

Die Seite hat keinen Passwortschutz (Entscheidung Elhan, 03.12.2026). Das Formular ist auf Staging abgeschaltet.

Den früheren Zugang zu Hostinger direkt nach dem Merge entfernen ([server.md](server.md), „Vom Aufsichtsrat einmalig zu tun“). Die Staging-Kopie bei Hostinger wird vor der Kündigung gelöscht ([website-live.md](website-live.md), „Löschen bei Hostinger“).

## Schlüssel tauschen

1. Neues Paar wie in [server.md](server.md) erzeugen.
2. `upload-benutzer.sh` mit beiden öffentlichen Schlüsseln erneut ausführen. Es ersetzt `authorized_keys`, der alte Schlüssel gilt danach nicht mehr.
3. `gh secret set WEB_SSH_KEY --env staging < ~/.ssh/goldstein_web_staging`
4. Workflow `Staging` von Hand starten.
