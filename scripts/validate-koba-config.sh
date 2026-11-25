#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STABLE_FILE="$ROOT_DIR/.run/koba-tunnel/stable.env"
ENV_FILE="$ROOT_DIR/.env"
AUTH_FILE="$ROOT_DIR/.run/koba-tunnel/auth.env"
REQUIRE_STABLE=0
FAILED=0
APP_PORT="${KOBA_PORT:-8787}"
APP_URL="${KOBA_APP_URL:-http://127.0.0.1:${APP_PORT}}"
APP_URL="${APP_URL%/}"
APP_HOSTPORT="${APP_URL#*://}"
APP_HOSTPORT="${APP_HOSTPORT%%/*}"

for arg in "$@"; do
  case "$arg" in
    --require-stable) REQUIRE_STABLE=1 ;;
    -h|--help)
      printf 'Usage: %s [--require-stable]\n' "$0"
      exit 0
      ;;
    *)
      printf 'Unknown option: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

pass() { printf 'PASS  %s\n' "$*"; }
warn() { printf 'WARN  %s\n' "$*"; }
bad() {
  printf 'FAIL  %s\n' "$*"
  FAILED=1
}

check_unit() {
  local unit=$1
  if systemctl --user is-enabled --quiet "$unit"; then
    pass "$unit is enabled"
  else
    bad "$unit is not enabled"
  fi
  if systemctl --user is-active --quiet "$unit"; then
    pass "$unit is active"
  else
    bad "$unit is not active"
  fi
}

check_unit koba-app.service
check_unit koba-tunnel.service

if [[ "$(loginctl show-user "$USER" -p Linger 2>/dev/null || true)" == "Linger=yes" ]]; then
  pass "user linger is enabled"
else
  bad "user linger is disabled; services will not start without a login"
fi

if [[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$APP_URL/api/health" 2>/dev/null || true)" == "200" ]]; then
  pass "app health is 200"
else
  bad "app health is not 200 at $APP_URL/api/health"
fi

if command -v ss >/dev/null 2>&1; then
  case "$APP_HOSTPORT" in
    127.0.0.1:*|localhost:*)
      if ss -ltn 2>/dev/null | awk -v hp="$APP_HOSTPORT" '$4 == hp { found = 1 } END { exit !found }'; then
        pass "app is bound to $APP_HOSTPORT"
      else
        bad "app is not bound to $APP_HOSTPORT"
      fi
      ;;
    *)
      warn "skipping local bind check for $APP_URL"
      ;;
  esac
fi

