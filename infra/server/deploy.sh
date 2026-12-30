#!/usr/bin/env bash
# Läuft auf dem Server, aufgerufen vom Workflow "API deploy" (#109):
# Caddyfile prüfen, neues Image eintragen, Rollen und Migrationen, Dienste neu
# starten.
#
#   deploy.sh goldstein-api:<commit>   Lauf starten und auf das Ergebnis warten
#   deploy.sh --status                 Läuft ein Deploy? Wie ging der letzte aus?
#   deploy.sh --zurueck                compose.yaml und Caddyfile auf den vorigen
#                                      Stand setzen und Caddy neu erstellen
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
# die neuen Dateien heißen dann *.abgelehnt. .stand/ hält die Dateien des letzten
# erfolgreichen Starts. Ändert ein Deploy sie, liegt dieser Stand als *.vorher da.
#
# Zurück auf eine frühere Version: deploy.sh mit dem alten Image aufrufen.
# Migrationen laufen nur vorwärts, das alte Image muss zum Schema passen.
set -euo pipefail
skript="$(realpath "$0")"
cd "${GOLDSTEIN_DIR:-/srv/goldstein}"

sperre=.deploy.lock
protokoll=.deploy.log
ergebnis=.deploy.ergebnis
stand=.stand
# Älteste Compose-Version, mit der dieses Skript geprüft ist (CI). Mit 2.26 aus
# dem Debian-Paket scheitert schon die Prüfung des Caddyfiles.
compose_mindestens=2.38

# Exit 0: letzter Lauf erfolgreich (oder noch keiner), 75: ein Lauf ist aktiv,
# sonst der Exit-Code des letzten Laufs.
status() {
  local zeile code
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
  zeile="$(cat "$ergebnis")"
  if [[ ! "$zeile" =~ ^beendet\ exit=([0-9]+) ]]; then
    echo "Abgebrochen ohne Ergebnis (Neustart des Servers oder Prozess beendet): $zeile"
    echo 'In GitHub den Workflow „API deploy“ erneut starten.'
    return 1
  fi
  code="${BASH_REMATCH[1]}"
  echo "$zeile"
  return "$code"
}

# Vor dem Überschreiben geschrieben, nach dem Erfolg bzw. der Rücknahme weg.
alt_compose=.compose.yaml.alt

pruefe_compose() {
  local version
  version="$(docker compose version --short)"
  version="${version#v}"
  if [[ "$(printf '%s\n' "$compose_mindestens" "$version" | sort -V | head -n 1)" != "$compose_mindestens" ]]; then
    echo "Docker Compose $version ist zu alt, nötig ist mindestens $compose_mindestens (Paket docker-compose-plugin von Docker)." >&2
    return 1
  fi
}

pruefe_caddyfile() {
  echo "$1 prüfen"
  # -v auf dasselbe Ziel ersetzt den Mount aus compose.yaml. Auf einem neuen
  # Server gibt es ./Caddyfile noch nicht, Docker legte dort sonst einen Ordner an.
  docker compose run --rm --no-deps -T -v "$PWD/$1:/etc/caddy/Caddyfile:ro" \
    caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
}

# Kopie über eine Zwischendatei: Ein Abbruch oder eine volle Platte hinterlässt
# nie eine halbe Datei unter dem Zielnamen.
kopiere() {
  cp -p "$1" "$2.tmp" && mv "$2.tmp" "$2"
}

image_aus_env() { sed -n 's/^API_IMAGE=//p' .env; }

# Hält fest, was gerade läuft: compose.yaml, Caddyfile und API_IMAGE. Daraus
# entstehen *.vorher und das Ziel einer Rücknahme. $1: Image statt dem aus .env.
stand_speichern() {
  local datei abbild="${1:-}"
  [[ -n "$abbild" ]] || abbild="$(image_aus_env)"
  rm -rf "$stand.neu"
  mkdir "$stand.neu"
  for datei in compose.yaml Caddyfile; do
    if [[ -f "$datei" ]]; then
      cp -p "$datei" "$stand.neu/$datei"
    fi
  done
  printf '%s\n' "$abbild" >"$stand.neu/API_IMAGE"
  rm -rf "$stand"
  mv "$stand.neu" "$stand"
}

# Die Prüfsumme steht als Label an Caddy (compose.yaml). Ändert sie sich,
# erstellt "up" den Container neu, sonst läuft er weiter.
label_setzen() {
  local summe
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
}

