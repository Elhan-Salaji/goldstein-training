#!/usr/bin/env bash
# Aufbewahrung der Protokolle (#297): Das Journal hält rund 7 Tage, erfolgreiche
# SSH-Anmeldungen und sudo-Aufrufe stehen zusätzlich 30 Tage in
# /var/log/goldstein/anmeldungen, nur für root lesbar. Nichts verlässt den Server.
#
#   protokolle.sh          als root: einrichten (ruft grundeinrichtung.sh auf)
#   protokolle.sh auszug   ein Lauf des täglichen Auszugs (macht der Timer)
#
# Kein eigener Journal-Namespace: sudo läuft in der Sitzung des Benutzers, nicht
# in einem Dienst, und lässt sich so nicht umleiten. rsyslog wäre ein weiterer
# Dienst, der erst alle übrigen Textprotokolle abgestellt bekommen müsste.
#
# Auf einem schon eingerichteten Server löscht das Einrichten Journal-Einträge,
# die älter als 7 Tage sind (docs/runbooks/server.md, „Protokolle“).
set -euo pipefail
export LC_ALL=C

if [[ "$(id -u)" != 0 ]]; then
  echo 'Bitte als root ausführen.' >&2
  exit 1
fi

ziel=/var/log/goldstein/anmeldungen
programm=/usr/local/sbin/goldstein-protokolle

auszug() {
  local stand="$ziel/.cursor" grenze datei tag neu
  umask 077
  install -d -m 0700 /var/log/goldstein "$ziel"

  # Zuerst löschen: Ein Fehler beim Lesen darf die Frist nicht aufhalten. Maßgeblich
  # ist der Tag der Einträge im Dateinamen, nicht das Änderungsdatum der Datei.
  grenze="$(date -d '30 days ago' +%F)"
  for datei in "$ziel"/????-??-??.log; do
    [[ -e "$datei" ]] || continue
    tag="${datei##*/}"
    if [[ ! "${tag%.log}" > "$grenze" ]]; then
      rm -- "$datei"
    fi
  done

  # Die Lesemarke rückt erst vor, wenn alles geschrieben ist. Bricht der Lauf ab,
  # liest der nächste dieselben Einträge noch einmal, statt sie zu verlieren.
  neu="$ziel/.cursor.neu"
  rm -f "$neu"
  [[ ! -s "$stand" ]] || cp "$stand" "$neu"
  # Von sshd nur die erfolgreichen Anmeldungen: Fehlversuche fremder Rechner samt
  # IP-Adressen bleiben bei den 7 Tagen des Journals.
  journalctl --quiet --no-pager --output=short-iso --cursor-file="$neu" \
    --identifier=sshd --identifier=sshd-session --identifier=sudo |
    awk -v ziel="$ziel" -v grenze="$grenze" '
      substr($1, 1, 10) > grenze && ($3 ~ /^sudo(\[[0-9]+\])?:$/ || $4 == "Accepted") {
        datei = ziel "/" substr($1, 1, 10) ".log"
        print >> datei
        close(datei)
      }'
  [[ ! -s "$neu" ]] || mv "$neu" "$stand"
}

einrichten() {
  install -m 0755 "${BASH_SOURCE[0]}" "$programm"
  cat >/etc/systemd/system/goldstein-protokolle.service <<EOF
[Unit]
Description=Goldstein: Anmeldungen und sudo 30 Tage aufheben
# Die Meldung per Mail gibt es, sobald die Sicherung eingerichtet ist.
OnFailure=goldstein-meldung@%n.service

[Service]
Type=oneshot
ExecStart=$programm auszug
EOF
  cat >/etc/systemd/system/goldstein-protokolle.timer <<'EOF'
[Unit]
Description=Goldstein: Anmeldungen und sudo täglich auszählen

[Timer]
OnCalendar=daily
RandomizedDelaySec=15m
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --quiet --now goldstein-protokolle.timer
  # Erst auszählen, dann das Journal begrenzen: Was es jetzt noch an Anmeldungen
  # der letzten 30 Tage hält, bleibt so erhalten.
  systemctl start goldstein-protokolle.service

  # Es enthält IP-Adressen (SSH-Anmeldungen, Meldungen der Firewall). Gelöscht
  # wird dateiweise, ohne tägliche Rotation bliebe eine Datei bis zu einen Monat
  # liegen.
  install -d -m 0755 /etc/systemd/journald.conf.d
  cat >/etc/systemd/journald.conf.d/50-goldstein.conf <<'EOF'
[Journal]
MaxRetentionSec=7day
MaxFileSec=1day
EOF
  systemctl restart systemd-journald
}

case "${1:-}" in
  '') einrichten ;;
  auszug) auszug ;;
  *)
    echo 'Aufruf: protokolle.sh [auszug]' >&2
    exit 1
    ;;
esac
