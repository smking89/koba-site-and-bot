#!/usr/bin/env bash
# Install KOBAbot as a systemd user service instead of a pm2 process.
#
#   ./scripts/install-kobabot-service.sh
#   KOBABOT_DIR=/home/haygnky/kobabot ./scripts/install-kobabot-service.sh
#
# Stop the pm2 copy first (pm2 delete kobabot && pm2 save); the installer refuses
# to leave two processes reading the same SQLite database.
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEMPLATE="$ROOT_DIR/scripts/kobabot.service.template"
BOT_DIR="${KOBABOT_DIR:-$ROOT_DIR/kobabot}"
SERVICE_NAME="kobabot.service"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
UNIT_FILE="$UNIT_DIR/$SERVICE_NAME"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

command -v systemctl >/dev/null 2>&1 || { printf 'error: systemctl is not available\n' >&2; exit 1; }
[[ -f "$TEMPLATE" ]] || { printf 'error: missing %s\n' "$TEMPLATE" >&2; exit 1; }
[[ -n "$NODE_BIN" ]] || { printf 'error: node is required\n' >&2; exit 1; }
[[ -f "$BOT_DIR/src/index.js" ]] || { printf 'error: %s is not a KOBAbot checkout\n' "$BOT_DIR" >&2; exit 1; }
[[ -f "$BOT_DIR/.env" ]] || printf 'warning: %s/.env is missing; the service will exit until it exists.\n' "$BOT_DIR" >&2

if command -v pm2 >/dev/null 2>&1; then
  pm2 delete kobabot >/dev/null 2>&1 || true
  pm2 save >/dev/null 2>&1 || true
fi

mkdir -p "$UNIT_DIR"
sed \
  -e "s|@BOT@|$BOT_DIR|g" \
  -e "s|@NODE@|$NODE_BIN|g" \
  -e "s|@NODE_DIR@|$(dirname "$NODE_BIN")|g" \
  "$TEMPLATE" >"$UNIT_FILE"
chmod 644 "$UNIT_FILE"

systemctl --user daemon-reload
systemctl --user enable "$SERVICE_NAME"
systemctl --user restart "$SERVICE_NAME"

if command -v loginctl >/dev/null 2>&1; then
  if loginctl enable-linger "$USER" 2>/dev/null; then
    printf 'Boot start enabled for %s (user linger).\n' "$USER"
  else
    printf 'warning: could not enable linger; ask an administrator to run: loginctl enable-linger %s\n' "$USER" >&2
  fi
fi

printf 'Installed %s\n' "$UNIT_FILE"
printf 'Status: systemctl --user status %s\n' "$SERVICE_NAME"
printf 'Logs:   journalctl --user -u %s -f\n' "$SERVICE_NAME"
printf 'Health: npm run bot:health -- --env "%s/.env"\n' "$BOT_DIR"
