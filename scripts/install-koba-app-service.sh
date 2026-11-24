#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT_DIR/scripts/koba-app.service.template"
SERVICE_NAME="koba-app.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/$SERVICE_NAME"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

command -v systemctl >/dev/null 2>&1 || {
  printf 'error: systemctl is not available\n' >&2
  exit 1
}
[[ -f "$TEMPLATE" ]] || {
  printf 'error: missing %s\n' "$TEMPLATE" >&2
  exit 1
}
[[ -n "$NODE_BIN" ]] || {
  printf 'error: node is required\n' >&2
  exit 1
}

mkdir -p "$UNIT_DIR"
sed \
  -e "s|@ROOT@|$ROOT_DIR|g" \
  -e "s|@HOME@|$HOME|g" \
  -e "s|@NODE@|$NODE_BIN|g" \
  "$TEMPLATE" >"$UNIT_FILE"
chmod 644 "$UNIT_FILE"

systemctl --user daemon-reload
systemctl --user enable "$SERVICE_NAME"
systemctl --user restart "$SERVICE_NAME"

if command -v loginctl >/dev/null 2>&1; then
  if loginctl enable-linger "$USER"; then
    printf 'Boot start enabled for %s (user linger).\n' "$USER"
  else
    printf 'warning: could not enable linger; user services may wait for login.\n' >&2
  fi
fi

printf 'Installed and started %s\n' "$UNIT_FILE"
printf 'Service: %s\n' "$SERVICE_NAME"
printf 'Status:  systemctl --user status %s\n' "$SERVICE_NAME"
printf 'Logs:    journalctl --user -u %s -f\n' "$SERVICE_NAME"
