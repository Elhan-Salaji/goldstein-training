#!/usr/bin/env bash
# Legt in Dependency-Track eine Lizenz-Policy an: Komponenten unter einer
# Lizenz aus den Copyleft-Gruppen erzeugen eine Warnung. Die App ist nicht
# quelloffen und wird über die Stores verteilt. GPL- oder AGPL-Code darf
# deshalb nicht in Website, App oder API landen. Reine Entwicklungswerkzeuge
# sind davon nicht betroffen, deshalb Warnung statt Fehler.
#
# Idempotent: existiert die Policy schon, passiert nichts.
set -euo pipefail

readonly DT_URL="http://127.0.0.1:8080"
readonly POLICY_NAME="Copyleft-Lizenzen"
api_key="$(security find-generic-password -s goldstein-dependency-track -a api-key -w)"

api() {
  local method="$1" path="$2"
  shift 2
  curl -fsS -X "$method" "$DT_URL/api$path" -H "X-Api-Key: $api_key" \
    -H 'Content-Type: application/json' "$@"
}

if api GET "/v1/policy?pageSize=100" | jq -e --arg n "$POLICY_NAME" '.[] | select(.name == $n)' >/dev/null; then
  echo "Policy \"$POLICY_NAME\" existiert bereits."
  exit 0
fi

groups="$(api GET "/v1/licenseGroup?pageSize=100")"
echo "Vorhandene Lizenzgruppen: $(jq -r '[.[].name] | join(", ")' <<<"$groups")"
group_uuids="$(jq -r '.[] | select(.name | test("copyleft"; "i")) | .uuid' <<<"$groups")"
if [[ -z "$group_uuids" ]]; then
  echo "Keine Copyleft-Lizenzgruppe gefunden, bitte in der Oberfläche prüfen." >&2
  exit 1
fi

policy_uuid="$(api PUT /v1/policy \
  -d "{\"name\":\"$POLICY_NAME\",\"operator\":\"ANY\",\"violationState\":\"WARN\"}" | jq -r '.uuid')"

while read -r group_uuid; do
  api PUT "/v1/policy/$policy_uuid/condition" \
    -d "{\"subject\":\"LICENSE_GROUP\",\"operator\":\"IS\",\"value\":\"$group_uuid\"}" >/dev/null
done <<<"$group_uuids"

echo "Policy \"$POLICY_NAME\" angelegt ($(wc -l <<<"$group_uuids" | tr -d ' ') Lizenzgruppen)."
