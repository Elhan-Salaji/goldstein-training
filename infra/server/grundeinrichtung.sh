#!/usr/bin/env bash
# Grundeinrichtung des API-Servers (#174, ADR 0016). Läuft einmal als root auf
# einem frischen Debian 13, bei netcup wie bei Hetzner, und lässt sich
# gefahrlos wiederholen. Vom Mac aus im Repo:
#
#   scp infra/server/grundeinrichtung.sh ~/.ssh/goldstein_server.pub \
#     ~/.ssh/goldstein_server_deploy.pub root@<IP>:
#   ssh root@<IP> bash grundeinrichtung.sh goldstein_server.pub goldstein_server_deploy.pub
#
# Mit zwei weiteren öffentlichen Schlüsseln (live, staging) richtet es auch den
# Upload der Website ein (ADR 0017). Dafür upload-benutzer.sh mitkopieren:
#
#   ssh root@<IP> bash grundeinrichtung.sh elhan.pub deploy.pub web-live.pub web-staging.pub
#
# Das Journal hält rund 7 Tage. Auf einem schon eingerichteten Server löscht ein
# erneuter Lauf deshalb ältere Einträge (docs/runbooks/server.md, „Journal“).
#
# Ergebnis: Updates laufen automatisch (mit Neustart um 04:30), SSH nur mit
# Schlüssel und nur für elhan (sudo) und deploy (Docker), root kommt per SSH
# nicht mehr herein. Die Firewall lässt 22, 80 und 443 durch, Docker kommt aus
# dem offiziellen Repository, /srv/goldstein gehört deploy.
# Danach weiter mit docs/runbooks/server.md.
set -euo pipefail
shopt -s inherit_errexit

if [[ "$(id -u)" != 0 ]]; then
  echo 'Bitte als root ausführen.' >&2
  exit 1
fi
# shellcheck source=/dev/null
. /etc/os-release
if [[ "$ID" != debian || "$VERSION_ID" != 13 ]]; then
  echo "Erwartet wird Debian 13, gefunden: $PRETTY_NAME" >&2
  exit 1
fi

# Inhalt einer .pub-Datei mit genau einem ed25519-Schlüssel
schluessel() {
  local inhalt
  inhalt="$(<"$1")"
  if [[ "$inhalt" == *$'\n'* || ! "$inhalt" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*(\ .*)?$ ]]; then
    echo "$1 enthält nicht genau einen öffentlichen ed25519-Schlüssel." >&2
    return 1
  fi
  printf '%s' "$inhalt"
}
schluessel_elhan="$(schluessel "${1:?Datei mit dem Schlüssel für elhan fehlt}")"
schluessel_deploy="$(schluessel "${2:?Datei mit dem Schlüssel für deploy fehlt}")"
if [[ "$schluessel_elhan" == "$schluessel_deploy" ]]; then
  echo 'elhan und deploy brauchen verschiedene Schlüssel.' >&2
  exit 1
fi

