#!/usr/bin/env bash
# Legt auf dem Server den Benutzer "web" für den Upload von Website und Staging
# an (ADR 0017). Jeder der zwei Schlüssel darf nur in seinen Ordner schreiben:
# keine Shell, kein Lesen, keine Weiterleitungen. Ein zweiter Lauf schadet nicht.
#
#   sudo bash upload-benutzer.sh <live.pub> <staging.pub>                zeigt, was sich ändert
#   sudo bash upload-benutzer.sh --ausfuehren <live.pub> <staging.pub>   ändert und prüft
#
# Statt einer Datei geht auch der öffentliche Schlüssel selbst. Private Schlüssel
# gehören nie auf den Server.
set -euo pipefail
shopt -s inherit_errexit

wurzel=/srv/goldstein-web
heim=/home/web
sshd_datei=/etc/ssh/sshd_config.d/10-goldstein.conf
# Ältere rrsync-Versionen lassen sich aus dem Ordner hinaus benutzen
# (CVE-2026-53783, Debian: DSA-6527-1).
rsync_mindestens=3.5.0+ds1-0+deb13u1

ausfuehren=''
if [[ "${1:-}" == --ausfuehren ]]; then
  ausfuehren=1
  shift
fi
if [[ "$(id -u)" != 0 ]]; then
  echo 'Bitte mit sudo ausführen.' >&2
  exit 1
