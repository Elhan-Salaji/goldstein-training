# shellcheck shell=bash
# Wird von staging.yml und website-live.yml per `source` eingebunden (#211).
#
# Wiederholt nur Verbindungs- und Zeitfehler: 10 (Socket), 12 (Datenstrom
# abgerissen), 30 und 35 (Zeitüberschreitung), 255 (ssh). ssh meldet mit
# 255 auch Anmelde- und Hostkey-Fehler; die lassen sich am Code nicht
# trennen und enden nach drei Versuchen rot. Alles andere bricht sofort ab.
wiederholen() {
  local code pause
  for pause in 15 45 ''; do
    code=0
    "$@" || code=$?
    case "$code" in
      10 | 12 | 30 | 35 | 255) ;;
      *) return "$code" ;;
    esac
    [[ -n "$pause" ]] || break
    echo "::warning::Verbindungs-, Anmelde- oder Hostkey-Fehler (Exit $code), neuer Versuch in $pause s." >&2
    sleep "$pause"
  done
  return "$code"
}
