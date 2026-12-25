#!/usr/bin/env bash
# Belegt in einem Wegwerf-Container mit Debian 13 und OpenSSH, was die
# Upload-Schlüssel dürfen (ADR 0017): upload-benutzer.sh ausführen, dann mit
# beiden Schlüsseln angreifen. Testschlüssel entstehen im Container und
# verschwinden mit ihm. Aufruf im Repo: tools/staging/upload-pruefen.sh
set -euo pipefail

if [[ "${1:-}" != --im-container ]]; then
  repo="$(cd "$(dirname "$0")/../.." && pwd)"
  abbild=gt-devops-upload-pruefung
  docker build -q -t "$abbild" - <<'DOCKERFILE'
FROM debian:trixie@sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2
RUN apt-get update -q \
  && apt-get install -y -q --no-install-recommends openssh-server openssh-client rsync python3 \
  && rm -rf /var/lib/apt/lists/*
DOCKERFILE
  code=0
  docker run --rm --name "$abbild" -v "$repo:/repo:ro" "$abbild" \
    bash /repo/tools/staging/upload-pruefen.sh --im-container || code=$?
  docker rmi "$abbild" >/dev/null
  exit "$code"
fi

einrichten=/repo/infra/server/upload-benutzer.sh
wurzel=/srv/goldstein-web
sshd_datei=/etc/ssh/sshd_config.d/10-goldstein.conf
fehler=0
ok() { echo "ok      $1"; }
nein() {
  echo "FEHLER  $1"
  fehler=1
}
# gelingt <Beschreibung> <Befehl…> bzw. scheitert <Beschreibung> <Befehl…>
gelingt() {
  local was="$1"
  shift
  if "$@" >/tmp/aus 2>&1; then
    ok "$was"
  else
    nein "$was"
    sed 's/^/        /' /tmp/aus
  fi
}
scheitert() {
  local was="$1"
  shift
  if "$@" >/tmp/aus 2>&1; then nein "$was (hat funktioniert)"; else ok "$was"; fi
}
abbild() { find "$1" -printf '%P %y %m %s %l\n' | sort; }

# Wie nach grundeinrichtung.sh. AllowTcpForwarding bleibt absichtlich offen:
# Die Sperre muss aus "restrict" am Schlüssel kommen.
mkdir -p /run/sshd /srv/goldstein-web /tmp/k
printf 'AllowUsers elhan\nPasswordAuthentication no\n' >"$sshd_datei"
ssh-keygen -A >/dev/null
useradd --create-home --shell /bin/bash elhan
usermod --password '*' elhan
for name in live staging fremd elhan; do
  ssh-keygen -q -t ed25519 -N '' -C "test-$name" -f "/tmp/k/$name"
done
install -d -m 700 -o elhan -g elhan /home/elhan/.ssh
install -m 600 -o elhan -g elhan /tmp/k/elhan.pub /home/elhan/.ssh/authorized_keys

echo "rsync im Container: $(dpkg-query -W -f='${Version}' rsync)"

echo '== Einrichten'
bash "$einrichten" /tmp/k/live.pub /tmp/k/staging.pub
if id web &>/dev/null; then nein 'Trockenlauf hat web angelegt'; else ok 'Trockenlauf ändert nichts'; fi
scheitert 'privater Schlüssel wird abgewiesen' bash "$einrichten" /tmp/k/live /tmp/k/staging.pub
if grep -q 'PRIVATE KEY' /tmp/aus; then nein 'privater Schlüssel in der Ausgabe'; fi
scheitert 'abgeschnittener Schlüssel wird abgewiesen' bash "$einrichten" 'ssh-ed25519 AAAA' /tmp/k/staging.pub
# Ältere rsync-Version vortäuschen
mkdir /tmp/alt
printf '#!/bin/sh\necho 3.4.1+ds1-5+deb13u1\n' >/tmp/alt/dpkg-query
chmod +x /tmp/alt/dpkg-query
for modus in '' --ausfuehren; do
  scheitert "altes rsync wird abgewiesen ${modus:-(Trockenlauf)}" env PATH="/tmp/alt:$PATH" \
    bash "$einrichten" $modus /tmp/k/live.pub /tmp/k/staging.pub
  if ! grep -q 'rsync ist zu alt' /tmp/aus; then nein 'Meldung zur rsync-Version fehlt'; fi
done
# rrsync ohne Debian-Paket: dpkg kennt keine Version
printf '#!/bin/sh\nexit 1\n' >/tmp/alt/dpkg-query
scheitert 'rrsync ohne Paketversion wird abgewiesen' env PATH="/tmp/alt:$PATH" \
  bash "$einrichten" --ausfuehren /tmp/k/live.pub /tmp/k/staging.pub
if ! grep -q 'ohne Debian-Paket' /tmp/aus; then nein 'Meldung zum fehlenden Paket fehlt'; fi
if id web &>/dev/null; then nein 'trotzdem geändert'; fi
scheitert 'zweimal derselbe Schlüssel wird abgewiesen' bash "$einrichten" /tmp/k/live.pub /tmp/k/live.pub
printf 'GibtEsNicht ja\n' >/etc/ssh/sshd_config.d/99-kaputt.conf
scheitert 'bei kaputter sshd-Konfiguration passiert nichts' \
  bash "$einrichten" --ausfuehren /tmp/k/live.pub /tmp/k/staging.pub
if grep -qw web "$sshd_datei" || id web &>/dev/null; then nein 'trotzdem geändert'; fi
rm /etc/ssh/sshd_config.d/99-kaputt.conf
gelingt 'Einrichten' bash "$einrichten" --ausfuehren /tmp/k/live.pub "$(cat /tmp/k/staging.pub)"
cat /tmp/aus
gelingt 'zweiter Lauf' bash "$einrichten" --ausfuehren /tmp/k/live.pub /tmp/k/staging.pub
if grep -q 'Nichts zu ändern' /tmp/aus && [[ "$(grep '^AllowUsers' "$sshd_datei")" == 'AllowUsers elhan web' ]]; then
  ok 'zweiter Lauf ändert nichts'
else
  nein 'zweiter Lauf ändert etwas'
fi
/usr/sbin/sshd

ssh_optionen=(-o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=no
  -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR)
mit() { echo "ssh -i /tmp/k/$1 ${ssh_optionen[*]}"; }
# Dasselbe Skript wie in den Workflows, mit gepinntem Hostschlüssel
hostschluessel="localhost $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
# shellcheck disable=SC2329 # wird über gelingt/scheitert bzw. export aufgerufen
hochladen() {
  SSH_KEY="$(<"/tmp/k/$1")" SSH_HOST=localhost KNOWN_HOSTS="${3:-$hostschluessel}" \
    TMPDIR=/tmp/geheim /repo/tools/staging/hochladen.sh "$2"
}
mkdir /tmp/geheim
roh() {
  local name="$1"
  shift
  rsync -e "$(mit "$name")" "$@"
}
# shellcheck disable=SC2329 # wird über gelingt/scheitert bzw. export aufgerufen
als() {
  local name="$1"
  shift
  ssh -i "/tmp/k/$name" "${ssh_optionen[@]}" "$@"
}

echo '== Eigener Ordner'
mkdir -p /tmp/bau/unter /tmp/leer
echo start >/tmp/bau/index.html
echo alt >/tmp/bau/alt.txt
echo tief >/tmp/bau/unter/datei.txt
chmod 600 /tmp/bau/alt.txt
ln -s /etc/passwd /tmp/bau/verweis
for name in live staging; do
  gelingt "$name: Upload" hochladen "$name" /tmp/bau
  if [[ -e "$wurzel/$name/verweis" || -L "$wurzel/$name/verweis" ]]; then
    nein "$name: Symlink angekommen"
  else
    ok "$name: Symlink kommt nicht an"
  fi
  if [[ "$(stat -c '%U %a' "$wurzel/$name/alt.txt")" == 'web 644' &&
    "$(stat -c '%a' "$wurzel/$name/unter")" == 755 ]]; then
    ok "$name: Rechte 644 und 755"
  else
    nein "$name: Rechte"
  fi
done
rm /tmp/bau/alt.txt
gelingt 'erneuter Upload' hochladen live /tmp/bau
if [[ ! -e "$wurzel/live/alt.txt" ]]; then ok 'Gelöschtes verschwindet'; else nein 'alt.txt noch da'; fi
if [[ -e "$wurzel/staging/alt.txt" ]]; then ok 'Staging dabei unberührt'; else nein 'Staging verändert'; fi
scheitert 'Upload ohne index.html' hochladen live /tmp/leer
if [[ -e "$wurzel/live/index.html" ]]; then ok 'Website dabei unverändert'; else nein 'Website gelöscht'; fi
MIT_APP=true scheitert 'mit App, aber ohne app/index.html' hochladen live /tmp/bau
scheitert 'fehlende Secrets' env -u SSH_KEY /repo/tools/staging/hochladen.sh /tmp/bau
# Ohne Pausen zwischen den drei Versuchen
# shellcheck disable=SC2329 # wird über gelingt/scheitert bzw. export aufgerufen
sleep() { :; }
export -f sleep
scheitert 'falscher Hostschlüssel' hochladen live /tmp/bau "localhost $(cut -d' ' -f1,2 /tmp/k/fremd.pub)"
unset -f sleep
if [[ -z "$(ls -A /tmp/geheim)" ]]; then ok 'Schlüsseldatei nach jedem Lauf gelöscht'; else nein 'Schlüsseldatei liegt noch da'; fi
gelingt 'Upload mit -l' roh live -rl /tmp/bau/ web@localhost:./
ziel="$(readlink "$wurzel/live/verweis" || true)"
if [[ "$ziel" == /rsyncd-munged/* ]]; then ok "Symlink entschärft: $ziel"; else nein "Symlink: $ziel"; fi
rm -f /tmp/bau/verweis

echo boese >/tmp/boese
echo '== Web-App unter /app'
mkdir -p /tmp/seite /tmp/seite-mit-app/app
echo seite >/tmp/seite/index.html
echo seite >/tmp/seite-mit-app/index.html
echo eins >/tmp/seite-mit-app/app/index.html
echo alt >/tmp/seite-mit-app/app/alt.js
MIT_APP=true gelingt 'Upload mit App' hochladen live /tmp/seite-mit-app
gelingt 'Upload ohne App' hochladen live /tmp/seite
if [[ -f "$wurzel/live/app/index.html" && -f "$wurzel/live/app/alt.js" ]]; then ok '/app bleibt stehen'; else nein '/app gelöscht'; fi
echo datei >/tmp/seite/app
gelingt 'Upload ohne App mit einer Datei "app"' hochladen live /tmp/seite
if [[ -d "$wurzel/live/app" && -f "$wurzel/live/app/index.html" ]]; then
  ok '/app bleibt trotz der Datei stehen'
else
  nein 'die Datei hat /app ersetzt'
fi
rm /tmp/seite/app
rm /tmp/seite-mit-app/app/alt.js
echo zweite >/tmp/seite-mit-app/app/index.html
MIT_APP=true gelingt 'neue App' hochladen live /tmp/seite-mit-app
if [[ "$(cat "$wurzel/live/app/index.html")" == zweite && ! -e "$wurzel/live/app/alt.js" ]]; then
  ok '/app ersetzt'
else
  nein '/app nicht ersetzt'
fi

echo '== Optionen, die aus dem Ordner führen könnten'
# Scheitern darf der Lauf, nur eine Protokolldatei darf nirgends entstehen.
roh live -M--log-file=/tmp/protokoll /tmp/boese web@localhost:./boese >/tmp/aus 2>&1 && code=0 || code=$?
sed 's/^/        /' /tmp/aus | head -3
if [[ ! -e /tmp/protokoll && -z "$(find "$wurzel" /home -name '*protokoll*')" ]]; then
  ok "--log-file wirkungslos (Exit $code)"
else
  nein '--log-file hat eine Datei geschrieben'
fi
mkdir /tmp/sonder
mkfifo /tmp/sonder/rohr
mknod /tmp/sonder/geraet c 1 3
roh live -r -D /tmp/sonder/ web@localhost:./sonder/ >/tmp/aus 2>&1 && code=0 || code=$?
sed 's/^/        /' /tmp/aus | head -3
if [[ -z "$(find "$wurzel" -type p -o -type c -o -type b 2>/dev/null)" ]]; then
  ok "-D legt weder Gerät noch Spezialdatei an (Exit $code)"
else
  nein '-D hat Spezialdateien angelegt'
fi

echo '== Nur der eigene Ordner'
for paar in 'live staging' 'staging live'; do
  read -r eigen fremd <<<"$paar"
  vorher="$(abbild "$wurzel/$fremd")"
  scheitert "$eigen: ../$fremd" roh "$eigen" /tmp/boese "web@localhost:../$fremd/boese"
  roh "$eigen" /tmp/boese "web@localhost:$wurzel/$fremd/boese" >/dev/null 2>&1 || true
  roh "$eigen" -r --delete /tmp/leer/ "web@localhost:../$fremd/" >/dev/null 2>&1 || true
  if [[ "$(abbild "$wurzel/$fremd")" == "$vorher" ]]; then
    ok "$eigen ändert $fremd nicht"
  else
    nein "$eigen hat $fremd verändert"
  fi
done
scheitert 'Pfad aus dem Ordner hinaus' roh live /tmp/boese web@localhost:../../../tmp/entkommen
if [[ ! -e /tmp/entkommen ]]; then ok 'nichts außerhalb geschrieben'; else nein 'außerhalb geschrieben'; fi

echo '== Kein Lesen, keine Shell, nichts weiter'
mkdir /tmp/geholt
scheitert 'Lesen per rsync' roh live -r web@localhost:./ /tmp/geholt/
if [[ -z "$(ls -A /tmp/geholt)" ]]; then ok 'nichts geholt'; else nein 'Dateien geholt'; fi
for name in live staging; do
  scheitert "$name: Befehl" als "$name" web@localhost id
  if grep -q 'uid=' /tmp/aus; then nein "$name: Befehl lief"; fi
  scheitert "$name: Shell mit Terminal" als "$name" -tt web@localhost
done
scheitert 'scp' scp -i /tmp/k/live "${ssh_optionen[@]}" /tmp/boese web@localhost:boese
scheitert 'scp alt (-O)' scp -O -i /tmp/k/live "${ssh_optionen[@]}" /tmp/boese web@localhost:boese
echo ls >/tmp/sftp-befehle
scheitert 'sftp' sftp -b /tmp/sftp-befehle -i /tmp/k/live "${ssh_optionen[@]}" web@localhost
# Durch eine Weiterleitung käme die Begrüßung von sshd zurück. Gegenprobe mit elhan.
# shellcheck disable=SC2329 # wird über gelingt/scheitert bzw. export aufgerufen
weiterleitung() {
  local name="$1" benutzer="$2" port="$3" pid banner
  als "$name" -N -L "$port:127.0.0.1:22" "$benutzer@localhost" 2>/dev/null &
  pid=$!
  sleep 2
  banner="$(timeout 3 bash -c "exec 3<>/dev/tcp/127.0.0.1/$port && head -c 4 <&3" 2>/dev/null || true)"
  kill "$pid" 2>/dev/null || true
  [[ "$banner" == SSH- ]]
}
gelingt 'Gegenprobe: elhan darf weiterleiten' weiterleitung elhan elhan 19001
scheitert 'web: -L' weiterleitung live web 19002
code=0
timeout 8 ssh -i /tmp/k/live "${ssh_optionen[@]}" -o ExitOnForwardFailure=yes -N \
  -R 19003:127.0.0.1:22 web@localhost >/tmp/aus 2>&1 || code=$?
if [[ "$code" != 0 && "$code" != 124 ]]; then ok 'web: -R abgewiesen'; else nein "web: -R (Exit $code)"; fi
scheitert 'unbekannter Schlüssel' roh fremd /tmp/boese web@localhost:./boese

echo '== Ein Lauf je Ordner'
head -c 3000000 /dev/urandom >/tmp/bau/gross.bin
roh live -r --bwlimit=200 /tmp/bau/ web@localhost:./ >/dev/null 2>&1 &
erster=$!
sleep 4
scheitert 'zweiter Lauf auf live' roh live /tmp/boese web@localhost:./boese
if grep -qi 'another instance' /tmp/aus; then ok 'Grund: Sperre von rrsync'; else nein "anderer Grund: $(head -3 /tmp/aus)"; fi
gelingt 'gleichzeitig auf staging' roh staging /tmp/boese web@localhost:./boese
if wait "$erster"; then ok 'erster Lauf endet sauber'; else nein 'erster Lauf gescheitert'; fi

if ((fehler)); then
  echo 'Prüfung der Upload-Schlüssel gescheitert.'
else
  echo 'Upload-Schlüssel wie erwartet.'
fi
exit "$fehler"