upload_skript="$(dirname "$0")/upload-benutzer.sh"
if (($# != 2 && $# != 4)); then
  echo 'Aufruf: grundeinrichtung.sh <elhan.pub> <deploy.pub> [<web-live.pub> <web-staging.pub>]' >&2
  exit 1
fi
if (($# == 4)) && [[ ! -f "$upload_skript" ]]; then
  echo "$upload_skript fehlt." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt_get() {
  apt-get -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$@"
}

echo '== Pakete'
apt_get update
apt_get full-upgrade
apt_get install ca-certificates curl gnupg openssl python3 rsync sudo ufw unattended-upgrades
# Genaue Uhrzeit für TLS und die Codes der Zwei-Faktor-Anmeldung
if ! systemctl is-active --quiet systemd-timesyncd chrony ntpsec; then
  apt_get install systemd-timesyncd
fi
timedatectl set-timezone Europe/Berlin

echo '== Benutzer elhan und deploy'
# Ohne Passwort ('*'), Anmeldung nur mit Schlüssel
benutzer() {
  local name="$1" schluessel="$2" heim gruppe
  if ! id "$name" &>/dev/null; then
    useradd --create-home --user-group --shell /bin/bash "$name"
  fi
  usermod --password '*' "$name"
  heim="$(getent passwd "$name" | cut -d: -f6)"
  gruppe="$(id -gn "$name")"
  install -d -m 0700 -o "$name" -g "$gruppe" "$heim/.ssh"
  printf '%s\n' "$schluessel" |
    install -m 0600 -o "$name" -g "$gruppe" /dev/stdin "$heim/.ssh/authorized_keys"
}
benutzer elhan "$schluessel_elhan"
benutzer deploy "$schluessel_deploy"
# sudo ohne Passwort, es gibt keins. Dateien mit Punkt im Namen liest sudo nicht.
printf 'elhan ALL=(ALL) NOPASSWD:ALL\n' > /etc/sudoers.d/90-goldstein.neu
visudo -cqf /etc/sudoers.d/90-goldstein.neu
chmod 0440 /etc/sudoers.d/90-goldstein.neu
mv /etc/sudoers.d/90-goldstein.neu /etc/sudoers.d/90-goldstein

echo '== SSH nur mit Schlüssel, ohne root'
cat > /etc/ssh/sshd_config.d/10-goldstein.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
AllowUsers elhan deploy
MaxAuthTries 3
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
EOF
# upload-benutzer.sh hat "web" ergänzt. Ein erneuter Lauf darf es nicht streichen.
if id web &>/dev/null; then
  sed -i '/^AllowUsers /s/$/ web/' /etc/ssh/sshd_config.d/10-goldstein.conf
fi
sshd -t
# Bei sshd gewinnt die erste Angabe. Steht etwas vom Anbieter weiter vorn,
# greift die Datei oben nicht.
wirksam="$(sshd -T)"
for erwartet in 'permitrootlogin no' 'passwordauthentication no' \
  'kbdinteractiveauthentication no' 'authenticationmethods publickey'; do
  if ! grep -qxF "$erwartet" <<<"$wirksam"; then
    echo "SSH: \"$erwartet\" greift nicht. Hat eine Angabe in /etc/ssh/sshd_config oder sshd_config.d Vorrang?" >&2
    exit 1
  fi
done

echo '== Automatische Updates'
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
cat > /etc/apt/apt.conf.d/52goldstein-unattended-upgrades <<'EOF'
// Debian-Sicherheitsupdates, Punkt-Releases und Docker automatisch
Unattended-Upgrade::Origins-Pattern {
  "origin=Debian,codename=${distro_codename},label=Debian";
  "origin=Debian,codename=${distro_codename}-security,label=Debian-Security";
  "origin=Docker,label=Docker CE";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF

echo '== Journal höchstens rund 7 Tage'
# Es enthält IP-Adressen (SSH-Anmeldungen, Meldungen der Firewall). Gelöscht wird
# dateiweise, ohne tägliche Rotation bliebe eine Datei bis zu einen Monat liegen.
install -d -m 0755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/50-goldstein.conf <<'EOF'
[Journal]
MaxRetentionSec=7day
MaxFileSec=1day
EOF
systemctl restart systemd-journald

echo '== Docker'
install -d -m 0755 /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "live-restore": true,
  "log-driver": "local",
  "no-new-privileges": true,
  "userland-proxy": false
}
EOF
install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
# Fingerabdruck laut docs.docker.com, sonst Abbruch
fpr="$(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | awk -F: '/^fpr/ {print $10; exit}')"
if [[ "$fpr" != 9DC858229FC7DD38854AE2D88D81803C0EBFCD88 ]]; then
  echo "Unerwarteter Schlüssel für das Docker-Repository: $fpr" >&2
  exit 1
fi
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $VERSION_CODENAME stable" \
  > /etc/apt/sources.list.d/docker.list
apt_get update
apt_get install docker-ce docker-ce-cli containerd.io docker-compose-plugin
usermod -aG docker deploy
# Für journalctl in sicherung/melden.sh
usermod -aG systemd-journal deploy
install -d -o deploy -g deploy -m 0750 /srv/goldstein /srv/goldstein/ssh

echo '== Firewall'
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
# Stufe fest: Höhere Stufen protokollierten auch erlaubte Verbindungen mit IP.
ufw logging low
ufw --force enable

systemctl reload ssh

if (($# == 4)); then
  echo '== Upload der Website'
  bash "$upload_skript" --ausfuehren "$3" "$4"
fi

echo
echo 'Grundeinrichtung fertig. root kommt per SSH nicht mehr herein.'
echo "Fingerabdruck des Servers: $(ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub)"
echo "Architektur: $(dpkg --print-architecture)"
# netcup sperrt bei neuen Servern den Mailversand (Firewall-Regel "netcup Mail block")
if timeout 5 bash -c 'exec 3<>/dev/tcp/smtp.hostinger.com/465' 2>/dev/null; then
  echo 'Mailversand: smtp.hostinger.com:465 erreichbar.'
else
  echo 'Mailversand: smtp.hostinger.com:465 nicht erreichbar. Bei netcup im SCP unter Firewall die Regel "netcup Mail block" entfernen.' >&2
fi
if [[ -e /run/reboot-required ]]; then
  echo 'Ein Neustart steht an: sudo reboot'
fi
echo 'Jetzt in einem neuen Fenster prüfen: ssh elhan@<IP> sudo true'
