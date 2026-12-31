#!/usr/bin/env bash
# Aufbewahrung der Protokolle (#297): Journal und fehlgeschlagene Anmeldungen
# höchstens 8 Tage. Erfolgreiche Anmeldungen und sudo-Aufrufe höchstens 31 Tage,
# nur für root lesbar, in /var/log/goldstein sowie in wtmp und wtmp.db. Nichts
# verlässt den Server.
#
#   protokolle.sh           als root: einrichten (ruft grundeinrichtung.sh auf)
#   protokolle.sh auszug    stündlicher Lauf: auslesen, löschen (macht der Timer)
#   protokolle.sh auslesen  nur auslesen, ohne das Journal zu kürzen
#
# Woher die Einträge kommen: Jeder Benutzer kann ins Journal schreiben, mit
# beliebigem Namen und Text. Verlässlich ist nur die Absenderkennung, die der
# Kernel setzt (_UID). Anmeldungen (sshd, login) zählen deshalb nur von root.
# sudo meldet sich unter der Kennung des Aufrufers und ist im Journal nicht
# sicher von einer Fälschung zu unterscheiden (_COMM und _EXE liest journald erst
# beim Empfang aus /proc). sudo schreibt darum selbst in eine eigene Datei.
#
# Kein eigener Journal-Namespace (er ändert an der Herkunft nichts) und kein
# rsyslog (weiterer Dienst, dessen übrige Textprotokolle abzustellen wären).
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

ablage=/var/log/goldstein
ziel=$ablage/anmeldungen
sudo_log=$ablage/sudo/sudo.log
programm=/usr/local/sbin/goldstein-protokolle
# Zeit des letzten Laufs, für sicherung/waechter.sh (läuft ohne root).
stand=/var/lib/goldstein-protokolle.stand

# Schreibt je Anmeldung genau eine Zeile in die Datei ihres Tages. Der Tag kommt
# aus dem Zeitstempel von journald, nie aus dem Text.
filter='
import datetime, json, sys, time
ziel, grenze = sys.argv[1:]
spaetestens = time.time() + 300
for zeile in sys.stdin.buffer:
    e = json.loads(zeile)
    name, text = e.get("SYSLOG_IDENTIFIER"), e.get("MESSAGE")
    if isinstance(text, list):  # journalctl gibt Nicht-Text als Byte-Liste aus
        text = bytes(text).decode("utf-8", "replace")
    if e.get("_UID") != "0" or not isinstance(text, str):
        continue
    if not (name in ("sshd", "sshd-session") and text.startswith("Accepted ")
            or name == "login" and text.startswith(("ROOT LOGIN", "LOGIN ON"))):
        continue
    zeit = int(e["__REALTIME_TIMESTAMP"]) / 1000000
    if zeit > spaetestens:
        continue
    zeit = datetime.datetime.fromtimestamp(zeit).astimezone()
    tag = zeit.date().isoformat()
    if tag <= grenze:
        continue
    text = "".join(c if c.isprintable() else repr(c)[1:-1] for c in text)
    with open(f"{ziel}/{tag}.log", "a", encoding="utf-8") as datei:
        datei.write("{} {} {}[{}]: {}\n".format(
            zeit.isoformat(timespec="seconds"), e.get("_HOSTNAME", "-"),
            name, e.get("_PID", "-"), text))
'

# Ein Lauf zur Zeit: Zwei gleichzeitige schrieben dieselben Einträge doppelt.
sperren() {
  exec 9>/run/goldstein-protokolle.lock
  flock 9
}

# Dreht sudo.log selbst, falls logrotate ausfällt: Sonst wüchse die Datei ohne
# Grenze. Läuft logrotate, ist der erste Eintrag nie 36 Stunden alt. Umbenennen
# stört sudo nicht, der nächste Aufruf legt die Datei neu an. Eine Datei umfasst
# so höchstens 37 Stunden und bleibt unter der Frist von 31 Tagen.
sudo_log_drehen() {
  local kopf zeit=0 jetzt
  [[ -s "$sudo_log" ]] || return 0
  IFS= read -r kopf <"$sudo_log" || true
  # Ohne lesbares Datum gilt die Datei als alt.
  if [[ "$kopf" =~ ^([A-Z][a-z]{2}\ [\ 0-9][0-9]\ [0-9:]{8}\ [0-9]{4})\ : ]]; then
    zeit="$(date -d "${BASH_REMATCH[1]}" +%s)" || zeit=0
  fi
  jetzt="$(date +%s)"
  ((jetzt - zeit >= 36 * 3600)) || return 0
  echo 'sudo.log nicht von logrotate gedreht, selbst gedreht.'
  mv "$sudo_log" "$sudo_log.selbst-$jetzt"
}

