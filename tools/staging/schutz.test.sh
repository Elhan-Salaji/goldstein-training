#!/usr/bin/env bash
# Prüft den Schritt "schutz" aus website-live.yml gegen eine gh-Attrappe: Nur
# eine Umgebung "production" mit Freigabe und nur main darf durchgehen. Der
# Schritt wird aus dem Workflow gelesen, damit keine Kopie veraltet.
#
#   tools/staging/schutz.test.sh
set -euo pipefail

workflow="$(cd "$(dirname "$0")/../.." && pwd)/.github/workflows/website-live.yml"
tmp="$(mktemp -d)"
trap 'rm -rf -- "${tmp:?}"' EXIT

# Vom "run: |" des Jobs "schutz" bis zum nächsten Job
awk '/^  schutz:$/ { im_job = 1 }
  /^  bauen:$/ { exit }
  lauf { sub(/^          /, ""); print }
  im_job && /^        run: \|$/ { lauf = 1 }' "$workflow" >"$tmp/schutz.sh"
[[ -s "$tmp/schutz.sh" ]] || { echo 'FEHLER: Schritt "schutz" nicht gefunden' >&2; exit 1; }

mkdir "$tmp/bin"
# gh api <Pfad> --jq <Ausdruck>. Antwort aus UMGEBUNG bzw. ZWEIGE, sonst der Fehler.
cat >"$tmp/bin/gh" <<'GH'
#!/bin/sh
case "$2" in */deployment-branch-policies) antwort="$ZWEIGE" ;; *) antwort="$UMGEBUNG" ;; esac
case "$antwort" in
  HTTP*) echo "gh: Fehler ($antwort)" >&2; exit 1 ;;
esac
printf '%s' "$antwort" | jq -r "$4"
GH
chmod +x "$tmp/bin/gh"

gut='{"protection_rules":[{"type":"required_reviewers"}],"deployment_branch_policy":{"custom_branch_policies":true}}'
alle='{"protection_rules":[{"type":"required_reviewers"}],"deployment_branch_policy":null}'
ohne='{"protection_rules":[{"type":"branch_policy"}],"deployment_branch_policy":{"custom_branch_policies":true}}'
main='{"branch_policies":[{"type":"branch","name":"main"}]}'

fehler=0
# pruefe <Fall> <erwarteter Exit> <Meldung> <Umgebung> <Branches> [<darf nicht vorkommen>]
pruefe() {
  local code=0
  PATH="$tmp/bin:$PATH" UMGEBUNG="$4" ZWEIGE="$5" GITHUB_REPOSITORY=o/r \
    bash --noprofile --norc -eo pipefail "$tmp/schutz.sh" >"$tmp/aus" 2>&1 || code=$?
  if [[ "$code" == "$2" ]] && grep -qF "$3" "$tmp/aus" && { [[ -z "${6:-}" ]] || ! grep -qE "$6" "$tmp/aus"; }; then
    echo "ok      $1"
  else
    echo "FEHLER  $1: Exit $code, erwartet $2 mit \"$3\""
    sed 's/^/        /' "$tmp/aus"
    fehler=1
  fi
}

pruefe 'Freigabe und nur main' 0 'lässt nur main zu' "$gut" "$main"
pruefe 'alle Branches erlaubt' 1 'nicht auf den Branch main' "$alle" "$main"
pruefe 'zweiter Branch' 1 'nicht auf den Branch main' "$gut" \
  '{"branch_policies":[{"type":"branch","name":"main"},{"type":"branch","name":"x"}]}'
pruefe 'Muster statt main' 1 'nicht auf den Branch main' "$gut" '{"branch_policies":[{"type":"branch","name":"*"}]}'
pruefe 'Tag namens main' 1 'nicht auf den Branch main' "$gut" '{"branch_policies":[{"type":"tag","name":"main"}]}'
pruefe 'ohne Freigabe' 1 'keine Freigabe' "$ohne" "$main"
# Nach einem Lesefehler darf kein Urteil über die Regeln folgen: Das hieße, der
# Schritt hat mit leerer Antwort weitergemacht.
urteil='keine Freigabe|main beschränkt'
pruefe 'Umgebung fehlt' 1 'fehlt' 'HTTP 404' "$main" "$urteil"
pruefe 'Umgebung nicht lesbar' 1 'ließen sich nicht lesen' 'HTTP 403' "$main" "$urteil"
pruefe 'Branches nicht lesbar' 1 'ließen sich nicht lesen' "$gut" 'HTTP 403' "$urteil"

