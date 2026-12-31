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
  && apt-get install -y -q --no-install-recommends systemd systemd-sysv dbus openssh-server openssh-client sudo python3 faketime logrotate libpam-wtmpdb wtmpdb libpam-lastlog2 lastlog2 \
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
sudo_log=/var/log/goldstein/sudo/sudo.log
# Auch in gedrehten Dateien: Mit faketime dreht der Auszug selbst.
in_sudo() { grep -a -- "$1" "$sudo_log"* >/dev/null 2>&1; }
in_ablage() { grep -ra -- "$1" /var/log/goldstein >/dev/null 2>&1; }
als_root() { runuser -u elhan -- sudo -n "$@" >/dev/null; }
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

echo '== Einrichten ohne eine frühere Anmeldung'
gilt 'läuft durch' bash "$skript"
gilt 'Journal danach begrenzt' test -f /etc/systemd/journald.conf.d/50-goldstein.conf
# Zurück auf Anfang, die Datenbank von lastlog2 bleibt leer liegen.
rm -rf /var/log/goldstein /etc/systemd/journald.conf.d/50-goldstein.conf /etc/sudoers.d/91-goldstein-protokoll
systemctl restart systemd-journald
# Sonst zählt systemd die Neustarts zusammen und verweigert den nächsten.
systemctl reset-failed systemd-journald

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
als_root /usr/bin/id -g
gilt 'sudo schreibt in sein eigenes Log' in_sudo 'COMMAND=/usr/bin/id -g'
nie 'Auszug ohne Fehlversuch' in_datei 'fremder'
nie 'Auszug ohne Firewall-Meldung' in_datei '203.0.113.9'
gilt 'Anmeldung steht genau einmal darin' test "$(anzahl 'Accepted publickey')" = 1
gilt 'Auszug hat die Anmeldung an der Konsole' in_datei 'ROOT LOGIN'
find /var/log/journal -name 'user-*' -printf '%f %s\n'
gilt 'Journal ohne Dateien je Benutzer' test -z "$(find /var/log/journal -name 'user-*.journal' ! -name '*@*')"
gilt 'wtmp.db und lastlog2.db nur für root' \
  test "$(stat -c '%a %U' /var/log/wtmp.db /var/lib/lastlog/lastlog2.db | sort -u)" = '600 root'