# Löscht abgelaufene Tagesdateien und alles, was nicht in die Ablage gehört.
# Maßgeblich ist der Tag im Dateinamen, nicht das Änderungsdatum.
aufraeumen() {
  local grenze spaetestens gedreht pfad name fehler=0
  install -d -m 0700 -o root -g root "$ablage" "$ziel" "${sudo_log%/*}" || return 1
  grenze="$(date -d '30 days ago' +%F)"
  spaetestens="$(date -d '5 minutes' +%F)"
  sudo_log_drehen || fehler=1
  # Gedrehte sudo-Dateien auch nach Alter, falls logrotate ausfällt: 29 Tage nach
  # dem letzten Eintrag, damit keiner länger als 31 Tage bleibt.
  gedreht="$(date -d '29 days ago' +%s)"
  while IFS= read -r -d '' pfad; do
    name="${pfad#"$ablage"/}"
    case "$name" in
      anmeldungen | sudo | anmeldungen/.cursor | anmeldungen/.rotiert) continue ;;
      sudo/sudo.log) continue ;;
      sudo/sudo.log.[1-9] | sudo/sudo.log.[1-9][0-9] | sudo/sudo.log.selbst-[0-9]*)
        (($(stat -c %Y "$pfad") > gedreht)) && continue
        ;;
      anmeldungen/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].log)
        name="${name#anmeldungen/}"
        name="${name%.log}"
        if [[ "$name" > "$grenze" && ! "$name" > "$spaetestens" ]]; then
          continue
        fi
        ;;
    esac
    rm -rf -- "${pfad:?}" || fehler=1
  done < <(find "$ablage" -mindepth 1 -maxdepth 2 -print0)
  return "$fehler"
}

# Die Lesemarke rückt erst vor, wenn alles geschrieben ist. Bricht der Lauf ab,
# liest der nächste dieselben Einträge noch einmal, statt sie zu verlieren.
# Fehlversuche fremder Rechner samt IP-Adressen bleiben im Journal.
auslesen() {
  local stand="$ziel/.cursor" neu="$ziel/.cursor.neu"
  rm -f "$neu"
  [[ ! -s "$stand" ]] || cp "$stand" "$neu"
  journalctl --quiet --no-pager --all --output=json --cursor-file="$neu" \
    --identifier=sshd --identifier=sshd-session --identifier=login _UID=0 |
    python3 -I -c "$filter" "$ziel" "$(date -d '30 days ago' +%F)"
  [[ ! -s "$neu" ]] || mv "$neu" "$stand"
}

# Die Obergrenze fürs Journal nicht allein journald überlassen: Es räumt nur,
# wenn geschrieben wird. Die Datei einmal am Tag abschließen (öfter füllte den
# Platz mit halbleeren Dateien), stündlich Altes löschen. Dann ist kein Eintrag
# älter als 8 Tage.
journal_kuerzen() {
  local heute marke="$ziel/.rotiert"
  heute="$(date +%F)"
  if [[ ! -f "$marke" || "$(<"$marke")" != "$heute" ]]; then
    journalctl --quiet --rotate || return 1
    printf '%s\n' "$heute" >"$marke" || return 1
  fi
  journalctl --quiet --vacuum-time=7d
}

# Jeder Teil läuft, auch wenn ein anderer scheitert: Die Fristen hängen nicht am
# Auslesen. Am Ende meldet der Dienst den Fehler.
auszug() {
  local fehler=0 status
  umask 077
  sperren
  aufraeumen || fehler=1
  # Eigene Unter-Shell: Hinter "||" wäre "set -e" darin abgeschaltet.
  set +e
  (
    set -e
    auslesen
  )
  status=$?
  set -e
  ((status == 0)) || fehler=1
  journal_kuerzen || fehler=1
  letzte_anmeldungen || fehler=1
  # Auch nach einem Fehler: Den meldet der Dienst selbst.
  install -m 0644 /dev/null "$stand" || fehler=1
  return "$fehler"
}

