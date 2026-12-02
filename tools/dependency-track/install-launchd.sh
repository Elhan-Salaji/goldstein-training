#!/usr/bin/env bash
# Richtet einen täglichen launchd-Job ein, der dt-sync.sh um 9:30 Uhr startet.
# Läuft der Mac zu dieser Zeit nicht, holt macOS den Lauf beim Aufwachen nach.
# Entfernen: launchctl bootout "gui/$(id -u)/de.goldsteinpt.dt-sync" && rm ~/Library/LaunchAgents/de.goldsteinpt.dt-sync.plist
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
label="de.goldsteinpt.dt-sync"
plist="$HOME/Library/LaunchAgents/$label.plist"
log_dir="$HOME/Library/Logs/goldstein-training"
# macOS verbietet Hintergrundjobs den Zugriff auf ~/Documents, ~/Desktop und
# ~/Downloads. Das Skript braucht das Repo nicht und läuft deshalb als Kopie
# aus Application Support. Nach Änderungen an dt-sync.sh erneut ausführen.
install_dir="$HOME/Library/Application Support/goldstein-training"
script="$install_dir/dt-sync.sh"

mkdir -p "$log_dir" "$HOME/Library/LaunchAgents" "$install_dir"
install -m 0755 "$repo_root/tools/dependency-track/dt-sync.sh" "$script"

cat >"$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$label</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$script</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>9</integer>
    <key>Minute</key>
    <integer>30</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>$log_dir/dt-sync.log</string>
  <key>StandardErrorPath</key>
  <string>$log_dir/dt-sync.log</string>
</dict>
</plist>
PLIST

launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "launchd-Job $label eingerichtet. Log: $log_dir/dt-sync.log"
