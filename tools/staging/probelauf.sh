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

# Wie uebertragen.sh: beide Dateien kommen als *.neu an.
hochladen() {
  cp "$1" compose.yaml.neu
  cp "$2" Caddyfile.neu
  chmod 640 compose.yaml.neu
  chmod 644 Caddyfile.neu
}
env_wert() { sed -n "s/^$1=//p" .env; }
gesund() {
  curl --silent --fail --insecure --max-time 10 --retry 30 --retry-delay 1 --retry-all-errors \
    -o /dev/null https://localhost:8443/health
}
ohne_reste() {
  [[ ! -e compose.yaml.neu && ! -e Caddyfile.neu && ! -e .compose.yaml.alt ]] ||
    abbruch 'Reste vom Hochladen im Ordner'
}
protokoll() { docker compose logs --no-color --no-log-prefix caddy | grep '"level":"error"' >fehler.log || true; }

echo '== PostgreSQL protokolliert keine Werte'
sql() { docker compose exec -T postgres psql -U postgres -d goldstein -qtA "$@"; }
sql <<'SQL' >/dev/null 2>&1 || true
create temporary table probe(email text constraint probe_email_eindeutig unique, n int not null);
insert into probe values ('pg-probe@example.org', 1);
insert into probe values ('pg-probe@example.org', 1);
insert into probe values ('pg-zweite@example.org', null);
SQL
for einstellung in log_error_verbosity log_min_error_statement log_parameter_max_length_on_error log_statement log_min_duration_statement; do
  echo "$einstellung=$(sql -c "show $einstellung")"
done
docker compose logs --no-color --no-log-prefix postgres | grep -E 'ERROR|DETAIL|STATEMENT|CONTEXT' | tee postgres.log
grep -q '23505 .*probe_email_eindeutig' postgres.log || abbruch 'Fehlermeldung mit SQLSTATE und Name fehlt'
docker compose logs --no-color postgres >postgres.log
if grep -q '@example\.org' postgres.log; then abbruch 'PostgreSQL-Log enthält eine Adresse'; fi
rm postgres.log

echo '== Website, www und Staging'
warte_auf_website
for host in goldsteinpt.de www.goldsteinpt.de staging.goldsteinpt.de; do
  echo "-- $host"
  PRUEFE_CADDY=1 PRUEFE_APP=1 "$tools/pruefen.sh" "https://$host" "${optionen[@]}"
done

echo '== Antwort-Header der API auf den Formularpfaden'
web -D - -o /dev/null -H 'Origin: https://goldsteinpt.de' https://goldsteinpt.de/kontakt/challenge
web -D - -o /dev/null -H 'Origin: https://goldsteinpt.de' -H 'Content-Type: application/json' \
  -d '{}' https://goldsteinpt.de/kontakt

cp compose.yaml compose.gut
cp Caddyfile Caddyfile.gut
rm -f compose.yaml.vorher Caddyfile.vorher

echo '== Unveränderte Dateien: Caddy läuft weiter'
vorher="$(caddy_id)"
hochladen compose.gut Caddyfile.gut
./deploy.sh "$image"
[[ "$(caddy_id)" == "$vorher" ]] || abbruch 'Caddy wurde ohne Änderung neu erstellt'
[[ ! -e Caddyfile.vorher && ! -e compose.yaml.vorher ]] || abbruch '*.vorher ohne Änderung'
ohne_reste

echo '== Zweiter Lauf: Sperre'
flock .deploy.lock sleep 15 &
halter=$!
sleep 1
code=0
./deploy.sh "$image" || code=$?
[[ "$code" == 75 ]] || abbruch "Sperre: erwartet Exit 75, ist $code"
code=0
./deploy.sh --tls || code=$?
[[ "$code" == 75 ]] || abbruch "Sperre bei --tls: erwartet Exit 75, ist $code"
wait "$halter"

