#!/usr/bin/env bash
# Prüft, ob der Webserver die Weiterleitungen, Statuscodes und Header
# ausliefert: LiteSpeed bei Hostinger (.htaccess) oder Caddy (ADR 0017).
# Aufruf: tools/staging/pruefen.sh [https://staging.goldsteinpt.de] [curl-Optionen …]
#
# Weitere Argumente gehen an jeden curl-Aufruf. So läuft die Prüfung ohne DNS:
#   pruefen.sh https://goldsteinpt.de --insecure \
#     --connect-to goldsteinpt.de:443:127.0.0.1:8443 \
#     --connect-to goldsteinpt.de:80:127.0.0.1:8480
#
# PRUEFE_CADDY=1  zusätzliche Fälle, die nur für Caddy belegt sind. Ein Aufruf
#                 mit https://www.… prüft dann nur die Weiterleitung.
# PRUEFE_APP=1    mit PRUEFE_CADDY: auch die Web-App unter /app
set -euo pipefail

BASE="${1:-https://staging.goldsteinpt.de}"
if (($#)); then shift; fi
CURL_OPTIONEN=("$@")
HOST="${BASE#https://}"
fehler=0

curl() { command curl ${CURL_OPTIONEN[@]+"${CURL_OPTIONEN[@]}"} "$@"; }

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
typ() { curl -s -o /dev/null -w '%{content_type}' "$1"; }

# www leitet nur um, mit Pfad und Query.
if [[ "${PRUEFE_CADDY:-}" == 1 && "$HOST" == www.* ]]; then
  ohne="https://${HOST#www.}"
  for pfad in / '/uber-mich/?a=1&b=2' /wp-admin/ /app/anmelden /kontakt/challenge; do
    pruefe "www $pfad" "301 $ohne$pfad" "$(ziel "$BASE$pfad")"
    pruefe "http://www $pfad" "301 $ohne$pfad" "$(ziel "http://$HOST$pfad")"
  done
  pruefe 'www HSTS' 'max-age=31536000' "$(header "$BASE/" strict-transport-security)"
  exit "$fehler"
fi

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

# Ab hier Fälle, die nur gegen Caddy laufen: Apache antwortet anders (308 beim
# Schrägstrich, 404 für Punktdateien und PHP) oder LiteSpeed ist nicht belegt.
caddy_faelle() {
  local paar von nach name pfad datei bild

  # Alle Weiterleitungen, die Query bleibt erhalten.
  for paar in '/home /' '/home/ /' '/tag/2026/ /tag/2027/' '/author/furkan /uber-mich/' \
    '/comments/feed/ /feed/' '/home/feed /feed/' '/slide-page/demo/ /' \
    '/fusion_tb_category/ /' '/element_category /' \
    '/post-sitemap.xml /sitemap.xml' '/page-sitemap.xml /sitemap.xml' \
    '/category-sitemap.xml /sitemap.xml' '/post_tag-sitemap.xml /sitemap.xml' \
    '/fusion_tb_category-sitemap.xml /sitemap.xml' '/element_category-sitemap.xml /sitemap.xml' \
    '/slide-page-sitemap.xml /sitemap.xml' '/author-sitemap.xml /sitemap.xml'; do
    read -r von nach <<<"$paar"
    pruefe "301 $von" "301 $BASE$nach" "$(ziel "$BASE$von")"
    pruefe "301 $von mit Query" "301 $BASE$nach?a=1" "$(ziel "$BASE$von?a=1")"
  done
  pruefe 'Schrägstrich' "308 $BASE/uber-mich/?a=1" "$(ziel "$BASE/uber-mich?a=1")"
  pruefe 'HTTP mit Pfad und Query' "301 $BASE/uber-mich/?a=1" "$(ziel "http://$HOST/uber-mich/?a=1")"

  for pfad in /wp-includes/x.js /wp-json/wp/v2 /wp-login.php /wp-cron.php /wp-signup.php /wp-trackback.php; do
    pruefe "410 $pfad" 410 "$(status "$BASE$pfad")"
  done
  for pfad in /.htaccess /.env /wp-content/.git/config /app/.htaccess /index.php /kontakt.php; do
    pruefe "404 $pfad" 404 "$(status "$BASE$pfad")"
  done

  pruefe 'Feed: Typ' 'application/rss+xml; charset=utf-8' "$(typ "$BASE/feed/")"
  pruefe 'feed.xml: Typ' 'application/rss+xml; charset=utf-8' "$(typ "$BASE/feed.xml")"
  pruefe 'XML: UTF-8' 'application/xml; charset=utf-8' "$(typ "$BASE/sitemap.xml")"
  pruefe 'TXT: UTF-8' 'text/plain; charset=utf-8' "$(typ "$BASE/robots.txt")"

  pruefe 'Referrer-Policy' 'strict-origin-when-cross-origin' "$(header "$BASE/" referrer-policy)"
  pruefe 'Permissions-Policy' 'accelerometer=()' "$(header "$BASE/" permissions-policy | cut -d',' -f1)"
  pruefe 'COOP' 'same-origin' "$(header "$BASE/" cross-origin-opener-policy)"
  pruefe 'kein Server-Header' '' "$(header "$BASE/" server)"

  name=/gibt-es-nicht/
  pruefe '404: eigene Seite' 'text/html; charset=utf-8' "$(typ "$BASE$name")"
  pruefe '404: CSP' "default-src 'self'" "$(header "$BASE$name" content-security-policy | cut -d';' -f1)"
  pruefe '404: HSTS' 'max-age=31536000' "$(header "$BASE$name" strict-transport-security)"
  pruefe '404: X-Frame-Options' 'DENY' "$(header "$BASE$name" x-frame-options)"
  pruefe '404: nosniff' 'nosniff' "$(header "$BASE$name" x-content-type-options)"
  pruefe '404: no-cache' 'no-cache' "$(header "$BASE$name" cache-control)"

  pruefe 'Cache HTML' 'no-cache' "$(header "$BASE/" cache-control)"
  pruefe 'Cache Verzeichnis' 'no-cache' "$(header "$BASE/blog/" cache-control)"
  pruefe 'Cache XML' 'no-cache' "$(header "$BASE/sitemap.xml" cache-control)"
  datei="$(curl -s "$BASE/" | grep -oE '"/[^"]*\.[A-Za-z0-9_-]{8}\.(css|js)"' | head -1 | tr -d '"' || true)"
  pruefe "Cache Hash-Datei $datei" 'public, max-age=31536000, immutable' "$(header "$BASE$datei" cache-control)"
  bild="$(curl -s "$BASE/" | grep -oE '"/[^" ]*\.(webp|jpe?g|png|svg|woff2)"' | head -1 | tr -d '"' || true)"
  pruefe "Cache Bild $bild" 'public, max-age=2592000' "$(header "$BASE$bild" cache-control)"
  pruefe 'fehlende Hash-Datei' 404 "$(status "$BASE/_astro/fehlt.AAAAAAAA.js")"
  pruefe 'fehlende Hash-Datei: no-cache' 'no-cache' "$(header "$BASE/_astro/fehlt.AAAAAAAA.js" cache-control)"
  pruefe 'fehlendes Bild: no-cache' 'no-cache' "$(header "$BASE/fehlt.webp" cache-control)"

  if [[ "$HOST" == 'goldsteinpt.de' ]]; then
    pruefe 'live ohne X-Robots-Tag' '' "$(header "$BASE/" x-robots-tag)"
    pruefe 'Kontakt: nur die CSP der API' 1 \
      "$(curl -s -D - -o /dev/null "$BASE/kontakt/challenge" | grep -ci '^content-security-policy:' || true)"
  else
    pruefe 'Staging: Rätsel abgeschaltet' 503 "$(status "$BASE/kontakt/challenge")"
    pruefe 'Staging: Formular abgeschaltet' 503 \
      "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$BASE/kontakt")"
    pruefe 'Staging: noindex auf 404' 'noindex, nofollow' "$(header "$BASE$name" x-robots-tag)"
    pruefe 'Staging: noindex auf der HTTP-Umleitung' 'noindex, nofollow' "$(header "http://$HOST/" x-robots-tag)"
    pruefe 'Staging /kontaktx' 404 "$(status "$BASE/kontaktx")"
    pruefe 'Staging /kontaktx: Fehlerseite' 'text/html; charset=utf-8' "$(typ "$BASE/kontaktx")"
  fi

  # Genau ein HSTS mit dem Wert der Website, nicht der der API.
  for pfad in /kontakt/challenge /kontakt; do
    pruefe "HSTS $pfad" 'max-age=31536000' \
      "$(curl -s -D - -o /dev/null "$BASE$pfad" | tr -d '\r' | grep -i '^strict-transport-security:' | cut -d' ' -f2- || true)"
  done

  [[ "${PRUEFE_APP:-}" == 1 ]] || return 0
  pruefe '/app' "301 $BASE/app/?a=1" "$(ziel "$BASE/app?a=1")"
  for pfad in /app/ /app/anmelden /app/gibt/es/nicht; do
    pruefe "App $pfad" 200 "$(status "$BASE$pfad")"
    pruefe "App $pfad: no-cache" 'no-cache' "$(header "$BASE$pfad" cache-control)"
    pruefe "App $pfad: CSP der App" 1 "$(header "$BASE$pfad" content-security-policy | grep -c "style-src 'self' 'sha256-" || true)"
  done
  pruefe 'App: HSTS' 'max-age=31536000' "$(header "$BASE/app/" strict-transport-security)"
  pruefe 'App: X-Frame-Options' 'DENY' "$(header "$BASE/app/" x-frame-options)"
  datei="$(curl -s "$BASE/app/" | grep -oE '"/app/[^"]*-[0-9a-f]{32}\.js"' | head -1 | tr -d '"' || true)"
  pruefe "App Bundle $datei" 'public, max-age=31536000, immutable' "$(header "$BASE$datei" cache-control)"
  datei=/app/_expo/static/js/web/fehlt-00000000000000000000000000000000.js
  pruefe 'App: fehlendes Bundle bleibt no-cache' 'no-cache' "$(header "$BASE$datei" cache-control)"
}
if [[ "${PRUEFE_CADDY:-}" == 1 ]]; then
  caddy_faelle
fi

if [[ "$HOST" != 'goldsteinpt.de' ]]; then
  pruefe 'Staging nicht indexierbar' 'noindex, nofollow' "$(header "$BASE/" x-robots-tag)"
  pruefe 'robots.txt sperrt alles' 'Disallow: /' "$(grep -m1 '^Disallow' <<<"$(curl -s "$BASE/robots.txt")" || true)"
fi

exit "$fehler"