# lastlog2 hält je Konto die letzte Anmeldung mit IP-Adresse, ohne Ablauf.
letzte_anmeldungen() {
  local db=/var/lib/lastlog/lastlog2.db konten konto
  [[ -e "$db" ]] || return 0
  chmod 0600 "$db" || return 1
  # Ohne eine erste Anmeldung ist die Datenbank leer, lastlog2 scheiterte daran.
  [[ -s "$db" ]] || return 0
  konten="$(lastlog2 --before 29 | awk 'NR > 1 { print $1 }')" || return 1
  for konto in $konten; do
    lastlog2 --clear --user "$konto" >/dev/null || return 1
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
    nodateext
    create $4
}
EOF
}

# btmp: fehlgeschlagene Anmeldungen, wie das Journal. wtmp, wtmp.db und das Log
# von sudo: erfolgreiche, wie der Auszug, deshalb auch nur für root lesbar.
anmeldedateien() {
  local datei
  drehen btmp /var/log/btmp 7 '0660 root utmp'
  drehen wtmp /var/log/wtmp 30 '0600 root utmp'
  drehen wtmpdb /var/log/wtmp.db 30 '0600 root root'
  drehen goldstein-sudo "$sudo_log" 30 '0600 root root'
  for datei in /var/log/wtmp /var/log/wtmp.db; do
    [[ ! -e "$datei" ]] || chmod 0600 "$datei"
  done
  # Vorab anlegen: pam_lastlog2 legte sie sonst für alle lesbar an.
  if command -v lastlog2 >/dev/null && [[ ! -e /var/lib/lastlog/lastlog2.db ]]; then
    install -D -m 0600 /dev/null /var/lib/lastlog/lastlog2.db
  fi
  systemctl enable --quiet --now logrotate.timer
}

# sudo schreibt zusätzlich selbst mit, als root in eine Datei, an die kein
# Benutzer etwas anhängen kann. Eine Zeile je Aufruf, Umbrüche als "#012".
sudo_protokoll() {
  local datei=/etc/sudoers.d/91-goldstein-protokoll
  cat >"$datei.neu" <<EOF
Defaults logfile=$sudo_log
Defaults log_year, loglinelen=0
# Vorgabe, hier festgeschrieben: Lässt sich die Datei nicht schreiben, läuft
# sudo trotzdem. Sonst sperrte eine volle Platte die Verwaltung aus.
Defaults ignore_logfile_errors
EOF
  visudo -cqf "$datei.neu"
  chmod 0440 "$datei.neu"
  mv "$datei.neu" "$datei"
}

einrichten() {
  if ! command -v logrotate >/dev/null; then
    echo 'logrotate fehlt: apt-get install logrotate' >&2
    exit 1
  fi
  aufraeumen
  anmeldedateien
  sudo_protokoll
  install -m 0755 "${BASH_SOURCE[0]}" "$programm"
  cat >/etc/systemd/system/goldstein-protokolle.service <<EOF
[Unit]
Description=Goldstein: Anmeldungen 30 Tage aufheben, Fristen durchsetzen
# Die Meldung per Mail gibt es, sobald die Sicherung eingerichtet ist.
OnFailure=goldstein-meldung@%n.service

[Service]
Type=oneshot
ExecStart=$programm auszug
EOF
  cat >/etc/systemd/system/goldstein-protokolle.timer <<'EOF'
[Unit]
Description=Goldstein: Anmeldungen stündlich auslesen

# Stündlich: Eine Flut fremder Anmeldeversuche kann alte Einträge aus dem
# Journal drängen.
[Timer]
OnCalendar=hourly
RandomizedDelaySec=5m
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  # Erst auslesen, dann das Journal kürzen: Was es jetzt noch an Anmeldungen der
  # letzten 30 Tage hält, bleibt so erhalten. Scheitert das, bleibt es liegen.
  "$programm" auslesen
  systemctl enable --quiet --now goldstein-protokolle.timer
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
  # Schließt Dateien je Benutzer von früher ab, sonst blieben sie liegen.
  journalctl --quiet --rotate
}

case "${1:-}" in
  '') einrichten ;;
  auszug) auszug ;;
  auslesen)
    umask 077
    sperren
    aufraeumen
    auslesen
    ;;
  *)
    echo 'Aufruf: protokolle.sh [auszug|auslesen]' >&2
    exit 1
    ;;
esac