echo '== Fehlerhaftes Caddyfile: Abbruch vor den Migrationen'
{
  cat Caddyfile.gut
  printf 'kaputt.example {\n\tgibt_es_nicht\n}\n'
} >Caddyfile.kaputt
sed 's/^name: goldstein$/name: goldstein\nx-probe: neu/' compose.gut >compose.neuer
hochladen compose.neuer Caddyfile.kaputt
code=0
./deploy.sh "$image" >kaputt.log 2>&1 || code=$?
cat kaputt.log
[[ "$code" != 0 ]] || abbruch 'fehlerhaftes Caddyfile wurde angenommen'
if grep -q 'Rollen und Migrationen' kaputt.log; then abbruch 'Migrationen liefen trotz Fehler'; fi
cmp -s Caddyfile Caddyfile.gut || abbruch 'fehlerhaftes Caddyfile hat das alte ersetzt'
cmp -s compose.yaml compose.gut || abbruch 'compose.yaml nicht zurückgenommen'
[[ -f Caddyfile.abgelehnt && -f compose.yaml.abgelehnt ]] || abbruch '*.abgelehnt fehlt'
ohne_reste
[[ "$(caddy_id)" == "$vorher" ]] || abbruch 'Caddy wurde angefasst'
code=0
./deploy.sh --status >/dev/null || code=$?
[[ "$code" != 0 ]] || abbruch '--status meldet den Fehlschlag nicht'
echo '-- danach geht ein Deploy ohne Handarbeit'
./deploy.sh "$image"

echo '== Abbruch zwischen Sicherung und Tausch: *.vorher bleibt der laufende Stand'
# Nur der letzte Schritt, das Einsetzen des Caddyfiles, scheitert hart.
mkdir -p attrappe
cat >attrappe/mv <<ATTRAPPE
#!/bin/sh
if [ "\$1 \$2" = 'Caddyfile.neu Caddyfile' ]; then kill -9 "\$PPID"; exit 1; fi
exec $(command -v mv) "\$@"
ATTRAPPE
chmod +x attrappe/mv
sed 's/^name: goldstein$/name: goldstein\nx-probe: neu/' compose.gut >compose.neuer
sed 's/^\timport website live$/\timport website live\n\theader X-Probe eins/' Caddyfile.gut >Caddyfile.eins
hochladen compose.neuer Caddyfile.eins
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" || code=$?
rm attrappe/mv
[[ "$code" != 0 ]] || abbruch 'Abbruch sollte scheitern'
code=0
./deploy.sh --status || code=$?
[[ "$code" == 1 ]] || abbruch "--status nach SIGKILL: erwartet 1, ist $code"
hochladen compose.neuer Caddyfile.eins
./deploy.sh "$image"
cmp -s compose.yaml.vorher compose.gut || abbruch 'compose.yaml.vorher trägt den neuen Stand'
cmp -s Caddyfile.vorher Caddyfile.gut || abbruch 'Caddyfile.vorher trägt den neuen Stand'
./deploy.sh --zurueck

echo '== Unvollständige Rücknahme wird so gemeldet'
cat >attrappe/mv <<ATTRAPPE
#!/bin/sh
if [ "\$2" = 'Caddyfile.abgelehnt' ]; then exit 1; fi
exec $(command -v mv) "\$@"
ATTRAPPE
chmod +x attrappe/mv
hochladen compose.gut Caddyfile.kaputt
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" >kaputt.log 2>&1 || code=$?
rm attrappe/mv
cat kaputt.log
[[ "$code" == 70 ]] || abbruch "unvollständige Rücknahme: erwartet 70, ist $code"
grep -q 'UNVOLLSTÄNDIG' kaputt.log || abbruch 'Meldung fehlt'
if grep -q '^Zurückgenommen' kaputt.log; then abbruch 'meldet trotz Fehler Erfolg'; fi
rm -f Caddyfile.neu

echo '== postgres startet mit der neuen compose.yaml nicht: Rücknahme erstellt ihn neu'
sql() { docker compose exec -T postgres psql -U postgres -d goldstein -qtA "$@"; }
sql -c 'create table probe_marke(n int); insert into probe_marke values (7)'
sed 's/log_error_verbosity=terse/log_error_verbosity=gibtesnicht/' compose.gut >compose.kaputt-pg
hochladen compose.kaputt-pg Caddyfile.gut
code=0
./deploy.sh "$image" >pg.log 2>&1 || code=$?
tail -n 12 pg.log
[[ "$code" != 0 && "$code" != 70 ]] || abbruch "erwartet Fehler mit vollständiger Rücknahme, Exit $code"
[[ "$(curl -s -k -o /dev/null -w '%{http_code}' --max-time 10 https://localhost:8443/health)" == 200 ]] ||
  abbruch 'health nach der Rücknahme nicht 200'
