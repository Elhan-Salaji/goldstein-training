#!/usr/bin/env bash
# Probe der Wiederherstellung (#109): letzte Sicherung in eine leere Datenbank
# ohne Netz zurückspielen und zählen. Die laufende Datenbank bleibt unberührt.
# Läuft monatlich (systemd/goldstein-pruefung.timer). Von Hand: sicherung/pruefen.sh
set -euo pipefail
# shellcheck source=infra/server/sicherung/gemeinsam.sh
source "$(dirname "$0")/gemeinsam.sh"

image="$(docker compose config --images postgres)"
name="goldstein-probe-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$name" --network none \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" "$image" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$name" pg_isready -U postgres -q 2>/dev/null && break
  sleep 1
done

echo 'Rollen zurückspielen'
# "role postgres already exists" ist erwartet und harmlos.
restic dump --host goldstein latest /daten/datenbank/rollen.sql |
  docker exec -i "$name" psql -U postgres -q -o /dev/null 2>&1 | grep -v 'already exists' || true
echo 'Datenbank zurückspielen'
restic dump --host goldstein latest /daten/datenbank/goldstein.dump |
  docker exec -i "$name" pg_restore -U postgres --create --exit-on-error -d postgres

docker exec "$name" psql -U postgres -d goldstein -At -c "
  SELECT 'Konten:   ' || count(*) FROM \"user\";
  SELECT 'Übungen:  ' || count(*) FROM exercise;
  SELECT 'Workouts: ' || count(*) FROM workout;"
restic snapshots --host goldstein --latest 1
echo 'Wiederherstellung geprüft.'
