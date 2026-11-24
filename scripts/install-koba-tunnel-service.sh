#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT_DIR/scripts/koba-tunnel.service.template"
SERVICE_NAME="koba-tunnel.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/$SERVICE_NAME"

command -v systemctl >/dev/null 2>&1 || {
  printf 'error: systemctl is not available\n' >&2
  exit 1
}
[[ -f "$TEMPLATE" ]] || {
  printf 'error: missing %s\n' "$TEMPLATE" >&2
  exit 1
}

mkdir -p "$UNIT_DIR"
sed \
  -e "s|@ROOT@|$ROOT_DIR|g" \
  -e "s|@HOME@|$HOME|g" \
  "$TEMPLATE" >"$UNIT_FILE"
chmod 644 "$UNIT_FILE"

systemctl --user daemon-reload
systemctl --user enable "$SERVICE_NAME"
systemctl --user restart "$SERVICE_NAME"

printf 'Installed and started %s\n' "$UNIT_FILE"
printf 'Service: %s\n' "$SERVICE_NAME"
printf 'Status:  ./scripts/koba-tunnel.sh status\n'
printf 'Logs:    ./scripts/koba-tunnel.sh logs service -f\n'
if [[ ! -f "$ROOT_DIR/.run/koba-tunnel/stable.env" ]]; then
  printf '\nStable URL is not configured yet. Create %s/.run/koba-tunnel/stable.env from\n' "$ROOT_DIR"
  printf 'scripts/koba-tunnel.env.example, then run: ./scripts/koba-tunnel.sh restart\n'
fi
