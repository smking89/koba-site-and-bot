#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
SERVICE="koba-watchdog.service"
TIMER="koba-watchdog.timer"

command -v systemctl >/dev/null 2>&1 || {
  printf 'error: systemctl is not available\n' >&2
  exit 1
}
[[ -f "$ROOT_DIR/scripts/koba-watchdog.service.template" ]] || {
  printf 'error: missing watchdog service template\n' >&2
  exit 1
}
[[ -f "$ROOT_DIR/scripts/koba-watchdog.timer.template" ]] || {
  printf 'error: missing watchdog timer template\n' >&2
  exit 1
}

mkdir -p "$UNIT_DIR"
sed "s|@ROOT@|$ROOT_DIR|g" "$ROOT_DIR/scripts/koba-watchdog.service.template" >"$UNIT_DIR/$SERVICE"
sed "s|@ROOT@|$ROOT_DIR|g" "$ROOT_DIR/scripts/koba-watchdog.timer.template" >"$UNIT_DIR/$TIMER"
chmod 644 "$UNIT_DIR/$SERVICE" "$UNIT_DIR/$TIMER"

systemctl --user daemon-reload
systemctl --user enable "$TIMER"
systemctl --user restart "$TIMER"

printf 'Installed %s and %s\n' "$SERVICE" "$TIMER"
printf 'Timer:  systemctl --user list-timers %s\n' "$TIMER"
printf 'Logs:   journalctl --user -u %s -f\n' "$SERVICE"
