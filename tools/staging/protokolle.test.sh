#!/usr/bin/env bash
# Belegt in einem Wegwerf-Container mit Debian 13, systemd und OpenSSH, was
# infra/server/protokolle.sh aufhebt und wie lange. Echte Anmeldungen und echte
# sudo-Aufrufe; die 30 Tage täuscht faketime dem Auszug vor, die Löschung des
# Journals nach 7 Tagen ersetzt eine erzwungene Rotation. Der Container läuft
# privilegiert, weil systemd das braucht. Aufruf im Repo:
# tools/staging/protokolle.test.sh
# Die Hilfsfunktionen ruft nur "gilt", "nie" oder trap auf.
# shellcheck disable=SC2329
set -euo pipefail

if [[ "${1:-}" != --im-container ]]; then
  repo="$(cd "$(dirname "$0")/../.." && pwd)"
  abbild=gt-devops-protokolle
  docker build -q -t "$abbild" - <<'DOCKERFILE'
FROM debian:trixie@sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2
RUN apt-get update -q \
  && apt-get install -y -q --no-install-recommends systemd systemd-sysv dbus openssh-server openssh-client sudo faketime logrotate libpam-wtmpdb wtmpdb libpam-lastlog2 lastlog2 \
  && rm -rf /var/lib/apt/lists/*
DOCKERFILE
  aufraeumen() {
    docker rm -f -v "$abbild" >/dev/null 2>&1 || true
    docker rmi "$abbild" >/dev/null 2>&1 || true
  }
  trap aufraeumen EXIT
  docker run -d --name "$abbild" --privileged --tmpfs /run --tmpfs /run/lock \
    -v "$repo:/repo:ro" "$abbild" /sbin/init >/dev/null
  docker exec "$abbild" bash /repo/tools/staging/protokolle.test.sh --im-container
  exit
fi

skript=/repo/infra/server/protokolle.sh
ziel=/var/log/goldstein/anmeldungen
programm=/usr/local/sbin/goldstein-protokolle
fehler=0
# grep ohne -q: Sonst bricht es die Pipe ab, und "nie" hielte das für Erfolg.
# gilt <Beschreibung> <Befehl…> bzw. nie <Beschreibung> <Befehl…>
gilt() {
  local was="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "ok      $was"
  else
    echo "FEHLER  $was"
    fehler=1
  fi
}
nie() {
  local was="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "FEHLER  $was"
    fehler=1
  else
    echo "ok      $was"
  fi
}
in_datei() { cat "$ziel"/*.log 2>/dev/null | grep -- "$1" >/dev/null; }
anzahl() { cat "$ziel"/*.log 2>/dev/null | grep -c -- "$1" || true; }
im_journal() {
  journalctl --sync
  journalctl --quiet --no-pager | grep -- "$1" >/dev/null
}
anmelden() {
  ssh -tt -q -i /root/schluessel -o StrictHostKeyChecking=no -o BatchMode=yes "$1@127.0.0.1" true
}

for _ in $(seq 60); do
  [[ "$(systemctl is-system-running 2>/dev/null)" =~ ^(running|degraded)$ ]] && break
  sleep 1
done
mkdir -p /var/log/journal
systemctl restart systemd-journald
journalctl --flush
ssh-keygen -q -t ed25519 -N '' -f /root/schluessel
useradd --create-home --shell /bin/bash elhan
usermod --password '*' elhan
install -d -m 700 -o elhan -g elhan /home/elhan/.ssh
install -m 600 -o elhan -g elhan /root/schluessel.pub /home/elhan/.ssh/authorized_keys
printf 'elhan ALL=(ALL) NOPASSWD:ALL\n' >/etc/sudoers.d/elhan
systemctl start ssh
dpkg-query -W -f='${Package} ${Version}\n' systemd openssh-server sudo logrotate wtmpdb lastlog2

echo '== Einträge vor dem Einrichten'
anmelden elhan
anmelden fremder || true
runuser -u elhan -- sudo -n /usr/bin/id -u >/dev/null
logger -t kernel 'UFW BLOCK SRC=203.0.113.9'
logger -t login "ROOT LOGIN  on '/dev/tty1'"
runuser -u elhan -- logger -t probe 'aus der Sitzung von elhan'
sleep 1
gilt 'Journal hat die Anmeldung' im_journal 'Accepted publickey for elhan'
gilt 'Journal hat den Fehlversuch' im_journal 'Invalid user fremder'
gilt 'Journal hat die Firewall-Meldung' im_journal '203.0.113.9'

echo '== Einrichten, zweimal'
bash "$skript"
bash "$skript"
gilt 'Auszug hat die frühere Anmeldung' in_datei 'Accepted publickey for elhan'
gilt 'Auszug hat den sudo-Aufruf' in_datei 'COMMAND=/usr/bin/id -u'
nie 'Auszug ohne Fehlversuch' in_datei 'fremder'
nie 'Auszug ohne Firewall-Meldung' in_datei '203.0.113.9'
gilt 'Anmeldung steht genau einmal darin' test "$(anzahl 'Accepted publickey')" = 1
gilt 'sudo-Aufruf steht genau einmal darin' test "$(anzahl 'COMMAND=/usr/bin/id -u')" = 1
gilt 'Auszug hat die Anmeldung an der Konsole' in_datei 'ROOT LOGIN'
gilt 'Journal ohne Dateien je Benutzer' test -z "$(find /var/log/journal -name 'user-*.journal' ! -name '*@*')"
gilt 'wtmp.db und lastlog2.db nur für root' \
  test "$(stat -c '%a %U' /var/log/wtmp.db /var/lib/lastlog/lastlog2.db | sort -u)" = '600 root'
gilt 'neue Anmeldung steht in wtmp.db' sh -c 'wtmpdb last | grep elhan >/dev/null'
gilt 'neue Anmeldung steht in lastlog2' sh -c 'lastlog2 -u elhan | grep 127.0.0.1 >/dev/null'
gilt 'Ordner 700, Dateien 600, alles root' \
  test "$(stat -c '%a %U' /var/log/goldstein "$ziel" "$ziel"/*.log "$ziel/.cursor" | sort -u | tr '\n' ',')" = '600 root,700 root,'
nie 'elhan kann ohne sudo nicht lesen' runuser -u elhan -- ls "$ziel"
gilt 'Timer läuft und ist eingeschaltet' systemctl is-enabled goldstein-protokolle.timer
gilt 'Journal auf 7 Tage begrenzt' grep -qx 'MaxRetentionSec=7day' /etc/systemd/journald.conf.d/50-goldstein.conf
systemctl list-timers --no-pager goldstein-protokolle.timer | sed -n 2p
anmelden elhan
journalctl --sync
systemctl start goldstein-protokolle.service
gilt 'neue Anmeldung kommt einmal dazu' test "$(anzahl 'Accepted publickey')" = 2

echo '== Lesefehler'
marke="$(cat "$ziel/.cursor")"
mkdir /tmp/kaputt
printf '#!/bin/sh\nexit 1\n' >/tmp/kaputt/journalctl
chmod +x /tmp/kaputt/journalctl
nie 'Auszug meldet den Fehler' env PATH="/tmp/kaputt:$PATH" "$programm" auszug
gilt 'Lesemarke bleibt stehen' test "$(cat "$ziel/.cursor")" = "$marke"

echo '== Obergrenze im Journal: der tägliche Lauf selbst, Tage mit faketime'
faketime -f '+6d' "$programm" auszug
gilt 'nach 6 Tagen noch im Journal' im_journal '203.0.113.9'
faketime -f '+8d' "$programm" auszug
nie 'nach 8 Tagen Firewall-Meldung weg' im_journal '203.0.113.9'
nie 'nach 8 Tagen Anmeldung weg' im_journal 'Accepted publickey'
gilt 'Anmeldungen im Auszug noch da' test "$(anzahl 'Accepted publickey')" = 2
gilt 'sudo im Auszug noch da' in_datei 'COMMAND=/usr/bin/id -u'
anmelden elhan
journalctl --sync
"$programm" auszug
gilt 'nach der Löschung geht es mit neuen Einträgen weiter' test "$(anzahl 'Accepted publickey')" = 3

echo '== Frist von 30 Tagen'
ls "$ziel"
faketime -f '+29d' "$programm" auszug
gilt 'nach 29 Tagen noch da' test "$(anzahl 'Accepted publickey')" = 3
faketime -f '+30d' "$programm" auszug
nie 'nach 30 Tagen keine Anmeldung mehr' in_datei 'Accepted'
nie 'nach 30 Tagen kein sudo mehr' in_datei 'COMMAND='
"$programm" auszug
nie 'Gelöschtes kommt nicht zurück' in_datei 'Accepted'

echo '== lastlog2 nach 29 und 31 Tagen'
anmelden elhan
faketime -f '+28d' "$programm" auszug
gilt 'nach 28 Tagen noch da' sh -c 'lastlog2 -u elhan | grep 127.0.0.1 >/dev/null'
faketime -f '+31d' "$programm" auszug
nie 'nach 31 Tagen weg' sh -c 'lastlog2 -u elhan | grep 127.0.0.1'

echo '== btmp, wtmp, wtmp.db: ein logrotate-Lauf je Tag'
rm -f /var/lib/logrotate/status
anmelden elhan
printf 'MARKE-FEHLVERSUCH\n' >>/var/log/btmp
printf 'MARKE-ANMELDUNG\n' >>/var/log/wtmp
steht() { grep -a -- "$1" "$2"* >/dev/null 2>&1; }
in_wtmpdb() {
  local datei
  for datei in /var/log/wtmp.db*; do
    wtmpdb last -f "$datei" 2>/dev/null
  done | grep elhan >/dev/null
}
for tag in $(seq 0 31); do
  faketime -f "+${tag}d" logrotate /etc/logrotate.conf
  case "$tag" in
    6) gilt 'btmp: nach 6 Tagen noch da' steht MARKE-FEHLVERSUCH /var/log/btmp ;;
    7) nie 'btmp: nach 7 Läufen gelöscht' steht MARKE-FEHLVERSUCH /var/log/btmp ;;
    29)
      gilt 'wtmp: nach 29 Tagen noch da' steht MARKE-ANMELDUNG /var/log/wtmp
      gilt 'wtmp.db: nach 29 Tagen noch da' in_wtmpdb
      gilt 'gedrehte Dateien nur für root' \
        test "$(stat -c '%a %U' /var/log/wtmp /var/log/wtmp.[0-9]* /var/log/wtmp.db* | sort -u)" = '600 root'
      ;;
    30)
      nie 'wtmp: nach 30 Läufen gelöscht' steht MARKE-ANMELDUNG /var/log/wtmp
      nie 'wtmp.db: nach 30 Läufen gelöscht' in_wtmpdb
      ;;
  esac
done
anmelden elhan
gilt 'nach dem Drehen schreibt wtmp.db weiter' sh -c 'wtmpdb last | grep elhan >/dev/null'

echo '== journald selbst, Mechanismus mit kurzen Werten'
printf '[Journal]\nMaxRetentionSec=8s\nMaxFileSec=3s\n' >/etc/systemd/journald.conf.d/90-probe.conf
systemctl restart systemd-journald
logger -t probe MARKE-KURZ
sleep 5
logger -t probe zweite
sleep 6
logger -t probe dritte
sleep 2
nie 'journald löscht ohne unser Zutun' im_journal MARKE-KURZ

exit "$fehler"
