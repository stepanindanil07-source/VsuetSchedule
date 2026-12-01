#!/bin/bash
# Снимает ежедневное задание. Каталог снимка (~/VsuetSnapshot) не трогает: его можно стереть вручную.
set -euo pipefail
LABEL="dev.vsuetschedule.snapshot"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "Задание снято. Каталог снимка остался: ${CORNER:-$HOME/VsuetSnapshot}"
