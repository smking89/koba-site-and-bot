#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
APP_PORT="${KOBA_PORT:-8787}"
APP_URL="${KOBA_APP_URL:-http://127.0.0.1:${APP_PORT}}"
APP_URL="${APP_URL%/}"
AUTH_FILE="$ROOT_DIR/.run/koba-tunnel/auth.env"
STABLE_FILE="$ROOT_DIR/.run/koba-tunnel/stable.env"
PROXY_URL="${KOBA_PROXY_URL:-http://127.0.0.1:8788}"

AUTH_USER=""
AUTH_PASS=""
if [[ -f "$AUTH_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  . "$AUTH_FILE"
  set +a
  AUTH_USER="${TUNNEL_USER:-koba}"
  AUTH_PASS="${TUNNEL_PASS:-}"
fi

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

# shellcheck source=alert-lib.sh
. "$ROOT_DIR/scripts/alert-lib.sh"

health() {
  local url=$1
  local auth=${2:-0}
  local args=(--silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}')
  if [[ "$auth" == "1" && -n "$AUTH_PASS" ]]; then
    args+=(-u "$AUTH_USER:$AUTH_PASS")
  fi
  curl "${args[@]}" "$url" 2>/dev/null || true
}

restart_app() {
  log "app health check failed; restarting koba-app.service"
  koba_alert "app-unhealthy" "error" "App health check failed at $APP_URL/api/health; restarting koba-app.service."
  systemctl --user restart koba-app.service
  for _attempt in 1 2 3 4 5; do
    sleep 1
    if [[ "$(health "$APP_URL/api/health")" == "200" ]]; then
      log "app recovered"
      koba_alert "app-recovered" "info" "App recovered after koba-app.service restart."
      return 0
    fi
  done
  log "app did not recover after restart"
  koba_alert "app-restart-failed" "critical" "App did not recover after koba-app.service restart."
  return 1
}

if [[ "$(health "$APP_URL/api/health")" != "200" ]]; then
  restart_app || exit 1
fi

if ! systemctl --user is-active --quiet koba-tunnel.service; then
  log "koba-tunnel.service is inactive; restarting"
  koba_alert "tunnel-inactive" "error" "koba-tunnel.service was inactive; restarting it."
  systemctl --user restart koba-tunnel.service
fi

# The password proxy protects the quick tunnel as well as a named tunnel. A
# failed proxy health check is actionable; a quick tunnel URL change is not.
if [[ -n "$AUTH_PASS" && "$(health "$PROXY_URL/api/health" 1)" != "200" ]]; then
  log "password proxy health check failed"
  koba_alert "proxy-unhealthy" "error" "KOBA password proxy health check failed at $PROXY_URL/api/health."
  if [[ -f "$STABLE_FILE" ]]; then
    systemctl --user restart koba-tunnel.service
  else
    log "quick-tunnel proxy is unhealthy; leaving the service restart policy in charge"
  fi
fi

if [[ -f "$STABLE_FILE" ]]; then
  # shellcheck disable=SC1090
  . "$STABLE_FILE"
  stable_url="${KOBA_TUNNEL_URL:-}"
  unset KOBA_TUNNEL_TOKEN
  if [[ -n "$stable_url" ]]; then
    if [[ "$(health "$stable_url/api/health" 1)" != "200" ]]; then
      log "stable tunnel health check failed; restarting koba-tunnel.service"
      koba_alert "stable-tunnel-unhealthy" "error" "Stable tunnel health check failed at $stable_url/api/health; restarting koba-tunnel.service."
      systemctl --user restart koba-tunnel.service
      for _attempt in 1 2 3; do
        sleep 2
        if [[ "$(health "$stable_url/api/health" 1)" == "200" ]]; then
          log "stable tunnel recovered"
          koba_alert "stable-tunnel-recovered" "info" "Stable tunnel recovered after restart."
          break
        fi
      done
    fi
  fi
fi

log "health watchdog complete"
