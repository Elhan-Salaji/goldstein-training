#!/usr/bin/env bash
# Schickt eine Mail an ALARM_AN (sicherung.env), wenn eine systemd-Unit
# fehlschlägt. Zugang zum Postfach aus api.env (SMTP_URL, MAIL_FROM).
# Aufruf durch goldstein-meldung@.service: melden.sh <unit>
set -euo pipefail
cd "${GOLDSTEIN_DIR:-/srv/goldstein}"

unit="${1:?Name der Unit fehlt}"
wert() { sed -n "s/^$1=//p" "$2" | tail -1; }
url_dekodieren() {
  local s="${1//+/ }"
  printf '%b' "${s//%/\\x}"
}

an="$(wert ALARM_AN sicherung.env)"
if [[ -z "$an" ]]; then
  echo 'ALARM_AN fehlt in sicherung.env, keine Mail.' >&2
  exit 1
fi
smtp="$(wert SMTP_URL api.env)"
von="$(wert MAIL_FROM api.env | sed -n 's/.*<\(.*\)>.*/\1/p')"
zugang="${smtp#*://}"
zugang="${zugang%@*}"
host="${smtp##*@}"
server="${smtp%%://*}://$host"

# Zugang über eine kurzlebige netrc-Datei, nicht in der Befehlszeile.
umask 077
netrc="$(mktemp)"
trap 'rm -f "$netrc"' EXIT
printf 'machine %s login %s password %s\n' "${host%%:*}" \
  "$(url_dekodieren "${zugang%%:*}")" "$(url_dekodieren "${zugang#*:}")" > "$netrc"

{
  printf 'From: Goldstein Server <%s>\r\nTo: %s\r\nSubject: Fehler auf dem Server: %s\r\n' "$von" "$an" "$unit"
  printf 'Content-Type: text/plain; charset=UTF-8\r\n\r\n'
  printf '%s ist am %s fehlgeschlagen. Letzte Zeilen:\n\n' "$unit" "$(date '+%d.%m.%Y %H:%M')"
  journalctl -u "$unit" -n 40 --no-pager 2>&1 || true
} | curl --silent --show-error --ssl-reqd --netrc-file "$netrc" \
  --url "$server" --mail-from "$von" --mail-rcpt "$an" --upload-file -
