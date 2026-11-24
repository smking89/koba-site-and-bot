#!/usr/bin/env bash
set -euo pipefail

# Prepare the local side of a named Cloudflare tunnel. This does not create the
# tunnel or its DNS route: those are Cloudflare account resources. Create the
# tunnel and public hostname in the dashboard, then run this with its token.
#
# Usage:
#   KOBA_TUNNEL_TOKEN=... scripts/prepare-koba-stable-tunnel.sh --url https://koba.example.com
#   scripts/prepare-koba-stable-tunnel.sh --url https://koba.example.com --token-file /secure/token
#
# The token is never printed. stable.env and .env are mode 600.

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/.run/koba-tunnel"
STABLE_FILE="$STATE_DIR/stable.env"
ENV_FILE="$ROOT_DIR/.env"
URL=""
TOKEN_FILE=""
FORCE=0
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: scripts/prepare-koba-stable-tunnel.sh --url https://hostname [options]

Options:
  --url URL          Public HTTPS origin from the named tunnel (required)
  --token-file FILE  File containing the named-tunnel token (mode 600)
  --force            Replace an existing stable.env
  --dry-run          Validate and show the target files without writing
  -h, --help         Show this help

The token is read from --token-file or KOBA_TUNNEL_TOKEN. Create the named
tunnel and public hostname in Cloudflare Zero Trust first; point the hostname
at http://127.0.0.1:8788 (the local password proxy).
EOF
}

while (($#)); do
  case "$1" in
    --url) URL="${2:-}"; shift 2 ;;
    --token-file) TOKEN_FILE="${2:-}"; shift 2 ;;
    --force) FORCE=1; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$1" >&2; usage >&2; exit 2 ;;
  esac
done

[[ -n "$URL" ]] || { usage >&2; exit 2; }
URL="${URL%/}"
[[ "$URL" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || {
  printf 'error: --url must be an HTTPS origin without a path, for example https://koba.example.com\n' >&2
  exit 2
}

TOKEN="${KOBA_TUNNEL_TOKEN:-}"
if [[ -n "$TOKEN_FILE" ]]; then
  [[ -f "$TOKEN_FILE" ]] || { printf 'error: token file not found: %s\n' "$TOKEN_FILE" >&2; exit 1; }
  mode=$(stat -c '%a' "$TOKEN_FILE" 2>/dev/null || true)
  if [[ "$mode" != "600" && "$mode" != "400" ]]; then
    printf 'warning: token file mode is %s; use chmod 600 %s\n' "${mode:-unknown}" "$TOKEN_FILE" >&2
  fi
  TOKEN="$(tr -d '\r\n' <"$TOKEN_FILE")"
fi

[[ -n "$TOKEN" ]] || {
  printf 'error: no token supplied; set KOBA_TUNNEL_TOKEN or use --token-file\n' >&2
  exit 2
}
[[ ${#TOKEN} -ge 20 ]] || {
  printf 'error: token looks too short; use the full named-tunnel token\n' >&2
  exit 2
}

if [[ -f "$STABLE_FILE" && "$FORCE" != "1" ]]; then
  printf 'error: %s already exists; use --force to replace it\n' "$STABLE_FILE" >&2
  exit 1
fi

if [[ "$DRY_RUN" == "1" ]]; then
  printf 'Would write %s (mode 600) with KOBA_TUNNEL_URL=%s\n' "$STABLE_FILE" "$URL"
  printf 'Would set APP_ORIGIN=%s in %s (mode 600)\n' "$URL" "$ENV_FILE"
  printf 'Token length: %s characters (value not shown)\n' "${#TOKEN}"
  printf 'Dry run only; no files changed.\n'
  exit 0
fi

umask 077
mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"

tmp_stable="$(mktemp "$STATE_DIR/stable.env.XXXXXX")"
cleanup() { rm -f "$tmp_stable" "$tmp_env"; }
tmp_env=""
trap cleanup EXIT
printf 'KOBA_TUNNEL_URL=%s\nKOBA_TUNNEL_TOKEN=%s\n' "$URL" "$TOKEN" >"$tmp_stable"
chmod 600 "$tmp_stable"
mv -- "$tmp_stable" "$STABLE_FILE"

if [[ -f "$ENV_FILE" ]]; then
  tmp_env="$(mktemp "$ROOT_DIR/.env.XXXXXX")"
  awk -v origin="$URL" '
    BEGIN { wrote = 0 }
    /^APP_ORIGIN=/ {
      if (!wrote) { print "APP_ORIGIN=" origin; wrote = 1 }
      next
    }
    { print }
    END { if (!wrote) print "APP_ORIGIN=" origin }
  ' "$ENV_FILE" >"$tmp_env"
  chmod 600 "$tmp_env"
  mv -- "$tmp_env" "$ENV_FILE"
else
  printf 'APP_ORIGIN=%s\n' "$URL" >"$ENV_FILE"
  chmod 600 "$ENV_FILE"
fi

printf 'Wrote %s (mode 600)\n' "$STABLE_FILE"
printf 'Set APP_ORIGIN=%s in %s\n' "$URL" "$ENV_FILE"
printf 'Next: systemctl --user restart koba-app.service\n'
printf 'Then: systemctl --user restart koba-tunnel.service\n'
printf 'Then: ./scripts/validate-koba-config.sh --require-stable\n'
printf '      ./scripts/reboot-smoke-test.sh\n'
