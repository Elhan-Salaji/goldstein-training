#!/usr/bin/env bash
# Probelauf des Webservers und von deploy.sh, nach dem ersten deploy.sh im
# selben Ordner (CI: api-image.yml, lokal genauso). Braucht COMPOSE_FILE,
# API_DOMAIN=localhost und unter <ordner>/web die Stände live und staging.
#
#   probelauf.sh <ordner> goldstein-api:<commit>
set -euo pipefail
tools="$(cd "$(dirname "$0")" && pwd)"
ordner="${1:?Ordner des Probelaufs fehlt}"
image="${2:?Image fehlt}"
export GOLDSTEIN_DIR="$ordner"
cd "$ordner"

optionen=(--insecure)
for host in goldsteinpt.de www.goldsteinpt.de staging.goldsteinpt.de; do
  optionen+=(--connect-to "$host:443:127.0.0.1:8443" --connect-to "$host:80:127.0.0.1:8480")
done
web() { curl --silent --show-error --max-time 30 "${optionen[@]}" "$@"; }
abbruch() {
  echo "FEHLER: $1" >&2
  exit 1
}
caddy_id() { docker compose ps -q caddy; }
warte_auf_website() {
  web --fail --retry 30 --retry-delay 1 --retry-all-errors -o /dev/null https://goldsteinpt.de/
}
probe_header() { web -I https://goldsteinpt.de/ | tr -d '\r' | sed -n 's/^x-probe: //Ip'; }

echo '== Website, www und Staging'
warte_auf_website
for host in goldsteinpt.de www.goldsteinpt.de staging.goldsteinpt.de; do
  echo "-- $host"
  PRUEFE_CADDY=1 PRUEFE_APP=1 "$tools/pruefen.sh" "https://$host" "${optionen[@]}"
done

echo '== Unverändertes Caddyfile: Caddy läuft weiter'
vorher="$(caddy_id)"
cp Caddyfile Caddyfile.neu
./deploy.sh "$image"
[[ "$(caddy_id)" == "$vorher" ]] || abbruch 'Caddy wurde ohne Änderung neu erstellt'

echo '== Zweiter Lauf: Sperre'
flock .deploy.lock sleep 15 &
halter=$!
sleep 1
code=0
./deploy.sh "$image" || code=$?
[[ "$code" == 75 ]] || abbruch "Sperre: erwartet Exit 75, ist $code"
wait "$halter"

echo '== Fehlerhaftes Caddyfile: Abbruch vor den Migrationen'
cp Caddyfile Caddyfile.gut
printf 'kaputt.example {\n\tgibt_es_nicht\n}\n' >>Caddyfile.neu
cat Caddyfile Caddyfile.neu >Caddyfile.kaputt
mv Caddyfile.kaputt Caddyfile.neu
code=0
./deploy.sh "$image" >kaputt.log 2>&1 || code=$?
cat kaputt.log
[[ "$code" != 0 ]] || abbruch 'fehlerhaftes Caddyfile wurde angenommen'
if grep -q 'Rollen und Migrationen' kaputt.log; then abbruch 'Migrationen liefen trotz Fehler'; fi
cmp -s Caddyfile Caddyfile.gut || abbruch 'fehlerhaftes Caddyfile hat das alte ersetzt'
[[ "$(caddy_id)" == "$vorher" ]] || abbruch 'Caddy wurde angefasst'
code=0
./deploy.sh --status >/dev/null || code=$?
[[ "$code" != 0 ]] || abbruch '--status meldet den Fehlschlag nicht'

echo '== Geändertes Caddyfile wird aktiv'
# Ein zusätzlicher Header im Website-Block zeigt, welche Fassung läuft.
sed 's/^\timport website live$/\timport website live\n\theader X-Probe eins/' Caddyfile.gut >Caddyfile.neu
chmod 644 Caddyfile.neu
./deploy.sh "$image"
warte_auf_website
[[ "$(probe_header)" == eins ]] || abbruch 'neues Caddyfile ist nicht aktiv'
[[ "$(caddy_id)" != "$vorher" ]] || abbruch 'Caddy wurde nicht neu erstellt'
./deploy.sh --status

echo '== Neustart lädt eine ausgetauschte Datei (Einzeldatei-Mount)'
sed 's/X-Probe eins/X-Probe zwei/' Caddyfile >Caddyfile.tausch
chmod 644 Caddyfile.tausch
mv Caddyfile.tausch Caddyfile
[[ "$(probe_header)" == eins ]] || abbruch 'ohne Neustart schon geändert'
docker compose restart caddy
warte_auf_website
[[ "$(probe_header)" == zwei ]] || abbruch 'Neustart lädt die neue Datei nicht'
cp Caddyfile.gut Caddyfile.neu
chmod 644 Caddyfile.neu
./deploy.sh "$image"

echo '== Ohne API: Website bleibt, Formular 503, Protokoll ohne IP und Kopfzeilen'
docker compose stop api
docker compose restart caddy
warte_auf_website
antwort="$(web -X POST -H 'Content-Type: application/json' -H 'X-Geheim: merkmal-4711' -d '{}' \
  -w '\n%{http_code} %{content_type}' https://goldsteinpt.de/kontakt)"
echo "$antwort"
[[ "$antwort" == *$'\n503 application/json; charset=utf-8' ]] || abbruch 'Formular ohne API'
# Das abgefangene 503 protokolliert Caddy nicht. Der API-Block hat keine
# Fehlerseite, dort schreibt das 502 die ganze Anfrage ins Protokoll.
code="$(curl --silent --insecure -o /dev/null -w '%{http_code}' -H 'X-Geheim: merkmal-4711' \
  https://localhost:8443/health)"
[[ "$code" == 502 ]] || abbruch "API ohne Container: erwartet 502, ist $code"
docker compose logs --no-color --no-log-prefix caddy | grep '"level":"error"' >fehler.log || true
cat fehler.log
grep -q '"uri":"/health"' fehler.log || abbruch 'kein Fehlerprotokoll für das 502'
if grep -Eq 'remote_ip|client_ip|remote_port|"headers"|resp_headers|merkmal-4711' fehler.log; then
  abbruch 'Fehlerprotokoll enthält IP-Adresse oder Kopfzeilen'
fi
docker compose start api
docker compose up -d --wait
rm -f Caddyfile.gut kaputt.log fehler.log
echo 'Probelauf bestanden.'
