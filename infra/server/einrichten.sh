#!/usr/bin/env bash
# Legt auf dem Server die Dateien mit den Geheimnissen an (#109):
#   .env           API_IMAGE, POSTGRES_PASSWORD (für Compose)
#   api.env        Laufzeit der API
#   werkzeug.env   Rollen, Migrationen und wger-Import
#   sicherung.env  Passwort des restic-Repos, Storage Box, Empfänger für Alarme
# Alle Passwörter entstehen hier zufällig und verlassen den Server nicht.
# Nur das SMTP-Passwort trägt Elhan danach von Hand in api.env ein.
#
# Aufruf in /srv/goldstein: ./einrichten.sh
# Bricht ab, wenn eine der Dateien schon existiert.
set -euo pipefail
umask 077

ordner="${1:-.}"
cd "$ordner"
for datei in .env api.env werkzeug.env sicherung.env; do
  if [[ -e "$datei" ]]; then
    echo "$datei gibt es schon, nichts geändert." >&2
    exit 1
  fi
done

zufall() { openssl rand -hex "${1:-32}"; }
postgres_pw="$(zufall 24)"
migrator_pw="$(zufall 24)"
api_pw="$(zufall 24)"
auth_pw="$(zufall 24)"
domain="${API_DOMAIN:-api.goldsteinpt.de}"
web_origin="${WEB_ORIGIN:-https://goldsteinpt.de}"

cat > .env <<EOF
# Wird beim Deploy auf das neue Image gesetzt.
API_IMAGE=goldstein-api:noch-keins
API_DOMAIN=$domain
POSTGRES_PASSWORD=$postgres_pw
EOF

cat > api.env <<EOF
NODE_ENV=production
LOG_LEVEL=info
WEB_ORIGINS=$web_origin
PUBLIC_API_URL=https://$domain
DATABASE_URL=postgres://api:$api_pw@postgres:5432/goldstein
DATABASE_AUTH_URL=postgres://auth:$auth_pw@postgres:5432/goldstein
BETTER_AUTH_SECRET=$(zufall 32)
ALTCHA_HMAC_SECRET=$(zufall 32)
PASSWORD_BREACH_CHECK=true
# Postfach noreply@goldsteinpt.de in hPanel anlegen, Passwort hier eintragen
# (Sonderzeichen URL-kodieren, z. B. @ als %40).
SMTP_URL=smtps://noreply%40goldsteinpt.de:PASSWORT@smtp.hostinger.com:465
MAIL_FROM=Goldstein Training <noreply@goldsteinpt.de>
CONTACT_TO=info@goldsteinpt.de
EOF

cat > werkzeug.env <<EOF
DATABASE_ADMIN_URL=postgres://postgres:$postgres_pw@postgres:5432/goldstein
MIGRATOR_PASSWORD=$migrator_pw
API_DB_PASSWORD=$api_pw
AUTH_DB_PASSWORD=$auth_pw
EOF

cat > sicherung.env <<EOF
# Ohne dieses Passwort sind die Sicherungen wertlos. Kopie in den Passwort-Manager!
RESTIC_PASSWORD=$(zufall 32)
RESTIC_REPOSITORY=sftp:storagebox:goldstein
# Benutzer und Host der Storage Box aus der Hetzner-Konsole
STORAGEBOX=u000000@u000000.your-storagebox.de
STORAGEBOX_PORT=23
# Bekommt eine Mail, wenn Sicherung oder Prüfung fehlschlagen
ALARM_AN=
EOF

echo "Angelegt: .env, api.env, werkzeug.env, sicherung.env (nur für $(id -un) lesbar)."
echo "Jetzt SMTP_URL in api.env und STORAGEBOX, ALARM_AN in sicherung.env eintragen."
