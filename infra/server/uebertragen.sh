#!/usr/bin/env bash
# Überträgt die Server-Dateien aus dem Repo mit den Rechten, die der Server
# braucht (#176). Ziel ist ein rsync-Ziel: beim Deploy deploy@<host>:/srv/goldstein/,
# beim Probelauf in der CI ein lokaler Ordner. Die Geheimnisse (*.env, ssh/)
# fasst es nicht an.
#
#   RSYNC_RSH="ssh -i …" uebertragen.sh deploy@<host>:/srv/goldstein/
#   uebertragen.sh "$RUNNER_TEMP/server/"
#
# Braucht rsync 3 wegen --chmod, also Linux. Das rsync von macOS kann das nicht.
set -euo pipefail
ziel="${1:?Ziel fehlt, z. B. deploy@<host>:/srv/goldstein/}"
ziel="${ziel%/}"
cd "$(dirname "$0")"

rsync -rt --chmod=F640 compose.yaml "$ziel/"
# Caddy liest das Caddyfile im Container als root ohne Capabilities, also wie
# ein fremder Benutzer. Ohne Leserecht für alle startet Caddy nicht.
# Unter anderem Namen: deploy.sh prüft die Datei, erst dann ersetzt sie die alte.
rsync -rt --chmod=F644 Caddyfile "$ziel/Caddyfile.neu"
rsync -rt --chmod=F750 deploy.sh einrichten.sh "$ziel/"
rsync -rt --delete --chmod=D750,F750 sicherung/ "$ziel/sicherung/"
rsync -rt --delete --chmod=D750,F640 systemd/ "$ziel/systemd/"
