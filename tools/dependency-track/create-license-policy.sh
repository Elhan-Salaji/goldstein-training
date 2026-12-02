#!/usr/bin/env bash
# Legt in Dependency-Track die Policy "Lizenz-Risiken" an: Komponenten unter
# einer Copyleft- oder Non-Commercial-Lizenz erzeugen eine Warnung. Die App ist
# nicht quelloffen, wird über die Stores verteilt und gehört zu einem Geschäft.
# GPL-, AGPL- oder NC-Code darf deshalb nicht in Website, App oder API landen.
# Reine Entwicklungswerkzeuge sind nicht betroffen, deshalb Warnung statt Fehler.
#
# Idempotent: legt die Policy nur einmal an und ergänzt fehlende Bedingungen.
# Braucht einmalig das Recht POLICY_MANAGEMENT für den API-Schlüssel.
set -euo pipefail

readonly DT_URL="http://127.0.0.1:8080"
readonly POLICY_NAME="Lizenz-Risiken"
readonly GROUP_PATTERN="copyleft|non-commercial"
api_key="$(security find-generic-password -s goldstein-dependency-track -a api-key -w)"

api() {
  local method="$1" path="$2"
  shift 2
  curl -fsS -X "$method" "$DT_URL/api$path" -H "X-Api-Key: $api_key" \
    -H 'Content-Type: application/json' "$@"
}

policy="$(api GET "/v1/policy?pageSize=100" | jq -c --arg n "$POLICY_NAME" '.[] | select(.name == $n)')"
if [[ -z "$policy" ]]; then
  policy="$(api PUT /v1/policy \
    -d "{\"name\":\"$POLICY_NAME\",\"operator\":\"ANY\",\"violationState\":\"WARN\"}")"
  echo "Policy \"$POLICY_NAME\" angelegt."
fi
policy_uuid="$(jq -r '.uuid' <<<"$policy")"
existing="$(jq -r '[.policyConditions[]? | .value] | join(" ")' <<<"$policy")"

groups="$(api GET "/v1/licenseGroup?pageSize=100")"
added=0
while IFS=$'\t' read -r group_uuid group_name; do
  [[ -z "$group_uuid" ]] && continue
  if [[ " $existing " == *" $group_uuid "* ]]; then
    continue
  fi
  api PUT "/v1/policy/$policy_uuid/condition" \
    -d "{\"subject\":\"LICENSE_GROUP\",\"operator\":\"IS\",\"value\":\"$group_uuid\"}" >/dev/null
  echo "Bedingung ergänzt: Lizenzgruppe $group_name"
  added=$((added + 1))
done < <(jq -r --arg p "$GROUP_PATTERN" '.[] | select(.name | test($p; "i")) | [.uuid, .name] | @tsv' <<<"$groups")

echo "Policy \"$POLICY_NAME\" ist aktuell ($added neue Bedingungen)."
