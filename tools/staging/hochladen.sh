#!/usr/bin/env bash
# Lädt einen Website-Build in den Ordner, auf den der SSH-Schlüssel beschränkt
# ist (ADR 0017). Genutzt von staging.yml, website-live.yml und
# upload-pruefen.sh. Die SSH-Befehlszeile kommt aus RSYNC_RSH.
#
#   RSYNC_RSH="ssh -i …" hochladen.sh <Ordner> web@<host>
set -euo pipefail
ordner="${1:?Ordner mit dem Build fehlt}"
ziel="${2:?Ziel fehlt, z. B. web@<host>}"
# shellcheck source=tools/staging/wiederholen.sh
source "$(dirname "$0")/wiederholen.sh"

# rsync löscht auf dem Server, was im Build fehlt. Ein leerer oder halber Build
# nähme die Website vom Netz.
if [[ ! -s "$ordner/index.html" ]]; then
  echo "::error::$ordner/index.html fehlt, nichts hochgeladen." >&2
  exit 1
fi

# Ohne -l: keine Symlinks auf den Server. Neue Dateien werden erst am Ende
# getauscht, alte danach gelöscht.
wiederholen rsync -rtpz --delay-updates --delete-delay --chmod=D755,F644 "${ordner%/}/" "$ziel:./"
