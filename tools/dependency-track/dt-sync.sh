#!/usr/bin/env bash
# Holt die SBOMs des letzten erfolgreichen Sicherheits-Laufs aus GitHub Actions
# und lädt sie in den lokalen Dependency-Track. Danach meldet es neue kritische
# und hohe Lücken als macOS-Mitteilung.
#
# Voraussetzungen: gh (angemeldet), curl, jq, laufender Dependency-Track,
# API-Schlüssel im Schlüsselbund (siehe docs/runbooks/dependency-track.md).
#
# Aufruf: tools/dependency-track/dt-sync.sh [--branch main]
set -euo pipefail

readonly REPO="Elhan-Salaji/goldstein-training"
readonly WORKFLOW="security.yml"
readonly DT_URL="http://127.0.0.1:8080"
readonly KEYCHAIN_SERVICE="goldstein-dependency-track"
branch="main"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --branch) branch="$2"; shift 2 ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
done

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }

notify() {
  osascript -e "display notification \"$1\" with title \"Dependency-Track\"" >/dev/null 2>&1 || true
}

if ! curl -fsS "$DT_URL/api/version" >/dev/null 2>&1; then
  log "Dependency-Track läuft nicht, nichts zu tun. Start: tools/dependency-track/setup.sh"
  exit 0
fi

api_key="$(security find-generic-password -s "$KEYCHAIN_SERVICE" -a api-key -w 2>/dev/null || true)"
if [[ -z "$api_key" ]]; then
  log "Kein API-Schlüssel im Schlüsselbund (Dienst $KEYCHAIN_SERVICE)." >&2
  exit 1
fi

if [[ ! "$branch" =~ ^[A-Za-z0-9._/-]+$ ]]; then
  echo "Ungültiger Branch-Name: $branch" >&2
  exit 2
fi

# Bewusst ohne --branch/--status: Der Branch-Filter der GitHub-API hängt bei
# frischen Läufen am Suchindex und liefert dann nichts. Gefiltert wird lokal.
run_id="$(gh run list -R "$REPO" --workflow "$WORKFLOW" --limit 50 \
  --json databaseId,headBranch,conclusion,event \
  --jq "[.[] | select(.headBranch == \"$branch\" and .conclusion == \"success\" and .event != \"pull_request\")][0].databaseId // empty")"
if [[ -z "$run_id" ]]; then
  log "Kein erfolgreicher Lauf von $WORKFLOW auf $branch gefunden."
  exit 0
fi

work_dir="$(mktemp -d)"
trap 'rm -rf -- "$work_dir"' EXIT

gh run download "$run_id" -R "$REPO" --name sbom --dir "$work_dir"
log "SBOMs aus Lauf $run_id ($branch) geladen."

shopt -s nullglob
tokens=()
for bom in "$work_dir"/bom-*.json; do
  part="$(basename "$bom" .json)"
  part="${part#bom-}"
  project="goldstein-training/$part"
  token="$(curl -fsS -X POST "$DT_URL/api/v1/bom" \
    -H "X-Api-Key: $api_key" \
    -F "autoCreate=true" \
    -F "projectName=$project" \
    -F "projectVersion=$branch" \
    -F "isLatest=true" \
    -F "bom=@$bom" | jq -r '.token')"
  log "Hochgeladen: $project ($branch)"
  tokens+=("$token")
done

if [[ ${#tokens[@]} -eq 0 ]]; then
  log "Das Artefakt enthielt keine SBOM."
  exit 1
fi

# Warten, bis Dependency-Track die Uploads verarbeitet hat (höchstens 10 Minuten).
for token in "${tokens[@]}"; do
  for _ in $(seq 1 120); do
    processing="$(curl -fsS -H "X-Api-Key: $api_key" "$DT_URL/api/v1/event/token/$token" \
      | jq -r '.processing')"
    [[ "$processing" == "false" ]] && break
    sleep 5
  done
done

critical=0
high=0
while IFS=$'\t' read -r c h; do
  critical=$((critical + c))
  high=$((high + h))
done < <(curl -fsS -H "X-Api-Key: $api_key" "$DT_URL/api/v1/project?name=goldstein-training&pageSize=100" \
  | jq -r '.[] | select(.name | startswith("goldstein-training/")) | select(.version == "'"$branch"'")
           | [(.metrics.critical // 0), (.metrics.high // 0)] | @tsv')

log "Offene Lücken: $critical kritisch, $high hoch."
if (( critical + high > 0 )); then
  notify "$critical kritische und $high hohe Lücken. Details unter $DT_URL"
fi