[[ "$(sql -c 'select n from probe_marke')" == 7 ]] || abbruch 'Daten fehlen'
[[ "$(sql -c 'show log_error_verbosity')" == terse ]] || abbruch 'postgres läuft nicht mit der alten Definition'
cmp -s compose.yaml compose.gut || abbruch 'compose.yaml nicht zurückgenommen'

echo '== Scheitert dabei auch der Start der alten Dienste, ist die Rücknahme unvollständig'
mkdir -p attrappe
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in *db-setup.ts* | *'--wait-timeout'*) echo 'scheitert (Attrappe)' >&2; exit 1 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
chmod +x attrappe/docker
hochladen compose.gut Caddyfile.gut
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" >pg.log 2>&1 || code=$?
[[ "$code" == 70 ]] || abbruch "erwartet 70, ist $code"
grep -q 'UNVOLLSTÄNDIG' pg.log || abbruch 'Meldung fehlt'
sql -c 'drop table probe_marke'
rm pg.log compose.kaputt-pg

echo '== Harter Abbruch in den Migrationen: Die nächste Rücknahme kennt das alte Image'
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in *db-setup.ts*) if [ -e attrappe/toeten ]; then kill -9 "\$PPID"; fi; exit 1 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
docker tag "$image" goldstein-api:11111111
docker tag "$image" goldstein-api:22222222
touch attrappe/toeten
PATH="$ordner/attrappe:$PATH" ./deploy.sh goldstein-api:11111111 >/dev/null 2>&1 || true
[[ "$(env_wert API_IMAGE)" == goldstein-api:11111111 ]] || abbruch 'Abbruch nicht nachgestellt'
rm attrappe/toeten
PATH="$ordner/attrappe:$PATH" ./deploy.sh goldstein-api:22222222 >/dev/null 2>&1 || true
[[ "$(env_wert API_IMAGE)" == "$image" ]] || abbruch ".env nach der Rücknahme: $(env_wert API_IMAGE)"
docker rmi goldstein-api:11111111 goldstein-api:22222222 >/dev/null

echo '== Ohne altes Image ist die Rücknahme unvollständig, außer beim allerersten Deploy'
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in *db-setup.ts*) exit 1 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
cp .stand/API_IMAGE stand.image
cp .stand/compose.yaml stand.compose
for fall in 'alt 70' 'erster 1'; do
  read -r name erwartet <<<"$fall"
  echo goldstein-api:geloescht >.stand/API_IMAGE
  if [[ "$name" == erster ]]; then rm .stand/compose.yaml; fi
  code=0
  PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" >pg.log 2>&1 || code=$?
  [[ "$code" == "$erwartet" ]] || abbruch "ohne altes Image ($name): erwartet $erwartet, ist $code"
  if [[ "$name" == alt ]]; then
    grep -q 'UNVOLLSTÄNDIG' pg.log || abbruch 'Meldung fehlt'
  else
    grep -q '^Zurückgenommen' pg.log || abbruch 'erster Deploy: Meldung fehlt'
    if grep -q 'halb angelegt' pg.log; then abbruch 'Datenbank da, trotzdem als halb angelegt gemeldet'; fi
  fi
  sed -i "s|^API_IMAGE=.*|API_IMAGE=$image|" .env
  cp stand.image .stand/API_IMAGE
  cp stand.compose .stand/compose.yaml
done
rm pg.log stand.image stand.compose

echo '== Erster Deploy ohne Datenbank: klare Meldung, nichts gelöscht'
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in *db-setup.ts* | *'select 1'*) exit 1 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
cp .stand/compose.yaml stand.compose
rm .stand/compose.yaml
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" >pg.log 2>&1 || code=$?
[[ "$code" == 1 ]] || abbruch "erster Deploy ohne Datenbank: erwartet 1, ist $code"
grep -q 'halb angelegt' pg.log || abbruch 'Hinweis auf das halb angelegte Volume fehlt'
cp stand.compose .stand/compose.yaml
rm pg.log stand.compose

echo '== Zu altes Compose: Abbruch vor jeder Änderung'
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in 'compose version --short') echo 2.26.1; exit 0 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
hochladen compose.neuer Caddyfile.gut
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$image" >pg.log 2>&1 || code=$?
[[ "$code" != 0 && "$code" != 70 ]] || abbruch "alte Compose-Version: Exit $code"
grep -q 'ist zu alt' pg.log || abbruch 'alte Compose-Version angenommen'
cmp -s compose.yaml compose.gut || abbruch 'compose.yaml trotz alter Version ersetzt'
rm -f pg.log compose.yaml.abgelehnt Caddyfile.abgelehnt

