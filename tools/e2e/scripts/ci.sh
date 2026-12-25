#!/usr/bin/env bash
# E2E-Lauf wie in der CI: Datenbank einrichten, API und App-Export starten,
# Playwright ausführen. Erwartet eine leere Postgres-Datenbank
# (DATABASE_ADMIN_URL, Superuser) und Mailpit auf 1025 (SMTP) und 8025 (API).
# Alle Passwörter und Schlüssel entstehen pro Lauf zufällig.
set -euo pipefail
cd "$(dirname "$0")/../../.."

: "${DATABASE_ADMIN_URL:?DATABASE_ADMIN_URL fehlt}"
secret() { openssl rand -hex 32; }
# Alles nach dem @ der Admin-URL: Host, Port und Datenbank.
db_target="${DATABASE_ADMIN_URL#*@}"

MIGRATOR_PASSWORD="$(secret)"
API_DB_PASSWORD="$(secret)"
AUTH_DB_PASSWORD="$(secret)"
export MIGRATOR_PASSWORD API_DB_PASSWORD AUTH_DB_PASSWORD

export NODE_ENV=development HOST=127.0.0.1 PORT=3000 LOG_LEVEL=warn TRUST_PROXY_HOPS=0
export WEB_ORIGINS=http://localhost:8081 RATE_LIMIT_PER_MINUTE=600
# Alle Testkonten kommen von einer IP.
export SIGN_UP_LIMIT_PER_MINUTE=200
export DATABASE_URL="postgres://api:${API_DB_PASSWORD}@${db_target}"
export DATABASE_AUTH_URL="postgres://auth:${AUTH_DB_PASSWORD}@${db_target}"
export PUBLIC_API_URL=http://localhost:3000
BETTER_AUTH_SECRET="$(secret)"
ALTCHA_HMAC_SECRET="$(secret)"
export BETTER_AUTH_SECRET ALTCHA_HMAC_SECRET
# Keine Abfrage bei Have I Been Pwned aus Tests heraus.
export PASSWORD_BREACH_CHECK=false
export SMTP_URL=smtp://127.0.0.1:1025 MAIL_FROM='Goldstein Training <noreply@goldsteinpt.de>'
export CONTACT_TO=info@goldsteinpt.de
MEDIA_DIR="$(mktemp -d)"
export MEDIA_DIR

mkdir -p reports
pnpm --filter @gt/api db:setup
# Für die Store-Screenshots (#111): Übungen und Bilder aus wger.
if [[ "${WGER:-}" == 1 ]]; then
  pnpm --filter @gt/api wger:import
  pnpm --filter @gt/api wger:images
fi
pnpm --filter @gt/api start > reports/e2e-api.log 2>&1 &
api_pid=$!
pnpm --filter @gt/app build
node tools/e2e/scripts/serve.ts > reports/e2e-web.log 2>&1 &
web_pid=$!
trap 'kill "$api_pid" "$web_pid" 2>/dev/null || true' EXIT

wait_for() {
  for _ in $(seq 1 60); do
    curl -sf -o /dev/null "$1" && return 0
    sleep 1
  done
  echo "Nicht erreichbar: $1" >&2
  cat reports/e2e-api.log reports/e2e-web.log >&2
  return 1
}
wait_for http://localhost:3000/health
wait_for http://localhost:8081/app/

# Weitere Argumente gehen an Playwright, z. B. --config playwright.store.config.ts
pnpm --filter @gt/e2e test:e2e "$@"