if [[ -f "$STABLE_FILE" ]]; then
  mode=$(stat -c '%a' "$STABLE_FILE" 2>/dev/null || true)
  if [[ "$mode" == "600" ]]; then
    pass "stable.env permissions are 600"
  else
    bad "stable.env permissions are ${mode:-unknown}; expected 600"
  fi

  set -a
  # shellcheck disable=SC1090
  . "$STABLE_FILE"
  set +a
  stable_url="${KOBA_TUNNEL_URL:-}"
  stable_token="${KOBA_TUNNEL_TOKEN:-}"
  unset KOBA_TUNNEL_TOKEN

  if [[ -n "$stable_token" ]]; then
    pass "named-tunnel token is present"
  else
    bad "KOBA_TUNNEL_TOKEN is missing"
  fi
  if [[ "$stable_url" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
    pass "stable URL is an HTTPS origin: $stable_url"
  else
    bad "KOBA_TUNNEL_URL must be an HTTPS origin without a path"
  fi

  if [[ -f "$ENV_FILE" ]] && grep -qE '^APP_ORIGIN=' "$ENV_FILE"; then
    app_origin=$(sed -n 's/^APP_ORIGIN=//p' "$ENV_FILE" | head -n 1 | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")
    if [[ "$app_origin" == "$stable_url" ]]; then
      pass "APP_ORIGIN matches the stable URL"
    else
      bad "APP_ORIGIN does not match KOBA_TUNNEL_URL"
    fi
    if [[ "$app_origin" == https://* ]]; then
      pass "APP_ORIGIN is HTTPS; session cookies will be Secure"
    else
      bad "APP_ORIGIN must use HTTPS for a public deployment"
    fi
  else
    bad "APP_ORIGIN is not set in $ENV_FILE"
  fi

  if [[ -f "$AUTH_FILE" ]]; then
    # shellcheck disable=SC1090
    . "$AUTH_FILE"
    if [[ -n "${TUNNEL_PASS:-}" ]]; then
      code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' -u "${TUNNEL_USER:-koba}:$TUNNEL_PASS" "$stable_url/api/health" 2>/dev/null || true)
      [[ "$code" == "200" ]] && pass "stable tunnel health is 200" || bad "stable tunnel health is ${code:-000}"
    else
      warn "cannot check stable tunnel health without tunnel credentials"
    fi
  else
    warn "cannot check stable tunnel health without auth.env"
  fi
else
  if ((REQUIRE_STABLE)); then
    bad "stable.env is missing"
  else
    warn "stable.env is missing; using the rotating quick tunnel"
  fi
fi

for timer in koba-backup.timer koba-watchdog.timer; do
  if systemctl --user is-enabled --quiet "$timer"; then
    pass "$timer is enabled"
  else
    warn "$timer is not installed or enabled"
  fi
  if systemctl --user is-active --quiet "$timer"; then
    pass "$timer is active"
  else
    warn "$timer is not active"
  fi
done

if find "$ROOT_DIR/backups" -maxdepth 1 -type f -name 'koba-backup-*.tar.gz.sha256' -print -quit 2>/dev/null | grep -q .; then
  pass "backup checksums are being written"
else
  warn "no backup checksum found yet; run the backup service once"
fi

if [[ -f "$ENV_FILE" ]] && grep -qE '^KOBA_ALERT_WEBHOOK=.+' "$ENV_FILE"; then
  pass "alert webhook is configured"
else
  warn "KOBA_ALERT_WEBHOOK is not configured; watchdog failures are journal-only"
fi

offsite_rclone=0
offsite_rsync=0
if [[ -f "$ENV_FILE" ]] && grep -qE '^KOBA_BACKUP_RCLONE_REMOTE=.+' "$ENV_FILE"; then offsite_rclone=1; fi
if [[ -f "$ENV_FILE" ]] && grep -qE '^KOBA_BACKUP_RSYNC_TARGET=.+' "$ENV_FILE"; then offsite_rsync=1; fi
if (( offsite_rclone && offsite_rsync )); then
  bad "set only one offsite backup target (rclone or rsync)"
elif (( offsite_rclone )); then
  command -v rclone >/dev/null 2>&1 && pass "offsite rclone target is configured" || bad "rclone is not installed for the configured offsite target"
elif (( offsite_rsync )); then
  command -v rsync >/dev/null 2>&1 && pass "offsite rsync target is configured" || bad "rsync is not installed for the configured offsite target"
else
  warn "no offsite backup target is configured; backups are local-only"
fi

if [[ -f "$ENV_FILE" ]] && grep -qE '^KOBA_BACKUP_GPG_RECIPIENT=.+' "$ENV_FILE"; then
  command -v gpg >/dev/null 2>&1 && pass "offsite backup encryption is configured" || bad "gpg is not installed for KOBA_BACKUP_GPG_RECIPIENT"
fi

# Verify the access boundaries that do not need an account. These requests are
# rejected before any mutation, so the validation is safe to run against live.
state_code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$APP_URL/api/state" 2>/dev/null || true)
[[ "$state_code" == "401" ]] && pass "unauthenticated state is 401" || bad "unauthenticated state returned ${state_code:-000}; expected 401"

csrf_code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H 'Origin: https://evil.invalid' \
  --data '{"type":"serverControl"}' "$APP_URL/api/action" 2>/dev/null || true)
[[ "$csrf_code" == "403" ]] && pass "cross-origin action is 403" || bad "cross-origin action returned ${csrf_code:-000}; expected 403"

heartbeat_code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' --data '{}' "$APP_URL/api/bot/heartbeat" 2>/dev/null || true)
case "$heartbeat_code" in
  401|503) pass "unauthenticated heartbeat is rejected" ;;
  *) bad "unauthenticated heartbeat returned ${heartbeat_code:-000}; expected 401 or 503" ;;
esac

exit "$FAILED"