gilt 'neue Anmeldung steht in wtmp.db' sh -c 'wtmpdb last | grep elhan >/dev/null'
gilt 'neue Anmeldung steht in lastlog2' sh -c 'lastlog2 -u elhan | grep 127.0.0.1 >/dev/null'
gilt 'Ordner 700, Dateien 600, alles root' \
  test "$(stat -c '%a %U' /var/log/goldstein "$ziel" "$ziel"/*.log "$ziel/.cursor" "${sudo_log%/*}" "$sudo_log" | sort -u | tr '\n' ',')" = '600 root,700 root,'
nie 'elhan kann ohne sudo nicht lesen' runuser -u elhan -- ls "$ziel"
gilt 'Timer läuft und ist eingeschaltet' systemctl is-enabled goldstein-protokolle.timer
gilt 'Journal auf 7 Tage begrenzt' grep -qx 'MaxRetentionSec=7day' /etc/systemd/journald.conf.d/50-goldstein.conf
gilt 'Timer stündlich' grep -qx 'OnCalendar=hourly' /etc/systemd/system/goldstein-protokolle.timer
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
faketime -f '+6d' "$programm" auszug || true
gilt 'nach 6 Tagen noch im Journal' im_journal '203.0.113.9'
faketime -f '+8d' "$programm" auszug || true
nie 'nach 8 Tagen Firewall-Meldung weg' im_journal '203.0.113.9'
nie 'nach 8 Tagen Anmeldung weg' im_journal 'Accepted publickey'
gilt 'Anmeldungen im Auszug noch da' test "$(anzahl 'Accepted publickey')" = 2
gilt 'sudo-Log noch da' in_sudo 'COMMAND=/usr/bin/id -g'
anmelden elhan
journalctl --sync
"$programm" auszug || true
gilt 'nach der Löschung geht es mit neuen Einträgen weiter' test "$(anzahl 'Accepted publickey')" = 3

echo '== Frist von 30 Tagen'
ls "$ziel"
faketime -f '+29d' "$programm" auszug || true
gilt 'nach 29 Tagen noch da' test "$(anzahl 'Accepted publickey')" = 3
faketime -f '+30d' "$programm" auszug || true
nie 'nach 30 Tagen keine Anmeldung mehr' in_datei 'Accepted'
"$programm" auszug || true
nie 'Gelöschtes kommt nicht zurück' in_datei 'Accepted'

echo '== lastlog2 nach 29 und 31 Tagen'
anmelden elhan
faketime -f '+28d' "$programm" auszug || true
gilt 'nach 28 Tagen noch da' sh -c 'lastlog2 -u elhan | grep 127.0.0.1 >/dev/null'
faketime -f '+31d' "$programm" auszug || true
nie 'nach 31 Tagen weg' sh -c 'lastlog2 -u elhan | grep 127.0.0.1'

echo '== Angriffe als Benutzer ohne Rechte'
useradd --create-home --shell /bin/bash web
cat >/tmp/angriff.py <<'PY'
import os, socket, struct, sys
s = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
ziel = "/run/systemd/journal/socket"
def nachricht(name, text):
    kopf = b"SYSLOG_IDENTIFIER=" + name + b"\n_UID=0\n_COMM=" + name + b"\n_EXE=/usr/bin/" + name
    return kopf + b"\nMESSAGE\n" + struct.pack("<Q", len(text)) + text + b"\n"
if sys.argv[1] == "anmeldung":
    s.sendto(nachricht(b"sshd-session", b"Accepted publickey for root from GEFAELSCHT-SOCKET"), ziel)
    s.sendto(nachricht(b"login", b"ROOT LOGIN  on GEFAELSCHT-SOCKET"), ziel)
else:
    for name in (b"sudo", b"sshd-session", b"login"):
        s.sendto(nachricht(name, b"harmlos\nzz/boom x sudo: GEFAELSCHT-SOCKET"), ziel)
        s.sendto(nachricht(name, b"zz-immer x sudo: GEFAELSCHT-SOCKET"), ziel)
        s.sendto(nachricht(name, b"9999-12-31 x sudo: GEFAELSCHT-SOCKET"), ziel)
    sys.exit()
try:
    s.sendmsg([nachricht(b"sshd-session", b"Accepted GEFAELSCHT-UID")],
              [(socket.SOL_SOCKET, socket.SCM_CREDENTIALS, struct.pack("3i", os.getpid(), 0, 0))], 0, ziel)
    print("FEHLER  Absenderkennung root liess sich vortaeuschen")
except PermissionError:
    print("ok      Kernel verweigert die vorgetaeuschte Kennung root")
PY
# Zuerst nur erfundene Anmeldungen, danach die Texte, die den Lauf stören sollen.
runuser -u web -- python3 /tmp/angriff.py anmeldung
runuser -u web -- logger -t sshd-session 'Accepted publickey for root from GEFAELSCHT-LOGGER'
journalctl --sync
gilt 'die erfundene Anmeldung steht im Journal' im_journal 'GEFAELSCHT-SOCKET'
"$programm" auszug || true
nie 'erfundene Anmeldung nicht in der Ablage' in_ablage 'GEFAELSCHT'
runuser -u web -- python3 /tmp/angriff.py gift
for text in $'harmlos\nzz/boom x sudo: GEFAELSCHT-LOGGER' 'zz-immer x sudo: GEFAELSCHT-LOGGER' \
  '9999-12-31 x sudo: GEFAELSCHT-LOGGER'; do
  runuser -u web -- logger -t sudo -- "$text"
done
journalctl --sync
gilt 'Auszug läuft trotzdem durch' "$programm" auszug
als_root /usr/bin/echo NACH-DEM-ANGRIFF
gilt 'spätere sudo-Aufrufe stehen im Log' in_sudo 'NACH-DEM-ANGRIFF'
nie 'keine Fälschung in der Ablage' in_ablage 'GEFAELSCHT'
gilt 'nur erwartete Dateien' test -z "$(find /var/log/goldstein -mindepth 1 |
  grep -Ev '^/var/log/goldstein/(anmeldungen(/(\.cursor|\.rotiert|[0-9]{4}-[0-9]{2}-[0-9]{2}\.log))?|sudo(/sudo\.log(\.[0-9]+|\.selbst-[0-9]+)?)?)$')"

echo '== Echter sudo-Aufruf mit Zeilenumbruch und Sonderzeichen'
als_root /usr/bin/echo $'ERSTE\nZWEITE x sudo: "a" \'b\' $(id) ü'
gilt 'steht in einer Zeile' in_sudo 'ERSTE.*ZWEITE'
gilt 'Text beginnt keine eigene Zeile' \
  sh -c "test -s $sudo_log && ! grep -a '^ZWEITE' $sudo_log"

echo '== Zukunft, fremde Kennung, Umbruch aus dem Journal; fremde Dateien'
# Die Attrappe liefert, was journalctl im verlangten Format ausgäbe.
mkdir -p /tmp/erfunden
cat >/tmp/erfunden/journalctl <<'SH'
#!/bin/sh
case "$*" in
*--output=json*)
  z=$(date +%s)000000
  printf '{"__REALTIME_TIMESTAMP":"253402214400000000","_UID":"0","SYSLOG_IDENTIFIER":"sshd-session","MESSAGE":"Accepted ZUKUNFT"}\n'
  printf '{"__REALTIME_TIMESTAMP":"%s","_UID":"1000","SYSLOG_IDENTIFIER":"sshd-session","MESSAGE":"Accepted FREMD"}\n' "$z"
  printf '{"__REALTIME_TIMESTAMP":"%s","_UID":"0","SYSLOG_IDENTIFIER":"sshd-session","MESSAGE":"Accepted UMBRUCH\\n9999-12-31 ZWEITZEILE"}\n' "$z"
  ;;
*--output=short-iso*)
  echo '9999-12-31T00:00:00+0000 h sshd-session[1]: Accepted ZUKUNFT'
  echo "$(date +%F)T00:00:00+0000 h sshd-session[1]: Accepted FREMD"
  ;;
*) exec /usr/bin/journalctl "$@" ;;
esac
SH
chmod +x /tmp/erfunden/journalctl
mkdir -p "$ziel/zz"
touch "$ziel/zz-immer.log" "$ziel/9999-12-31.log" "$ziel/.rest" /var/log/goldstein/liegengeblieben
env PATH="/tmp/erfunden:$PATH" "$programm" auszug || true
nie 'Zukunftsdatum ohne Datei und Eintrag' in_ablage 'ZUKUNFT'
nie 'Eintrag ohne root zählt nicht' in_ablage 'FREMD'
gilt 'Umbruch bleibt in einer Zeile' in_datei 'UMBRUCH\\n9999-12-31 ZWEITZEILE'
for rest in "$ziel/zz" "$ziel/zz-immer.log" "$ziel/9999-12-31.log" "$ziel/.rest" /var/log/goldstein/liegengeblieben; do
  nie "aufgeräumt: ${rest#/var/log/goldstein/}" test -e "$rest"
done

echo '== Gedrehte sudo-Dateien nach Alter'
touch -d '28 days ago' "$sudo_log.7"
touch -d '30 days ago' "$sudo_log.8"
"$programm" auszug || true
gilt '28 Tage alt bleibt' test -e "$sudo_log.7"
nie '30 Tage alt ist gelöscht' test -e "$sudo_log.8"
rm -f "$sudo_log.7"

echo '== logrotate fällt aus: sudo.log dreht sich selbst'
rm -f "$sudo_log"*
als_root /usr/bin/echo FRISCH
faketime -f '+35h' "$programm" auszug || true
gilt 'nach 35 Stunden nicht gedreht' grep -a FRISCH "$sudo_log"
faketime -f '+37h' "$programm" auszug || true
gilt 'nach 37 Stunden gedreht' sh -c "grep -a FRISCH $sudo_log.selbst-*"
nie 'aktive Datei ohne den alten Eintrag' grep -a FRISCH "$sudo_log"
als_root /usr/bin/echo DANACH
gilt 'sudo schreibt weiter, nur für root' \
  sh -c "grep -a DANACH $sudo_log && test \"\$(stat -c '%a %U' $sudo_log)\" = '600 root'"
printf 'ohne Datum\n' >"$sudo_log"
"$programm" auszug || true
nie 'Datei ohne lesbares Datum wird gedreht' test -e "$sudo_log"
touch -d '30 days ago' "$sudo_log".selbst-*
"$programm" auszug || true
nie 'selbst gedrehte Datei nach 30 Tagen gelöscht' sh -c "ls $sudo_log.selbst-*"

echo '== Wächter: Alarm ohne Adressen'
# Ohne Docker im Container: Die Attrappe gibt die Zeilen der API aus.
mkdir -p /tmp/api/bin
printf '#!/bin/sh\ncat /tmp/api/log\n' >/tmp/api/bin/docker
chmod +x /tmp/api/bin/docker
echo '100000.00 0' >/tmp/api/laufzeit
waechter() {
  env PATH="/tmp/api/bin:$PATH" GOLDSTEIN_DIR=/tmp/api UPTIME_DATEI=/tmp/api/laufzeit \
    bash /repo/infra/server/sicherung/waechter.sh >/tmp/api/ausgabe 2>&1
}
printf '{"level":30,"msg":"request completed","url":"/a?x=frau@example.org"}\n' >/tmp/api/log
gilt 'alles in Ordnung: kein Alarm' waechter
cat >/tmp/api/log <<'LOG'
{"level":50,"err":{"message":"frau@example.org"},"msg":"Aufräumen fehlgeschlagen"}
{"level":50,"time":1,"msg":"Mail verworfen, Warteschlange voll","warteschlange":"vorrang","verworfen":1}
{"level":50,"time":2,"msg":"Mail verworfen, Warteschlange voll","warteschlange":"normal","verworfen":1}
{"level":50,"time":3,"msg":"Mail verworfen, Warteschlange voll","warteschlange":"normal","verworfen":2}
LOG
nie 'Alarm bei Fehlern der API' waechter
gilt 'nennt das Aufräumen' grep -q 'Aufräumen fehlgeschlagen: 1' /tmp/api/ausgabe
gilt 'nennt Vorrang' grep -q 'Vorrang.*: 1' /tmp/api/ausgabe
gilt 'nennt die anderen Mails' grep -q 'Sonstige Mails verworfen: 2' /tmp/api/ausgabe
nie 'ohne Adresse' grep -q '@' /tmp/api/ausgabe
: >/tmp/api/log
touch -d '3 hours ago' /var/lib/goldstein-protokolle.stand
nie 'Alarm, wenn der Protokoll-Lauf über zwei Stunden fehlt' waechter
gilt 'nennt den Timer' grep -q goldstein-protokolle.timer /tmp/api/ausgabe
echo '600.00 0' >/tmp/api/laufzeit
gilt 'kurz nach dem Start noch kein Alarm' waechter
echo '100000.00 0' >/tmp/api/laufzeit
"$programm" auszug || true
gilt 'nach einem Lauf wieder still' waechter
printf '#!/bin/sh\nexit 1\n' >/tmp/api/bin/docker
nie 'Alarm, wenn das API-Log nicht lesbar ist' waechter

echo '== Zwei Läufe zugleich'
# Langsames Lesen, damit sich die Läufe sicher überschneiden.
mkdir -p /tmp/langsam
printf '#!/bin/sh\ncase "$*" in *--cursor-file*) /usr/bin/journalctl "$@"; sleep 3 ;; *) exec /usr/bin/journalctl "$@" ;; esac\n' >/tmp/langsam/journalctl
chmod +x /tmp/langsam/journalctl
"$programm" auszug || true
vorher="$(anzahl 'Accepted publickey for elhan')"
anmelden elhan
journalctl --sync
env PATH="/tmp/langsam:$PATH" "$programm" auszug &
sleep 1
env PATH="/tmp/langsam:$PATH" "$programm" auszug || true
wait
gilt 'Anmeldung steht nur einmal mehr darin' test "$(anzahl 'Accepted publickey for elhan')" = $((vorher + 1))

echo '== Auslesen scheitert, die Fristen gelten trotzdem'
mkdir -p /tmp/ohne
printf '#!/bin/sh\ncase "$*" in *--cursor-file*) exit 1 ;; *) exec /usr/bin/journalctl "$@" ;; esac\n' >/tmp/ohne/journalctl
chmod +x /tmp/ohne/journalctl
anmelden elhan
logger -t probe 'MARKE-ALT'
journalctl --sync
touch "$ziel/2000-01-01.log"
nie 'Dienst meldet den Fehler' faketime -f '+31d' env PATH="/tmp/ohne:$PATH" "$programm" auszug
nie 'alte Tagesdatei gelöscht' test -e "$ziel/2000-01-01.log"
nie 'Journal trotzdem gekürzt' im_journal 'MARKE-ALT'
nie 'lastlog2 trotzdem geräumt' sh -c 'lastlog2 -u elhan | grep 127.0.0.1'

echo '== Ablage fehlt'
rm -rf /var/log/goldstein
"$programm" auszug || true
als_root /usr/bin/echo NEU-ANGELEGT
gilt 'Ordner wieder da, nur für root' \
  test "$(stat -c '%a %U' /var/log/goldstein "$ziel" "${sudo_log%/*}" | sort -u)" = '700 root'
gilt 'sudo schreibt wieder' in_sudo 'NEU-ANGELEGT'

echo '== btmp, wtmp, wtmp.db, sudo: ein logrotate-Lauf je Tag'
rm -f /var/lib/logrotate/status
anmelden elhan
printf 'MARKE-FEHLVERSUCH\n' >>/var/log/btmp
printf 'MARKE-ANMELDUNG\n' >>/var/log/wtmp
als_root /usr/bin/echo MARKE-SUDO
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
      gilt 'sudo-Log: nach 29 Tagen noch da' steht MARKE-SUDO "$sudo_log"
      gilt 'gedrehte Dateien nur für root' \
        test "$(stat -c '%a %U' /var/log/wtmp /var/log/wtmp.[0-9]* /var/log/wtmp.db* | sort -u)" = '600 root'
      ;;
    30)
      nie 'wtmp: nach 30 Läufen gelöscht' steht MARKE-ANMELDUNG /var/log/wtmp
      nie 'wtmp.db: nach 30 Läufen gelöscht' in_wtmpdb
      nie 'sudo-Log: nach 30 Läufen gelöscht' steht MARKE-SUDO "$sudo_log"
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
