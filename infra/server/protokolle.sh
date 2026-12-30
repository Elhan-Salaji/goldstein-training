#!/usr/bin/env bash
# Aufbewahrung der Protokolle (#297): Journal und fehlgeschlagene Anmeldungen
# höchstens 8 Tage. Erfolgreiche Anmeldungen und sudo-Aufrufe höchstens 31 Tage,
# als Auszug in /var/log/goldstein/anmeldungen sowie in wtmp und wtmp.db, nur für
# root lesbar. Nichts verlässt den Server.
#
#   protokolle.sh          als root: einrichten (ruft grundeinrichtung.sh auf)
#   protokolle.sh auszug   ein Lauf des täglichen Auszugs (macht der Timer)
#
# Kein eigener Journal-Namespace: sudo läuft in der Sitzung des Benutzers, nicht
# in einem Dienst, und lässt sich so nicht umleiten. rsyslog wäre ein weiterer
# Dienst, der erst alle übrigen Textprotokolle abgestellt bekommen müsste.
#
# Auf einem schon eingerichteten Server löscht das Einrichten Journal-Einträge,
# die älter als 7 Tage sind, und letzte Anmeldungen (lastlog2), die älter als
# 30 Tage sind (docs/runbooks/server.md, „Protokolle“).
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
    --identifier=sshd --identifier=sshd-session --identifier=sudo --identifier=login |
    awk -v ziel="$ziel" -v grenze="$grenze" '
      substr($1, 1, 10) > grenze && ($3 ~ /^sudo(\[[0-9]+\])?:$/ || $4 == "Accepted" ||
        ($3 ~ /^login(\[[0-9]+\])?:$/ && ($4 == "ROOT" || $4 == "LOGIN"))) {
        datei = ziel "/" substr($1, 1, 10) ".log"
        print >> datei
        close(datei)
      }'
  [[ ! -s "$neu" ]] || mv "$neu" "$stand"

  # Die Obergrenze fürs Journal nicht allein journald überlassen: Es räumt nur,
  # wenn geschrieben wird. Täglich abschließen, dann ist kein Eintrag älter als
  # 8 Tage.
  journalctl --quiet --rotate
  journalctl --quiet --vacuum-time=7d

  letzte_anmeldungen
}

# lastlog2 hält je Konto die letzte Anmeldung mit IP-Adresse, ohne Ablauf.
letzte_anmeldungen() {
  local db=/var/lib/lastlog/lastlog2.db konto
  [[ -e "$db" ]] || return 0
  chmod 0600 "$db"
  lastlog2 --before 29 | awk 'NR > 1 { print $1 }' |
    while read -r konto; do
      lastlog2 --clear --user "$konto" >/dev/null
    done
}

# drehen <Datei in logrotate.d> <Protokoll> <Tage> <Modus Besitzer Gruppe>
# Ohne "notifempty": Sonst bliebe Altes liegen, solange nichts Neues kommt.
drehen() {
  cat >"/etc/logrotate.d/$1" <<EOF
# Von protokolle.sh (#297)
$2 {
    missingok
    daily
    rotate $(($3 - 1))
    maxage $3
    nocompress
    create $4
}
EOF
}

# btmp: fehlgeschlagene Anmeldungen, wie das Journal. wtmp und wtmp.db:
# erfolgreiche, wie der Auszug, deshalb auch nur für root lesbar.
anmeldedateien() {
  local datei
  drehen btmp /var/log/btmp 7 '0660 root utmp'
  drehen wtmp /var/log/wtmp 30 '0600 root utmp'
  drehen wtmpdb /var/log/wtmp.db 30 '0600 root root'
  for datei in /var/log/wtmp /var/log/wtmp.db; do
    [[ ! -e "$datei" ]] || chmod 0600 "$datei"
  done
  # Vorab anlegen: pam_lastlog2 legte sie sonst für alle lesbar an.
  if command -v lastlog2 >/dev/null && [[ ! -e /var/lib/lastlog/lastlog2.db ]]; then
    install -D -m 0600 /dev/null /var/lib/lastlog/lastlog2.db
  fi
  systemctl enable --quiet --now logrotate.timer
}

einrichten() {
  if ! command -v logrotate >/dev/null; then
    echo 'logrotate fehlt: apt-get install logrotate' >&2
    exit 1
  fi
  anmeldedateien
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
# Eine Datei für alles: Die Dateien je Benutzer werden nur abgeschlossen, wenn
# dort etwas Neues ankommt.
SplitMode=none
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
