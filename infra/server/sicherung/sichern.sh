#!/usr/bin/env bash
# Nächtliche Sicherung (#109): Datenbank und Mediendateien, verschlüsselt mit
# restic auf die Hetzner Storage Box. Läuft als deploy per systemd-Timer
# (systemd/goldstein-sicherung.timer). Von Hand: sicherung/sichern.sh
set -euo pipefail
# shellcheck source=infra/server/sicherung/gemeinsam.sh
source "$(dirname "$0")/gemeinsam.sh"

echo 'Datenbank sichern'
# Rollen getrennt, weil pg_dump sie nicht enthält. Erst fertig schreiben, dann umbenennen.
docker compose exec -T postgres sh -ec '
  pg_dumpall -U postgres --roles-only > /sicherung/rollen.sql.neu
  pg_dump -U postgres -d goldstein --format=custom --create --file=/sicherung/goldstein.dump.neu
  mv /sicherung/rollen.sql.neu /sicherung/rollen.sql
  mv /sicherung/goldstein.dump.neu /sicherung/goldstein.dump'

if ! restic cat config >/dev/null 2>&1; then
  echo 'Kein Repo gefunden, lege es an'
  restic init
fi

echo 'Hochladen'
restic backup --host goldstein --tag nacht /daten
# Gelöschte Konten verschwinden so nach spätestens drei Monaten auch aus den
# Sicherungen (Speicherfrist in der Datenschutzerklärung).
echo 'Alte Stände aufräumen: 7 Tage, 4 Wochen, 3 Monate'
restic forget --host goldstein --keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune
echo 'Stichprobe der Daten prüfen'
restic check --read-data-subset=5%
