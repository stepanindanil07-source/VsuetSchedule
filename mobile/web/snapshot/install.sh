#!/bin/bash
# Ставит ежедневное задание на этом Маке: раз в сутки проверять файлы вуза и выкладывать изменения на страницу.
# Работа идёт в отдельном каталоге ~/VsuetSnapshot, убирается командой uninstall.sh.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
CORNER="${CORNER:-$HOME/VsuetSnapshot}"
NODE="$(command -v node)"
LABEL="dev.vsuetschedule.snapshot"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

[ -x "$NODE" ] || { echo "Не найден node: нужен Node 24 или новее." >&2; exit 1; }
[ -x "$HERE/../deploy/node_modules/.bin/wrangler" ] || { echo "Нет wrangler: выполните npm install в mobile/web/deploy." >&2; exit 1; }
mkdir -p "$CORNER" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>--no-warnings</string>
    <string>$HERE/cli.js</string>
    <string>--corner</string>
    <string>$CORNER</string>
  </array>
  <!-- раз в сутки; если в это время Мак спал, запуск состоится при пробуждении -->
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>
  <!-- при входе в систему: нужен, если Мак был выключен; раньше 20 часов после прошлой проверки запуск сам себя пропускает -->
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>Nice</key><integer>10</integer>
  <key>StandardOutPath</key><string>$CORNER/launchd.log</string>
  <key>StandardErrorPath</key><string>$CORNER/launchd.log</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key><string>$HOME</string>
    <key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
    <key>WRANGLER_SEND_METRICS</key><string>false</string>
  </dict>
</dict>
</plist>
PLIST_END

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Готово. Задание $LABEL ставится на 12:00 каждый день и при входе в систему."
echo "Каталог снимка: $CORNER. Журнал: $CORNER/log.txt. Убрать: $HERE/uninstall.sh"