fi
if (($# != 2)); then
  echo 'Aufruf: upload-benutzer.sh [--ausfuehren] <live.pub> <staging.pub>' >&2
  exit 1
fi

# Genau ein öffentlicher ed25519-Schlüssel, aus einer Datei oder direkt.
schluessel() {
  local inhalt="$1"
  if [[ -f "$1" ]]; then
    inhalt="$(<"$1")"
  fi
  # ssh-keygen erkennt auch abgeschnittene Schlüssel.
  if [[ "$inhalt" == *$'\n'* || ! "$inhalt" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*(\ [A-Za-z0-9@._\ -]*)?$ ]] ||
    ! ssh-keygen -lf - <<<"$inhalt" >/dev/null 2>&1; then
    echo "Der Wert für $2 ist nicht genau ein öffentlicher ed25519-Schlüssel." >&2
    return 1
  fi
  printf '%s' "$inhalt"
}
live="$(schluessel "$1" live)"
staging="$(schluessel "$2" staging)"
if [[ "$(cut -d' ' -f2 <<<"$live")" == "$(cut -d' ' -f2 <<<"$staging")" ]]; then
  echo 'Live und Staging brauchen verschiedene Schlüssel.' >&2
  exit 1
fi

if ! grep -q '^AllowUsers ' "$sshd_datei" 2>/dev/null; then
  echo "In $sshd_datei fehlt AllowUsers. Erst grundeinrichtung.sh ausführen." >&2
  exit 1
fi
sshd -t

# Gibt die Version aus und bricht bei einer zu alten ab. Fehlt rsync, prüft der
# zweite Aufruf nach der Installation.
pruefe_rsync() {
  local version
  version="$(dpkg-query -W -f='${Version}' rsync 2>/dev/null || true)"
  echo "rsync: ${version:-nicht installiert} (mindestens $rsync_mindestens)"
  if [[ -z "$version" && -e /usr/bin/rrsync ]]; then
    echo "/usr/bin/rrsync liegt ohne Debian-Paket vor, die Version ist unbekannt. Nichts geändert." >&2
    exit 1
  fi
  if [[ -n "$version" ]] && dpkg --compare-versions "$version" lt "$rsync_mindestens"; then
    echo "rsync ist zu alt, nichts geändert. Erst: apt-get update && apt-get install --only-upgrade rsync" >&2
    exit 1
  fi
}
pruefe_rsync

authorized_keys="$(
  printf 'restrict,command="/usr/bin/rrsync -wo -munge %s/live" %s\n' "$wurzel" "$live"
  printf 'restrict,command="/usr/bin/rrsync -wo -munge %s/staging" %s\n' "$wurzel" "$staging"
)"

aenderungen=0
plan() {
  echo "  - $1"
  aenderungen=$((aenderungen + 1))
}
# "Besitzer:Gruppe Modus" eines Pfads, leer wenn er fehlt
stand() { stat -c '%U:%G %a' "$1" 2>/dev/null || true; }

echo 'Geplante Änderungen:'
pakete=()
[[ -x /usr/bin/rrsync ]] || pakete+=(rsync)
command -v python3 >/dev/null || pakete+=(python3)
((${#pakete[@]} == 0)) || plan "Pakete installieren: ${pakete[*]} (rrsync ist ein Python-Skript)"
id web &>/dev/null || plan 'Benutzer web anlegen: ohne Passwort, ohne Gruppen, Shell /bin/sh für den festen Befehl'
for eintrag in "$wurzel|root:root 755" "$wurzel/live|web:web 755" "$wurzel/staging|web:web 755" \
  "$heim|root:root 755" "$heim/.ssh|root:root 755"; do
  [[ "$(stand "${eintrag%|*}")" == "${eintrag#*|}" ]] || plan "Ordner ${eintrag%|*}: ${eintrag#*|}"
done
if [[ "$(cat "$heim/.ssh/authorized_keys" 2>/dev/null || true)" != "$authorized_keys" ||
  "$(stand "$heim/.ssh/authorized_keys")" != 'root:root 644' ]]; then
  plan "$heim/.ssh/authorized_keys neu schreiben (root:root 644), genau zwei Einträge:"
  sed 's/ ssh-ed25519 .*/ <Schlüssel>/; s/^/      /' <<<"$authorized_keys"
  echo "      live:    $(ssh-keygen -lf - <<<"$live")"
  echo "      staging: $(ssh-keygen -lf - <<<"$staging")"
fi
zeile="$(grep '^AllowUsers ' "$sshd_datei")"
if ! grep -qw web <<<"$zeile"; then
  plan "$sshd_datei: \"$zeile\" wird \"$zeile web\", dann sshd -t und neu laden"
fi

if ((aenderungen == 0)); then
  echo '  Nichts zu ändern.'
fi
if [[ -z "$ausfuehren" ]]; then
  echo 'Trockenlauf, nichts geändert. Anwenden mit --ausfuehren.'
  exit 0
fi

if ((${#pakete[@]} > 0)); then
  apt-get update -q
  apt-get install -y -q --no-install-recommends "${pakete[@]}"
  pruefe_rsync
fi
if ! id web &>/dev/null; then
  useradd --no-create-home --home-dir "$heim" --user-group --shell /bin/sh web
fi
usermod --password '*' web
# Eltern gehören root: "web" kann weder die Ordner austauschen noch seine
# eigenen Schlüssel ändern.
install -d -m 0755 -o root -g root "$wurzel" "$heim" "$heim/.ssh"
install -d -m 0755 -o web -g web "$wurzel/live" "$wurzel/staging"
printf '%s\n' "$authorized_keys" |
  install -m 0644 -o root -g root /dev/stdin "$heim/.ssh/authorized_keys"

if ! grep -qw web <<<"$zeile"; then
  sicherung="$(mktemp)"
  cp -p "$sshd_datei" "$sicherung"
  sed -i '/^AllowUsers /s/$/ web/' "$sshd_datei"
  # Ein Fehler in der Konfiguration sperrte beim Neuladen alle aus.
  if ! sshd -t; then
    cp -p "$sicherung" "$sshd_datei"
    rm -f "$sicherung"
    echo 'sshd -t scheitert, die alte Konfiguration steht wieder. SSH wurde nicht neu geladen.' >&2
    exit 1
  fi
  rm -f "$sicherung"
  if [[ -d /run/systemd/system ]]; then
    systemctl reload ssh
  else
    echo 'Ohne systemd: sshd selbst neu laden.'
  fi
fi

echo
echo 'Was jetzt gilt:'
fehler=0
wirksam="$(sshd -T)"
if grep -qx 'allowusers web' <<<"$wirksam"; then
  echo "  ok      SSH erlaubt: $(sed -n 's/^allowusers //p' <<<"$wirksam" | tr '\n' ' ')"
else
  echo '  FEHLER  sshd lässt "web" nicht zu'
  fehler=1
fi
if [[ "$(id -Gn web)" == web ]]; then
  echo '  ok      web ist in keiner weiteren Gruppe (kein sudo, kein Docker)'
else
  echo "  FEHLER  Gruppen von web: $(id -Gn web)"
  fehler=1
fi
for pfad in "$wurzel" "$wurzel/live" "$wurzel/staging" "$heim/.ssh/authorized_keys"; do
  echo "          $(stand "$pfad")  $pfad"
done
ssh-keygen -lf "$heim/.ssh/authorized_keys" | sed 's/^/          /'
if /usr/bin/rrsync -h >/dev/null 2>&1; then
  echo '  ok      /usr/bin/rrsync läuft'
else
  echo '  FEHLER  /usr/bin/rrsync läuft nicht'
  fehler=1
fi
exit "$fehler"
