#!/usr/bin/env bash
# Stündliche Prüfung im Betrieb (goldstein-waechter.timer). Findet sie etwas,
# endet sie mit Fehler, und goldstein-meldung@ schickt ihre Ausgabe per Mail an
# ALARM_AN. Deshalb nur feste Texte und Anzahlen ausgeben, nie Zeilen aus einem
# Log: Sie könnten Adressen oder Daten von Nutzern enthalten.
set -euo pipefail
export LC_ALL=C
cd "${GOLDSTEIN_DIR:-/srv/goldstein}"

jetzt="$(date +%s)"
fehler=0
melden() {
  echo "$1"
  fehler=1
}

# protokolle.sh setzt die Zeit nach jedem Lauf. Kurz nach einem Start darf sie
# alt sein, der Timer holt den Lauf erst nach.
stand=/var/lib/goldstein-protokolle.stand
laufzeit="$(cut -d. -f1 "${UPTIME_DATEI:-/proc/uptime}")"
if ((laufzeit > 7200)) &&
  { [[ ! -e "$stand" ]] || ((jetzt - $(stat -c %Y "$stand") > 7200)); }; then
  melden 'Protokoll-Lauf seit über zwei Stunden nicht gelaufen (goldstein-protokolle.timer).'
fi

# Seit dem letzten Lauf. Die Texte stehen in apps/api/src (maintenance.ts,
# outbox.ts) und bleiben dort gleich.
marke=.waechter-stand
seit=$((jetzt - 3600))
[[ ! -s "$marke" ]] || seit="$(<"$marke")"
# 2>&1: Die Meldungen zu Mails schreibt die API nach stderr. Scheitert Compose
# selbst, endet die Pipe durch pipefail trotzdem mit Fehler.
if zahlen="$(docker compose logs --no-log-prefix --since "$seit" api 2>&1 | awk '
  index($0, "\"msg\":\"Aufräumen fehlgeschlagen\"") { raeumen++ }
  index($0, "\"msg\":\"Mail verworfen, Warteschlange voll\"") {
    if (index($0, "\"warteschlange\":\"vorrang\"")) vorrang++; else sonst++
  }
  END { print raeumen + 0, vorrang + 0, sonst + 0 }')"; then
  read -r raeumen vorrang sonst <<<"$zahlen"
  ((raeumen == 0)) || melden "API: Aufräumen fehlgeschlagen: $raeumen"
  ((vorrang == 0)) || melden "API: Mails mit Vorrang verworfen (etwa Passwort zurücksetzen): $vorrang"
  ((sonst == 0)) || melden "API: Sonstige Mails verworfen: $sonst"
  printf '%s\n' "$jetzt" >"$marke"
else
  melden 'API-Log nicht lesbar (docker compose logs api).'
fi

exit "$fehler"
