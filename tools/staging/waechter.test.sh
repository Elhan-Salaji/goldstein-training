#!/usr/bin/env bash
# Prüft sicherung/waechter.sh mit echtem Docker Compose: Ein kleiner Container
# schreibt wie die API nach stderr. Aufruf im Repo: tools/staging/waechter.test.sh
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
ordner="$(mktemp -d)"
export COMPOSE_PROJECT_NAME=gt-devops-waechter
# shellcheck disable=SC2329 # ruft nur trap auf
aufraeumen() {
  docker compose --project-directory "$ordner" down >/dev/null 2>&1 || true
  rm -rf "${ordner:?}"
}
trap aufraeumen EXIT
# Kurz nach dem Start prüft der Wächter den Protokoll-Lauf nicht.
echo '600.00 0' >"$ordner/laufzeit"

fehler=0
# api_schreibt <Zeilen>: ein neuer Container, der sie nach stderr schreibt.
api_schreibt() {
  printf '%s\n' "$1" >"$ordner/zeilen"
  cat >"$ordner/compose.yaml" <<'YAML'
services:
  api:
    image: debian:trixie@sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2
    network_mode: none
    environment: [ZEILEN]
    command: ['sh', '-c', 'printf "%s\n" "$$ZEILEN" >&2']
YAML
  ZEILEN="$(<"$ordner/zeilen")" docker compose --project-directory "$ordner" up \
    --force-recreate >/dev/null 2>&1
  rm -f "$ordner/.waechter-stand"
}
# pruefe <Beschreibung> <erwarteter Exit> <erwartete Ausgabe>
pruefe() {
  local ausgabe status=0
  ausgabe="$(GOLDSTEIN_DIR="$ordner" UPTIME_DATEI="$ordner/laufzeit" \
    bash "$repo/infra/server/sicherung/waechter.sh" 2>&1)" || status=$?
  if [[ "$status" == "$2" && "$ausgabe" == "$3" ]]; then
    echo "ok      $1"
  else
    echo "FEHLER  $1 (Exit $status): $ausgabe"
    fehler=1
  fi
}

# Die Zeile, wie apps/api/src/outbox.ts sie schreibt (#304).
zeile() {
  printf '{"level":50,"time":1,"msg":"Mail verworfen, Warteschlange voll"%s,"verworfen":1}' "$1"
}
vorrang='API: Mails mit Vorrang verworfen (etwa Passwort zurücksetzen): 1'

api_schreibt '{"level":30,"msg":"request completed"}'
pruefe 'ohne Meldung still' 0 ''
api_schreibt "$(zeile ',"warteschlange":"vorrang"')"
pruefe 'Vorrang von stderr' 1 "$vorrang"
api_schreibt "$(zeile ',"warteschlange":"sonstige"')
$(zeile '')"
pruefe 'sonstige und ohne Feld' 1 'API: Sonstige Mails verworfen: 2'
DOCKER_HOST=unix:///gibt-es-nicht pruefe 'Compose scheitert' 1 'API-Log nicht lesbar (docker compose logs api).'

exit "$fehler"
