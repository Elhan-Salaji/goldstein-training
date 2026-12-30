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
  && apt-get install -y -q --no-install-recommends systemd systemd-sysv dbus openssh-server openssh-client sudo faketime \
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
  ssh -q -i /root/schluessel -o StrictHostKeyChecking=no -o BatchMode=yes "$1@127.0.0.1" true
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
dpkg-query -W -f='${Package} ${Version}\n' systemd openssh-server sudo

echo '== Einträge vor dem Einrichten'
anmelden elhan
anmelden fremder || true
runuser -u elhan -- sudo -n /usr/bin/id -u >/dev/null
logger -t kernel 'UFW BLOCK SRC=203.0.113.9'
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

echo '== Nach 7 Tagen (erzwungen: Rotation, Journal leeren)'
journalctl --rotate >/dev/null 2>&1
journalctl --vacuum-time=1s >/dev/null 2>&1
sleep 2
journalctl --rotate >/dev/null 2>&1
journalctl --vacuum-time=1s >/dev/null 2>&1
nie 'Firewall-Meldung aus dem Journal weg' im_journal '203.0.113.9'
nie 'Anmeldung aus dem Journal weg' im_journal 'Accepted publickey'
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

exit "$fehler"
