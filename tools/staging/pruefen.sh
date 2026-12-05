#!/usr/bin/env bash
# Prüft nach dem Deploy, ob Staging die Weiterleitungen, Statuscodes und
# Header aus der .htaccess wirklich ausliefert (LiteSpeed bei Hostinger).
# Aufruf: tools/staging/pruefen.sh [https://staging.goldsteinpt.de]
set -euo pipefail

BASE="${1:-https://staging.goldsteinpt.de}"
HOST="${BASE#https://}"
fehler=0

pruefe() {
  local beschreibung="$1" erwartet="$2" ist="$3"
  if [[ "$ist" == "$erwartet" ]]; then
    printf 'ok      %s\n' "$beschreibung"
  else
    printf 'FEHLER  %s: erwartet %s, ist %s\n' "$beschreibung" "$erwartet" "$ist"
    fehler=1
  fi
}

status() { curl -s -o /dev/null -w '%{http_code}' "$1"; }
ziel() { curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$1"; }
header() { curl -sI "$1" | tr -d '\r' | grep -i "^$2:" | head -1 | cut -d' ' -f2- || true; }

for pfad in / /uber-mich/ /mein-angebot/ /blog/ /impressum/ /datenschutzerklarung/ /cookie-richtlinie/ /sitemap_index.xml; do
  pruefe "Seite $pfad" 200 "$(status "$BASE$pfad")"
done
pruefe 'Feed /feed/' 200 "$(status "$BASE/feed/")"
pruefe 'unbekannte Seite' 404 "$(status "$BASE/gibt-es-nicht/")"
pruefe '/wp-admin/ ist weg' 410 "$(status "$BASE/wp-admin/")"
pruefe '/xmlrpc.php ist weg' 410 "$(status "$BASE/xmlrpc.php")"
pruefe '/home/ leitet um' "301 $BASE/" "$(ziel "$BASE/home/")"
pruefe '/author/furkan/ leitet um' "301 $BASE/uber-mich/" "$(ziel "$BASE/author/furkan/")"
pruefe 'HTTP leitet auf HTTPS' "301 $BASE/" "$(ziel "http://$HOST/")"

pruefe 'CSP' "default-src 'self'" "$(header "$BASE/" content-security-policy | cut -d';' -f1)"
pruefe 'HSTS' 'max-age=31536000' "$(header "$BASE/" strict-transport-security)"
pruefe 'X-Frame-Options' 'DENY' "$(header "$BASE/" x-frame-options)"
pruefe 'nosniff' 'nosniff' "$(header "$BASE/" x-content-type-options)"

# Kontaktformular (#108): PHP läuft, Weiterleitung ohne 301, JSON statt Quelltext.
# Live muss der Versand eingerichtet sein, auf Staging reicht 503.
kontakt="$(status "$BASE/kontakt/challenge")"
if [[ "$HOST" == 'goldsteinpt.de' || "$kontakt" == 200 ]]; then
  pruefe 'Kontakt: Rätsel' 200 "$kontakt"
else
  pruefe 'Kontakt: ohne Konfiguration abgeschaltet' 503 "$kontakt"
fi
pruefe 'Kontakt: JSON' 'application/json; charset=utf-8' \
  "$(curl -s -o /dev/null -w '%{content_type}' "$BASE/kontakt/challenge")"
pruefe 'Kontakt: POST ohne Umleitung' 1 \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/kontakt" | grep -c '^\(400\|503\)$' || true)"
pruefe 'Kontakt: kein PHP-Quelltext' 0 "$(curl -s "$BASE/kontakt.php" | grep -c '<?php' || true)"

if [[ "$HOST" != 'goldsteinpt.de' ]]; then
  pruefe 'Staging nicht indexierbar' 'noindex, nofollow' "$(header "$BASE/" x-robots-tag)"
  pruefe 'robots.txt sperrt alles' 'Disallow: /' "$(grep -m1 '^Disallow' <<<"$(curl -s "$BASE/robots.txt")" || true)"
fi

exit "$fehler"