# Nimmt einen Lauf zurück, der vor dem Start der Dienste gescheitert ist. Läuft
# aus dem Trap, deshalb prüft jeder Schritt seinen Fehler selbst.
# shellcheck disable=SC2329 # über ende() aus dem trap
zuruecknehmen() {
  local vorher="$1" datei fehler=0
  if [[ -n "$vorher" ]] && ! sed -i "s|^API_IMAGE=.*|API_IMAGE=$vorher|" .env; then
    echo "API_IMAGE in .env steht nicht wieder auf $vorher." >&2
    fehler=1
  fi
  if [[ -f "$alt_compose" ]]; then
    mv compose.yaml compose.yaml.abgelehnt || fehler=1
    if ! mv "$alt_compose" compose.yaml; then
      echo "compose.yaml nicht zurückgesetzt, der alte Stand liegt in $alt_compose." >&2
      fehler=1
    fi
  fi
  # Aus dem Weg, damit ein Zurück auf ein altes Image ohne Handarbeit geht.
  for datei in compose.yaml Caddyfile; do
    if [[ -f "$datei.neu" ]] && ! mv "$datei.neu" "$datei.abgelehnt"; then
      echo "$datei.neu liegt noch da." >&2
      fehler=1
    fi
  done
  # Ein neuer postgres-Container kann mit der verworfenen Definition in der
  # Neustartschleife hängen. "up" erstellt neu, was von der alten abweicht, und
  # wartet, bis die Dienste gesund sind.
  # .stand/compose.yaml fehlt nur, solange noch nie ein Start gelungen ist. Dann
  # gibt es keinen alten Stand, zu dem man zurück könnte.
  if [[ -n "$db_beruehrt" && -f "$stand/compose.yaml" ]] && ((!fehler)); then
    if ! docker image inspect "$vorher" >/dev/null 2>&1; then
      echo "Das alte Image $vorher fehlt, die Dienste laufen nicht sicher auf dem alten Stand." >&2
      echo 'postgres neu erstellen: docker compose up -d postgres, danach den Workflow „API deploy“ starten.' >&2
      fehler=1
    else
      echo 'Dienste auf dem alten Stand starten'
      if ! docker compose up -d --wait --wait-timeout 180 postgres api caddy; then
        echo 'postgres, api und caddy sind nicht alle gesund: docker compose ps' >&2
        fehler=1
      fi
    fi
  fi
  # Bricht postgres beim allerersten Start ab, ist das Volume schon angelegt, die
  # Datenbank aber nicht. Spätere Starts überspringen das Anlegen.
  if [[ -n "$db_beruehrt" && ! -f "$stand/compose.yaml" ]] &&
    ! docker compose exec -T postgres psql -U postgres -d goldstein -qtAc 'select 1' </dev/null >/dev/null 2>&1; then
    echo 'ACHTUNG: Erster Deploy, und die Datenbank "goldstein" ist nicht erreichbar. Das Volume kann halb angelegt sein.' >&2
    echo 'Nichts wurde gelöscht. Vorgehen: docs/runbooks/server.md, „Fehlerbilder“.' >&2
  fi
  if ((fehler)); then
    echo 'Rücknahme UNVOLLSTÄNDIG. Den Ordner prüfen, bevor etwas neu startet.' >&2
    return 1
  fi
  echo 'Zurückgenommen: compose.yaml, Caddyfile und API_IMAGE wie vor dem Lauf.' >&2
}

# shellcheck disable=SC2329 # läuft über trap
ende() {
  local code=$?
  if [[ "$code" != 0 && -z "$gestartet" ]] && ! zuruecknehmen "$image_vorher"; then
    code=70
  fi
  printf 'beendet exit=%s image=%s um=%s\n' "$code" "$image" "$(date -Is)" >"$ergebnis"
  exit "$code"
}

