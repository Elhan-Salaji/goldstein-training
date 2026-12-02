#!/usr/bin/env bash
# Startet Dependency-Track lokal. Legt beim ersten Mal ein zufälliges
# Datenbank-Passwort in infra/dependency-track/.env an (nur für dich lesbar).
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
dt_dir="$repo_root/infra/dependency-track"
env_file="$dt_dir/.env"

if [[ ! -f "$env_file" ]]; then
  umask 077
  printf 'DT_DB_PASSWORD=%s\n' "$(openssl rand -hex 32)" >"$env_file"
  echo "Neues Datenbank-Passwort in $env_file angelegt."
fi

docker compose --project-directory "$dt_dir" up -d

echo "Warte auf den API-Server (der erste Start dauert einige Minuten) ..."
for _ in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:8080/api/version >/dev/null 2>&1; then
    echo "Dependency-Track läuft: http://127.0.0.1:8080"
    exit 0
  fi
  sleep 5
done

echo "API-Server antwortet nicht. Logs: docker compose --project-directory $dt_dir logs apiserver" >&2
exit 1
