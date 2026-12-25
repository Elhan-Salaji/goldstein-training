#!/usr/bin/env bash
# Lädt einen Website-Build als Benutzer "web" auf den Server (ADR 0017). Der
# SSH-Schlüssel ist dort auf seinen Ordner beschränkt. Genutzt von staging.yml,
# website-live.yml und upload-pruefen.sh.
#
#   SSH_KEY=… SSH_HOST=… KNOWN_HOSTS=… [MIT_APP=true] hochladen.sh <Ordner>
set -euo pipefail
ordner="${1:?Ordner mit dem Build fehlt}"
ordner="${ordner%/}"
# shellcheck source=tools/staging/wiederholen.sh
source "$(dirname "$0")/wiederholen.sh"

# Fehlt eines, ist die GitHub-Umgebung nicht (fertig) angelegt.
for name in SSH_KEY SSH_HOST KNOWN_HOSTS; do
  if [[ -z "${!name:-}" ]]; then
    echo "::error::$name ist leer, Secrets der Umgebung prüfen (docs/runbooks/server.md). Nichts hochgeladen." >&2
    exit 1
  fi
done

# rsync löscht auf dem Server, was im Build fehlt. Ein leerer oder halber Build
# nähme die Website vom Netz.
seiten=(index.html)
if [[ "${MIT_APP:-}" == true ]]; then
  seiten+=(app/index.html)
fi
for seite in "${seiten[@]}"; do
  if [[ ! -s "$ordner/$seite" ]]; then
    echo "::error::$ordner/$seite fehlt, nichts hochgeladen." >&2
    exit 1
  fi
done

# Schlüssel und known_hosts verschwinden bei jedem Ende, auch bei Fehlern.
geheim="$(mktemp -d)"
trap 'rm -rf -- "${geheim:?}"' EXIT
(
  umask 077
  printf '%s\n' "$SSH_KEY" >"$geheim/schluessel"
  printf '%s\n' "$KNOWN_HOSTS" >"$geheim/known_hosts"
)
export RSYNC_RSH="ssh -i $geheim/schluessel -o UserKnownHostsFile=$geheim/known_hosts -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=3"

# Ein Lauf ohne Web-App lässt ein vorhandenes /app stehen: Ausgeschlossenes
# überträgt und löscht rsync nicht. Ohne Schrägstrich am Ende, sonst ersetzte
# eine Datei "app" im Build den Ordner auf dem Server.
ausser=()
if [[ "${MIT_APP:-}" != true ]]; then
  ausser=(--exclude=/app)
fi

# Ohne -l: keine Symlinks auf den Server. Neue Dateien werden erst am Ende
# getauscht, alte danach gelöscht.
wiederholen rsync -rtpz --delay-updates --delete-delay --chmod=D755,F644 \
  ${ausser[@]+"${ausser[@]}"} "$ordner/" "web@$SSH_HOST:./"
