#!/usr/bin/env bash
set -uo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STABLE_FILE="$ROOT_DIR/.run/koba-tunnel/stable.env"
REQUIRE_STABLE=1
FAILED=0
APP_PORT="${KOBA_PORT:-8787}"
APP_URL="${KOBA_APP_URL:-http://127.0.0.1:${APP_PORT}}"
APP_URL="${APP_URL%/}"

for arg in "$@"; do
  case "$arg" in
    --allow-quick) REQUIRE_STABLE=0 ;;
    -h|--help)
      printf 'Usage: %s [--allow-quick]\n' "$0"
      printf 'The smoke test requires a configured stable tunnel by default.\n'
      printf 'Use --allow-quick only before the named tunnel is set up.\n'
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

if ((REQUIRE_STABLE)); then
  "$ROOT_DIR/scripts/validate-koba-config.sh" --require-stable || FAILED=1
else
  "$ROOT_DIR/scripts/validate-koba-config.sh" || FAILED=1
fi

for path in / /app /coc /skins /kit-builder /parser-generator /rce-rgb-text /rce-random-seed-generator /rce-terrain-editor /colour-picker /kit-management /server-reference; do
  code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$APP_URL$path" 2>/dev/null || true)
  [[ "$code" == "200" ]] && pass "route $path is 200" || bad "route $path is ${code:-000}"
done

tunnel_url=""
if [[ -f "$STABLE_FILE" ]]; then
  # shellcheck disable=SC1090
  . "$STABLE_FILE"
  tunnel_url="${KOBA_TUNNEL_URL:-}"
  unset KOBA_TUNNEL_TOKEN
elif [[ -f "$ROOT_DIR/.run/koba-tunnel/url" ]]; then
  tunnel_url=$(tr -d '[:space:]' <"$ROOT_DIR/.run/koba-tunnel/url")
fi

if [[ -n "$tunnel_url" ]]; then
  unauth=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' "$tunnel_url/" 2>/dev/null || true)
  case "$unauth" in
    302)
      location=$(curl -sS --max-time 8 -o /dev/null -w '%{redirect_url}' "$tunnel_url/" 2>/dev/null || true)
      case "$location" in
        https://*.cloudflareaccess.com/*|*/cdn-cgi/access/*|"$tunnel_url"/*)
          pass "tunnel redirects unauthenticated requests to an HTTPS Access/login page"
          ;;
        *)
          bad "tunnel returned a 302 to an unexpected location: ${location:-none}"
          ;;
      esac
      ;;
    401|403) pass "tunnel challenges unauthenticated requests" ;;
    *) bad "tunnel returned ${unauth:-000} without authentication" ;;
  esac

  if [[ -f "$ROOT_DIR/.run/koba-tunnel/auth.env" ]]; then
    # shellcheck disable=SC1090
    . "$ROOT_DIR/.run/koba-tunnel/auth.env"
    auth=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' -u "${TUNNEL_USER:-koba}:${TUNNEL_PASS:-}" "$tunnel_url/" 2>/dev/null || true)
    [[ "$auth" == "200" ]] && pass "tunnel authenticated request is 200" || bad "tunnel authenticated request is ${auth:-000}"
  else
    warn "auth.env is missing; authenticated tunnel check skipped"
  fi
else
  bad "no stable or quick tunnel URL is available"
fi

for timer in koba-backup.timer koba-watchdog.timer; do
  systemctl --user is-active --quiet "$timer" && pass "$timer is active" || bad "$timer is not active"
done

if find "$ROOT_DIR/backups" -maxdepth 1 -type f -name 'koba-backup-*.tar.gz' -print -quit 2>/dev/null | grep -q .; then
  pass "a KOBA backup archive exists"
else
  bad "no KOBA backup archive exists"
fi

if [[ "$FAILED" == "0" ]]; then
  printf 'RESULT: PASS\n'
else
  printf 'RESULT: FAIL\n'
fi
exit "$FAILED"