# Der Schritt darf nur "name", "env" und "run" tragen. "if:" überspränge ihn,
# "shell:" führte das Skript womöglich gar nicht aus, "continue-on-error"
# verschluckte den Fehlschlag, auch in Flow-Schreibweise ("- {if: false, ...}").
# Deshalb wird nicht nach Verbotenem gesucht, sondern alles andere abgewiesen.
# "defaults:" änderte die Shell von außerhalb des Schritts.
# Ein "if:" am Job selbst bleibt erlaubt: Wird "schutz" übersprungen, überspringt
# GitHub auch "hochladen" (needs), weil dort keine Statusfunktion stehen darf.
if awk '/^  [A-Za-z0-9_-]+:$/ { im_job = ($1 == "schutz:"); schritte = 0; next }
  /^ *["\047]?defaults["\047]?[[:space:]]*:/ { gefunden = 1 }
  !im_job || /^[[:space:]]*(#|$)/ { next }
  /^    steps:$/ { schritte = 1; next }
  /^    ["\047]?steps/ { gefunden = 1 }
  schritte && !/^          / && !/^      - name: [^{]*$/ && !/^        (env:|run: [|])$/ { gefunden = 1 }
  END { exit !gefunden }' "$workflow"; then
  echo 'FEHLER  Prüfschritt im Job "schutz" hat mehr als name, env und run, oder der Workflow hat "defaults"'
  fehler=1
else
  echo 'ok      Prüfschritt hat nur name, env und run'
fi

# Ohne diese Abhängigkeit liefe der Upload an der Prüfung vorbei.
if grep -qF 'needs: [schutz, bauen]' "$workflow"; then
  echo 'ok      Upload wartet auf die Prüfung'
else
  echo 'FEHLER  Upload hängt nicht an "schutz"'
  fehler=1
fi

# Eine Statusfunktion in der Bedingung eines Jobs (always, failure, cancelled,
# auch in "success() || failure()") hebt das eingebaute success() auf: Der Job
# liefe trotz gescheiterter Prüfung. Das darf keiner, der "production" oder
# Secrets nutzt. GitHub liest die Namen ohne Rücksicht auf Groß und klein.
offen="$(awk '
  function pruefen() {
    if (geschuetzt && offen) print job " Bedingung"
    if (umgebung && !wartet) print job " ohne needs: schutz"
  }
  /^jobs:$/ { jobs = 1; next }
  jobs && /^  [A-Za-z0-9_-]+:$/ { pruefen(); job = $1; geschuetzt = 0; offen = 0; bedingung = 0; umgebung = 0; wartet = 0 }
  /environment:|secrets\.|secrets:[[:space:]]*inherit/ { geschuetzt = 1 }
  /^    environment:/ { umgebung = 1 }
  /^    needs:.*schutz/ { wartet = 1 }
  # auch "if": und if :
  /^    [^ ]/ { bedingung = /^    ["\047]?if["\047]?[[:space:]]*:/ }
  bedingung && tolower($0) ~ /(always|failure|cancelled|success)[[:space:]]*\(/ { offen = 1 }
  END { pruefen() }' "$workflow")"
if [[ -z "$offen" ]]; then
  echo 'ok      kein geschützter Job läuft an einem Fehlschlag vorbei'
else
  echo "FEHLER  Job läuft trotz gescheiterter Prüfung: $offen"
  fehler=1
fi

# Damit gälte eine gescheiterte Prüfung als bestanden.
if grep -q 'continue-on-error' "$workflow"; then
  echo 'FEHLER  continue-on-error im Workflow'
  fehler=1
else
  echo 'ok      kein continue-on-error'
fi

exit "$fehler"
