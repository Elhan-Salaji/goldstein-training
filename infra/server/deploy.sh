#!/usr/bin/env bash
# Läuft auf dem Server, aufgerufen vom Workflow "API deploy" (#109):
# Caddyfile prüfen, neues Image eintragen, Rollen und Migrationen, Dienste neu
# starten.
#
#   deploy.sh goldstein-api:<commit>   Lauf starten und auf das Ergebnis warten
#   deploy.sh --status                 Läuft ein Deploy? Wie ging der letzte aus?
#
# Der Lauf hängt nicht an der SSH-Sitzung: Er bekommt eine eigene Sitzung
# (setsid) und schreibt in .deploy.log. Der Aufruf zeigt das Protokoll nur mit.
# Bricht die Verbindung ab, läuft der Deploy zu Ende, das Ergebnis steht in
# .deploy.ergebnis. Ein zweiter Lauf zur selben Zeit endet mit Exit 75.
#
# Zurück auf eine frühere Version: deploy.sh mit dem alten Image aufrufen.
# Migrationen laufen nur vorwärts, das alte Image muss zum Schema passen.
set -euo pipefail
skript="$(realpath "$0")"
cd "${GOLDSTEIN_DIR:-/srv/goldstein}"

sperre=.deploy.lock
protokoll=.deploy.log
ergebnis=.deploy.ergebnis

# Exit 0: letzter Lauf erfolgreich (oder noch keiner), 75: ein Lauf ist aktiv,
# sonst der Exit-Code des letzten Laufs.
status() {
  local stand code
  if ! flock -n "$sperre" true; then
    tail -n 20 "$protokoll"
    echo "Ein Deploy läuft: $(cat "$ergebnis")"
    return 75
  fi
  if [[ ! -f "$ergebnis" ]]; then
    echo 'Noch kein Deploy.'
    return 0
  fi
  tail -n 20 "$protokoll"
  stand="$(cat "$ergebnis")"
  if [[ ! "$stand" =~ ^beendet\ exit=([0-9]+) ]]; then
    echo "Abgebrochen ohne Ergebnis (Neustart des Servers oder Prozess beendet): $stand"
    return 1
  fi
  code="${BASH_REMATCH[1]}"
  echo "$stand"
  return "$code"
}

lauf() {
  local image="$1" vorher datei summe
  trap '' HUP PIPE
  trap 'exit 130' INT
  trap 'exit 143' TERM
  # shellcheck disable=SC2064 # Image jetzt einsetzen
  trap "printf 'beendet exit=%s image=%s um=%s\n' \"\$?\" '$image' \"\$(date -Is)\" >'$ergebnis'" EXIT

  docker image inspect "$image" >/dev/null

  # uebertragen.sh legt ein neues Caddyfile daneben ab. Erst nach der Prüfung
  # ersetzt es das alte: Ein fehlerhaftes Caddyfile am Platz des alten legte
  # beim nächsten Neustart API und Website lahm.
  datei=Caddyfile
  if [[ -f Caddyfile.neu ]]; then
    datei=Caddyfile.neu
  fi
  echo "$datei prüfen"
  # -v auf dasselbe Ziel ersetzt den Mount aus compose.yaml. Auf einem neuen
  # Server gibt es ./Caddyfile noch nicht, Docker legte dort sonst einen Ordner an.
  docker compose run --rm --no-deps -T -v "$PWD/$datei:/etc/caddy/Caddyfile:ro" \
    caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile

  vorher="$(sed -n 's/^API_IMAGE=//p' .env)"
  sed -i "s|^API_IMAGE=.*|API_IMAGE=$image|" .env
  echo "Image: $vorher -> $image"

  echo 'Rollen und Migrationen'
  docker compose run --rm -T werkzeug node scripts/db-setup.ts

  if [[ "$datei" == Caddyfile.neu ]]; then
    mv Caddyfile.neu Caddyfile
  fi
  # Die Prüfsumme steht als Label an Caddy (compose.yaml). Ändert sich das
  # Caddyfile, erstellt "up" den Container neu, sonst läuft er weiter.
  summe="$(sha256sum Caddyfile | cut -d' ' -f1)"
  if grep -q '^CADDYFILE_SHA256=' .env; then
    sed -i "s|^CADDYFILE_SHA256=.*|CADDYFILE_SHA256=$summe|" .env
  else
    printf 'CADDYFILE_SHA256=%s\n' "$summe" >>.env
  fi

  echo 'Starten'
  docker compose up -d --remove-orphans --wait

  # Die drei neuesten Images bleiben für ein Zurück, ältere fallen weg. Beim
  # ersten Deploy gibt es keine älteren, grep findet dann nichts (#176).
  docker image ls goldstein-api --format '{{.Repository}}:{{.Tag}}' |
    { grep -vx "$image" || true; } | tail -n +3 | xargs -r docker rmi
  echo 'Fertig.'
}

if [[ "${1:-}" == --status ]]; then
  status
  exit
fi

intern=''
if [[ "${1:-}" == --lauf ]]; then
  intern=1
  shift
fi

image="${1:?Image fehlt, z. B. goldstein-api:<commit>}"
if [[ ! "$image" =~ ^goldstein-api:[0-9a-f]{7,40}$ ]]; then
  echo "Unerwarteter Image-Name: $image" >&2
  exit 1
fi

if [[ -n "$intern" ]]; then
  lauf "$image"
  exit 0
fi

exec 9>>"$sperre"
if ! flock -n 9; then
  echo 'Es läuft schon ein Deploy, nichts geändert. Stand: deploy.sh --status' >&2
  exit 75
fi
printf 'läuft image=%s seit=%s\n' "$image" "$(date -Is)" >"$ergebnis"
: >"$protokoll"
# Der Lauf erbt die Sperre (Dateideskriptor 9) und hält sie bis zu seinem Ende.
setsid bash "$skript" --lauf "$image" </dev/null >>"$protokoll" 2>&1 &
lauf_pid=$!
exec 9>&-
tail -n +1 -f --pid="$lauf_pid" "$protokoll" || true
code=0
wait "$lauf_pid" || code=$?
exit "$code"