echo '== Gescheiterte Migration: .env und Dateien wie vorher'
# Attrappe: Nur der Aufruf der Migrationen scheitert, alles andere ist echtes Docker.
mkdir -p attrappe
cat >attrappe/docker <<ATTRAPPE
#!/bin/sh
case "\$*" in *db-setup.ts*) echo 'Migration scheitert (Attrappe)' >&2; exit 1 ;; esac
exec $(command -v docker) "\$@"
ATTRAPPE
chmod +x attrappe/docker
anderes=goldstein-api:00000000
docker tag "$image" "$anderes"
sed 's/^\timport website live$/\timport website live\n\theader X-Probe eins/' Caddyfile.gut >Caddyfile.eins
hochladen compose.neuer Caddyfile.eins
code=0
PATH="$ordner/attrappe:$PATH" ./deploy.sh "$anderes" || code=$?
[[ "$code" != 0 ]] || abbruch 'Migration sollte scheitern'
[[ "$(env_wert API_IMAGE)" == "$image" ]] || abbruch '.env zeigt auf das neue Image'
cmp -s Caddyfile Caddyfile.gut || abbruch 'Caddyfile trotz gescheiterter Migration ersetzt'
cmp -s compose.yaml compose.gut || abbruch 'compose.yaml nicht zurückgenommen'
ohne_reste

echo '== Geänderte Dateien werden aktiv, voriger Stand liegt daneben'
printf '%s' "$(grep -v '^CADDYFILE_SHA256=' .env)" >.env # ohne Zeilenende
letzte="$(tail -n 1 .env)"
hochladen compose.neuer Caddyfile.eins
./deploy.sh "$anderes"
warte_auf_website
grep -qxF "$letzte" .env || abbruch 'letzte Zeile der .env verändert'
grep -Eqx 'CADDYFILE_SHA256=[0-9a-f]{64}' .env || abbruch 'Prüfsumme fehlt in .env'
[[ "$(probe_header)" == eins ]] || abbruch 'neues Caddyfile ist nicht aktiv'
[[ "$(caddy_id)" != "$vorher" ]] || abbruch 'Caddy wurde nicht neu erstellt'
cmp -s Caddyfile.vorher Caddyfile.gut || abbruch 'Caddyfile.vorher ist nicht der vorige Stand'
cmp -s compose.yaml.vorher compose.gut || abbruch 'compose.yaml.vorher ist nicht der vorige Stand'
echo '-- erneuter Lauf mit denselben Dateien lässt *.vorher stehen'
hochladen compose.neuer Caddyfile.eins
./deploy.sh "$anderes"
cmp -s Caddyfile.vorher Caddyfile.gut || abbruch 'Caddyfile.vorher überschrieben'
./deploy.sh --status

echo '== Rückweg mit --zurueck, danach derselbe Stand noch einmal, dann das Image'
./deploy.sh --zurueck
gesund
warte_auf_website
[[ -z "$(probe_header)" ]] || abbruch 'alter Stand ist nicht aktiv'
# Nur das Caddyfile unterscheidet sich: Der erneute Deploy muss es aktivieren.
hochladen compose.gut Caddyfile.eins
./deploy.sh "$anderes"
warte_auf_website
[[ "$(probe_header)" == eins ]] || abbruch 'nach dem Rückweg bleibt der alte Stand aktiv'
cmp -s Caddyfile.vorher Caddyfile.gut || abbruch 'Caddyfile.vorher nach dem Rückweg falsch'
./deploy.sh --zurueck
warte_auf_website
[[ -z "$(probe_header)" ]] || abbruch 'zweiter Rückweg wirkt nicht'
./deploy.sh "$image"
gesund
[[ "$(env_wert API_IMAGE)" == "$image" ]] || abbruch 'Image nicht zurück'
docker rmi "$anderes" >/dev/null

echo '== Neustart lädt eine ausgetauschte Datei (Einzeldatei-Mount)'
cp Caddyfile.eins Caddyfile.tausch
chmod 644 Caddyfile.tausch
mv Caddyfile.tausch Caddyfile
[[ -z "$(probe_header)" ]] || abbruch 'ohne Neustart schon geändert'
docker compose restart caddy
warte_auf_website
[[ "$(probe_header)" == eins ]] || abbruch 'Neustart lädt die neue Datei nicht'
hochladen compose.gut Caddyfile.gut
./deploy.sh "$image"

