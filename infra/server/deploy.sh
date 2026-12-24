#!/usr/bin/env bash
# Läuft auf dem Server, aufgerufen vom Workflow "API deploy" (#109):
# Caddyfile prüfen, neues Image eintragen, Rollen und Migrationen, Dienste neu
# starten.
#
#   deploy.sh goldstein-api:<commit>   Lauf starten und auf das Ergebnis warten
#   deploy.sh --status                 Läuft ein Deploy? Wie ging der letzte aus?
#   deploy.sh --tls                    Geänderte LIVE_TLS/STAGING_TLS aus .env
#                                      prüfen, dann Caddy neu erstellen
#
# Der Lauf hängt nicht an der SSH-Sitzung: Er bekommt eine eigene Sitzung
# (setsid) und schreibt in .deploy.log. Der Aufruf zeigt das Protokoll nur mit.
# Bricht die Verbindung ab, läuft der Deploy zu Ende, das Ergebnis steht in
# .deploy.ergebnis. Ein zweiter Lauf zur selben Zeit endet mit Exit 75.
#
# uebertragen.sh legt compose.yaml und Caddyfile als *.neu ab. Scheitert der Lauf
# vor dem Start der Dienste, bleiben beide Dateien und API_IMAGE beim alten Stand,
# die neuen Dateien heißen dann *.abgelehnt. Nach einer Änderung liegt der vorige
# Stand als *.vorher daneben.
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

# Vor dem Überschreiben geschrieben, nach dem Erfolg bzw. der Rücknahme weg.
alt_compose=.compose.yaml.alt

pruefe_caddyfile() {
  echo "$1 prüfen"
  # -v auf dasselbe Ziel ersetzt den Mount aus compose.yaml. Auf einem neuen
  # Server gibt es ./Caddyfile noch nicht, Docker legte dort sonst einen Ordner an.
  docker compose run --rm --no-deps -T -v "$PWD/$1:/etc/caddy/Caddyfile:ro" \
    caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
}

# Nimmt einen Lauf zurück, der vor dem Start der Dienste gescheitert ist.
# shellcheck disable=SC2329 # über ende() aus dem trap
zuruecknehmen() {
  local vorher="$1" datei
  if [[ -n "$vorher" ]]; then
    sed -i "s|^API_IMAGE=.*|API_IMAGE=$vorher|" .env
  fi
  if [[ -f "$alt_compose" ]]; then
    mv compose.yaml compose.yaml.abgelehnt
    mv "$alt_compose" compose.yaml
  fi
  # Aus dem Weg, damit ein Zurück auf ein altes Image ohne Handarbeit geht.
  for datei in compose.yaml Caddyfile; do
    if [[ -f "$datei.neu" ]]; then
      mv "$datei.neu" "$datei.abgelehnt"
    fi
  done
  echo 'Zurückgenommen: compose.yaml, Caddyfile und API_IMAGE wie vor dem Lauf.' >&2
}

# shellcheck disable=SC2329 # läuft über trap
ende() {
  local code=$?
  if [[ "$code" != 0 && -z "$gestartet" ]]; then
    zuruecknehmen "$image_vorher" || echo 'Rücknahme unvollständig, Ordner prüfen.' >&2
  fi
  printf 'beendet exit=%s image=%s um=%s\n' "$code" "$image" "$(date -Is)" >"$ergebnis"
}

lauf() {
  local summe datei geaendert=''
  # Global, weil der Trap sie nach dem Ende der Funktion noch braucht.
  image="$1"
  image_vorher=''
  gestartet=''
  trap '' HUP PIPE
  trap 'exit 130' INT
  trap 'exit 143' TERM

  # Rest eines Laufs, den ein Neustart des Servers unterbrochen hat.
  if [[ -f "$alt_compose" ]]; then
    mv "$alt_compose" compose.yaml
  fi
  trap ende EXIT

  docker image inspect "$image" >/dev/null

  # Ein erneuter Lauf mit denselben Dateien lässt *.vorher stehen.
  for datei in compose.yaml Caddyfile; do
    if [[ -f "$datei.neu" ]] && ! cmp -s "$datei" "$datei.neu"; then
      geaendert=1
    fi
  done
  if [[ -f compose.yaml.neu ]]; then
    if [[ -f compose.yaml ]]; then
      cp -p compose.yaml "$alt_compose"
    fi
    mv compose.yaml.neu compose.yaml
  fi

  # Erst nach der Prüfung ersetzt das neue Caddyfile das alte: Ein fehlerhaftes
  # am Platz des alten legte beim nächsten Neustart API und Website lahm.
  if [[ -f Caddyfile.neu ]]; then
    pruefe_caddyfile Caddyfile.neu
  else
    pruefe_caddyfile Caddyfile
  fi

  image_vorher="$(sed -n 's/^API_IMAGE=//p' .env)"
  sed -i "s|^API_IMAGE=.*|API_IMAGE=$image|" .env
  echo "Image: $image_vorher -> $image"

  echo 'Rollen und Migrationen'
  docker compose run --rm -T werkzeug node scripts/db-setup.ts

  # Ab hier gilt der neue Stand. Zurück geht es über *.vorher (Runbook).
  if [[ -n "$geaendert" ]]; then
    if [[ -f Caddyfile ]]; then
      cp -p Caddyfile Caddyfile.vorher
    fi
    if [[ -f "$alt_compose" ]]; then
      mv "$alt_compose" compose.yaml.vorher
    fi
  fi
  rm -f "$alt_compose"
  if [[ -f Caddyfile.neu ]]; then
    mv Caddyfile.neu Caddyfile
  fi
  gestartet=1

  # Die Prüfsumme steht als Label an Caddy (compose.yaml). Ändert sich das
  # Caddyfile, erstellt "up" den Container neu, sonst läuft er weiter.
  summe="$(sha256sum Caddyfile | cut -d' ' -f1)"
  if grep -q '^CADDYFILE_SHA256=' .env; then
    sed -i "s|^CADDYFILE_SHA256=.*|CADDYFILE_SHA256=$summe|" .env
  else
    # Ohne Zeilenende hinge der Eintrag an der letzten Zeile.
    if [[ -n "$(tail -c 1 .env)" ]]; then
      echo >>.env
    fi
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

# Ein Tippfehler in .env stoppte beim Neuerstellen Caddy und damit die API.
tls() {
  exec 9>>"$sperre"
  if ! flock -n 9; then
    echo 'Es läuft ein Deploy, nichts geändert. Stand: deploy.sh --status' >&2
    exit 75
  fi
  pruefe_caddyfile Caddyfile
  docker compose up -d --no-deps --wait caddy
}

if [[ "${1:-}" == --status ]]; then
  status
  exit
fi

if [[ "${1:-}" == --tls ]]; then
  tls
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
