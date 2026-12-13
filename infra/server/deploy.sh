#!/usr/bin/env bash
# Läuft auf dem Server, aufgerufen vom Workflow "API deploy" (#109):
# neues Image eintragen, Rollen und Migrationen, Dienste neu starten.
#
#   deploy.sh goldstein-api:<commit>
#
# Zurück auf eine frühere Version: deploy.sh mit dem alten Image aufrufen.
# Migrationen laufen nur vorwärts, das alte Image muss zum Schema passen.
set -euo pipefail
cd "${GOLDSTEIN_DIR:-/srv/goldstein}"

image="${1:?Image fehlt, z. B. goldstein-api:<commit>}"
if [[ ! "$image" =~ ^goldstein-api:[0-9a-f]{7,40}$ ]]; then
  echo "Unerwarteter Image-Name: $image" >&2
  exit 1
fi
docker image inspect "$image" >/dev/null

vorher="$(sed -n 's/^API_IMAGE=//p' .env)"
sed -i "s|^API_IMAGE=.*|API_IMAGE=$image|" .env
echo "Image: $vorher -> $image"

echo 'Rollen und Migrationen'
docker compose run --rm werkzeug node scripts/db-setup.ts
echo 'Starten'
docker compose up -d --remove-orphans --wait

# Die drei neuesten Images bleiben für ein Zurück, ältere fallen weg. Beim
# ersten Deploy gibt es keine älteren, grep findet dann nichts (#176).
docker image ls goldstein-api --format '{{.Repository}}:{{.Tag}}' |
  { grep -vx "$image" || true; } | tail -n +3 | xargs -r docker rmi
echo 'Fertig.'