echo '== TLS-Werte: Tippfehler wird vor dem Neuerstellen abgewiesen'
cp -p .env env.gut
vorher="$(caddy_id)"
printf 'LIVE_TLS=force_automat\n' >>.env
code=0
./deploy.sh --tls || code=$?
[[ "$code" != 0 ]] || abbruch 'Tippfehler in LIVE_TLS angenommen'
[[ "$(caddy_id)" == "$vorher" ]] || abbruch 'Caddy wurde trotz Tippfehler angefasst'
sed -i 's/^LIVE_TLS=.*/LIVE_TLS=internal/' .env
./deploy.sh --tls
cp -p env.gut .env
rm env.gut

echo '== 404 ohne Fehlerseite bleibt aus dem Protokoll'
docker compose up -d --force-recreate --wait caddy
warte_auf_website
mv web/live/404.html 404.weg
code="$(web -o /dev/null -w '%{http_code}' https://goldsteinpt.de/gibt-es-nicht/)"
mv 404.weg web/live/404.html
[[ "$code" == 404 ]] || abbruch "ohne Fehlerseite: erwartet 404, ist $code"
protokoll
if grep -q gibt-es-nicht fehler.log; then abbruch '404 steht im Fehlerprotokoll'; fi

echo '== Protokoll ohne IP, Kopfzeilen, Token und Reset-Code'
docker compose stop api
docker compose restart caddy
warte_auf_website
antwort="$(web -X POST -H 'Content-Type: application/json' -H 'X-Geheim: merkmal-4711' -d '{}' \
  -w '\n%{http_code} %{content_type}' https://goldsteinpt.de/kontakt)"
echo "$antwort"
[[ "$antwort" == *$'\n503 application/json; charset=utf-8' ]] || abbruch 'Formular ohne API'
# Das abgefangene 503 protokolliert Caddy nicht. Der API-Block reicht den Fehler
# weiter, dort steht das 502 mit der Anfrage im Protokoll.
anfrage() {
  local code
  code="$(curl --silent --insecure -o /dev/null -w '%{http_code}' -H 'X-Geheim: merkmal-4711' \
    "https://localhost:8443$1")"
  [[ "$code" == 502 ]] || abbruch "API weg: $1 erwartet 502, ist $code"
}
anfrage /health
anfrage '/api/auth/reset-password/geheimcode4711?callbackURL=https%3A%2F%2Fx'
anfrage '/api/auth/verify-email?token=geheimtoken4711&callbackURL=%2F'
# Ein Container namens "api", der nicht lauscht: Der Fehlertext nennt seine IP.
docker compose run -d --no-deps --use-aliases --name "${COMPOSE_PROJECT_NAME:-goldstein}-stumm" \
  --entrypoint sleep api 60 >/dev/null
docker compose restart caddy
warte_auf_website
anfrage /stumm
docker rm -f "${COMPOSE_PROJECT_NAME:-goldstein}-stumm" >/dev/null
protokoll
cat fehler.log
grep -q '"uri":"/health"' fehler.log || abbruch 'kein Fehlerprotokoll für das 502'
grep -qF '"uri":"/api/auth/reset-password/[entfernt]"' fehler.log || abbruch 'Reset-Adresse fehlt'
grep -qF '"uri":"/api/auth/verify-email?[entfernt]"' fehler.log || abbruch 'Bestätigungsadresse fehlt'
grep -qF '"msg":"dial tcp [entfernt] connect: connection refused"' fehler.log ||
  abbruch 'Fehlertext nicht gefiltert'
if grep -Eq 'remote_ip|client_ip|remote_port|"headers"|resp_headers|merkmal-4711|geheimcode|geheimtoken|dial tcp [0-9]' fehler.log; then
  abbruch 'Fehlerprotokoll enthält IP-Adresse, Kopfzeilen, Token oder Code'
fi
docker compose start api
docker compose up -d --wait
rm -rf attrappe .stand fehler.log kaputt.log compose.gut compose.neuer Caddyfile.gut Caddyfile.eins \
  Caddyfile.kaputt compose.yaml.abgelehnt Caddyfile.abgelehnt compose.yaml.vorher Caddyfile.vorher
echo 'Probelauf bestanden.'
