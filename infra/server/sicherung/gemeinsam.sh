# Gemeinsame Teile von sichern.sh und pruefen.sh. Wird eingebunden, nicht ausgeführt.
# shellcheck shell=bash

cd "${GOLDSTEIN_DIR:-/srv/goldstein}" || exit 1

wert() { sed -n "s/^$1=//p" "$2" | tail -1; }

# restic im Container. Die Storage Box spricht SFTP auf Port 23. Schlüssel und
# known_hosts liegen in ./ssh (Runbook docs/runbooks/server.md).
restic() {
  local ziel port
  ziel="$(wert STORAGEBOX sicherung.env)"
  port="$(wert STORAGEBOX_PORT sicherung.env)"
  docker compose run --rm -T restic \
    -o sftp.command="ssh -i /schluessel/storagebox -p ${port:-23} -o UserKnownHostsFile=/schluessel/known_hosts -o StrictHostKeyChecking=yes -o BatchMode=yes $ziel -s sftp" \
    "$@"
}
