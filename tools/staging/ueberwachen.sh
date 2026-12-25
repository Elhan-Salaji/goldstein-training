#!/usr/bin/env bash
# Prüft von außen, nur lesend (ADR 0017, Betrieb): API und Zertifikate, nach dem
# Umschalten auch Website und Formular. Genutzt von ueberwachung.yml.
#
#   WEBSITE_LIVE=ja tools/staging/ueberwachen.sh
set -euo pipefail

# Let's Encrypt erneuert rund 30 Tage vor Ablauf. Unter 14 Tagen hängt etwas.
tage=14
fehler=0

adresse() {
  local status
  status="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 \
    --retry 3 --retry-delay 10 --retry-all-errors "$1")" || true
  if [[ "$status" == 200 ]]; then
    echo "ok      $1"
  else
    echo "::error::$1 antwortet mit ${status:-keiner Antwort} statt 200"
    fehler=1
  fi
}

zertifikat() {
  local pem ende
  pem="$(timeout 30 openssl s_client -connect "$1:443" -servername "$1" </dev/null 2>/dev/null)" || true
  if ende="$(openssl x509 -noout -enddate -checkend $((tage * 86400)) <<<"$pem" 2>/dev/null)"; then
    echo "ok      Zertifikat $1: ${ende//$'\n'/, }"
  else
    echo "::error::Zertifikat $1 fehlt oder läuft in weniger als $tage Tagen ab"
    fehler=1
  fi
}

adresse https://api.goldsteinpt.de/health
zertifikat api.goldsteinpt.de

if [[ "${WEBSITE_LIVE:-}" == ja ]]; then
  adresse https://goldsteinpt.de/
  adresse https://goldsteinpt.de/kontakt/challenge
  for host in goldsteinpt.de www.goldsteinpt.de staging.goldsteinpt.de; do
    zertifikat "$host"
  done
else
  echo '::notice::Website nicht geprüft: Die Variable WEBSITE_LIVE_AUF_SERVER steht nicht auf "ja" (vor dem Livegang richtig).'
fi

exit "$fehler"
