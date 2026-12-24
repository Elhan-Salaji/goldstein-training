#!/usr/bin/env bash
# Test für wiederholen.sh mit Attrappen, ohne Netz und ohne Wartezeit.
# Aufruf: tools/staging/wiederholen.test.sh
set -euo pipefail
# shellcheck source=tools/staging/wiederholen.sh
source "$(dirname "$0")/wiederholen.sh"

# shellcheck disable=SC2329 # wird von wiederholen aufgerufen
sleep() { pausen+="$1 "; }

# Liefert bei jedem Aufruf den nächsten Code, danach immer den letzten.
# shellcheck disable=SC2329 # wird als Argument übergeben
attrappe() {
  local code="${codes[versuche]:-${codes[${#codes[@]} - 1]}}"
  versuche=$((versuche + 1))
  return "$code"
}

fehler=0
# pruefe <Codes der Versuche> <erwarteter Exit> <Versuche> <Pausen>
pruefe() {
  read -ra codes <<<"$1"
  versuche=0
  pausen=''
  local code=0
  wiederholen attrappe 2>/dev/null || code=$?
  if [[ "$code $versuche ${pausen% }" == "$2 $3 $4" ]]; then
    echo "ok      $1"
  else
    echo "FEHLER  $1: Exit $code, Versuche $versuche, Pausen ${pausen% }"
    fehler=1
  fi
}

pruefe '255' 255 3 '15 45'
pruefe '23' 23 1 ''
pruefe '255 0' 0 2 '15'
exit "$fehler"