lauf() {
  local datei neues_caddyfile=Caddyfile
  # Global, weil der Trap sie nach dem Ende der Funktion noch braucht.
  image="$1"
  image_vorher=''
  gestartet=''
  db_beruehrt=''
  trap '' HUP PIPE
  trap 'exit 130' INT
  trap 'exit 143' TERM

  # Rest eines Laufs, den ein Neustart des Servers unterbrochen hat.
  if [[ -f "$alt_compose" ]]; then
    mv "$alt_compose" compose.yaml
  fi
  trap ende EXIT

  # Erster Lauf mit diesem Skript: Was jetzt liegt, ist der laufende Stand.
  if [[ ! -d "$stand" ]]; then
    stand_speichern
  fi
  # Nach einem harten Abbruch steht in .env schon das neue Image. Zurück geht es
  # deshalb auf das des letzten erfolgreichen Starts.
  image_vorher="$(cat "$stand/API_IMAGE" 2>/dev/null || true)"
  [[ -n "$image_vorher" ]] || image_vorher="$(image_aus_env)"

  pruefe_compose
  docker image inspect "$image" >/dev/null

  if [[ -f compose.yaml.neu ]]; then
    if [[ -f compose.yaml ]]; then
      kopiere compose.yaml "$alt_compose"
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

  sed -i "s|^API_IMAGE=.*|API_IMAGE=$image|" .env
  echo "Image: $image_vorher -> $image"

  echo 'Rollen und Migrationen'
  # Compose erstellt postgres hier neu, wenn sich seine Definition geändert hat.
  db_beruehrt=1
  docker compose run --rm -T werkzeug node scripts/db-setup.ts

  # Ab hier gilt der neue Stand. Weicht er vom laufenden ab, wird dieser zu
  # *.vorher. Ein erneuter Lauf mit denselben Dateien lässt *.vorher stehen.
  if [[ -f Caddyfile.neu ]]; then
    neues_caddyfile=Caddyfile.neu
  fi
  if [[ -f "$stand/compose.yaml" && -f "$stand/Caddyfile" ]] &&
    { ! cmp -s compose.yaml "$stand/compose.yaml" || ! cmp -s "$neues_caddyfile" "$stand/Caddyfile"; }; then
    for datei in compose.yaml Caddyfile; do
      kopiere "$stand/$datei" "$datei.vorher"
    done
  fi
  rm -f "$alt_compose"
  if [[ -f Caddyfile.neu ]]; then
    mv Caddyfile.neu Caddyfile
  fi
  gestartet=1
  label_setzen

  echo 'Starten'
  docker compose up -d --remove-orphans --wait
  stand_speichern

  # Die drei neuesten Images bleiben für ein Zurück, ältere fallen weg. Beim
  # ersten Deploy gibt es keine älteren, grep findet dann nichts (#176).
  docker image ls goldstein-api --format '{{.Repository}}:{{.Tag}}' |
    { grep -vx "$image" || true; } | tail -n +3 | xargs -r docker rmi
  echo 'Fertig.'
}

# Für die Unterbefehle, die selbst etwas ändern.
sperren() {
  exec 9>>"$sperre"
  if ! flock -n 9; then
    echo 'Es läuft ein Deploy, nichts geändert. Stand: deploy.sh --status' >&2
    exit 75
  fi
}

# Rückweg auf den Stand vor der letzten Änderung. Nur Caddy wird neu erstellt,
# ohne --no-deps wartete die alte compose.yaml auf eine gesunde API. Die API
# geht über "deploy.sh <altes Image>" zurück.
zurueck() {
  local datei
  sperren
  for datei in compose.yaml Caddyfile; do
    if [[ ! -f "$datei.vorher" ]]; then
      echo "$datei.vorher fehlt, nichts geändert." >&2
      exit 1
    fi
  done
  pruefe_compose
  pruefe_caddyfile Caddyfile.vorher
  trap '' HUP PIPE
  for datei in compose.yaml Caddyfile; do
    kopiere "$datei.vorher" "$datei"
  done
  rm -f compose.yaml.neu Caddyfile.neu "$alt_compose"
  # Ohne die neue Prüfsumme behielte Caddy das Label des verworfenen Stands, und
  # der nächste Deploy desselben Stands ließe den alten laufen.
  label_setzen
  docker compose up -d --no-deps --force-recreate --wait caddy
  # Die API rührt der Rückweg nicht an, ihr letzter guter Stand bleibt vermerkt.
  stand_speichern "$(cat "$stand/API_IMAGE" 2>/dev/null || true)"
  echo 'Voriger Stand ist aktiv.'
}

# Ein Tippfehler in .env stoppte beim Neuerstellen Caddy und damit die API.
tls() {
  sperren
  pruefe_compose
  pruefe_caddyfile Caddyfile
  docker compose up -d --no-deps --wait caddy
}

if [[ "${1:-}" == --status ]]; then
  status
  exit
fi

if [[ "${1:-}" == --zurueck ]]; then
  zurueck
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
