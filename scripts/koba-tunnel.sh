#!/usr/bin/env bash
set -euo pipefail

# Manage the KOBA password proxy and its Cloudflare tunnel together.
# Usage: scripts/koba-tunnel.sh {start|stop|restart|status|logs|run}

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${KOBA_TUNNEL_STATE_DIR:-$ROOT_DIR/.run/koba-tunnel}"
CRED_FILE="$STATE_DIR/auth.env"
PROXY_PID_FILE="$STATE_DIR/proxy.pid"
TUNNEL_PID_FILE="$STATE_DIR/tunnel.pid"
URL_FILE="$STATE_DIR/url"
PROXY_LOG="$STATE_DIR/proxy.log"
TUNNEL_LOG="$STATE_DIR/tunnel.log"
STABLE_ENV_FILE="$STATE_DIR/stable.env"
TOKEN_FILE="$STATE_DIR/cloudflared.token"
SERVICE_NAME="koba-tunnel.service"
LOGS_LINES="${KOBA_LOG_LINES:-80}"

PROXY_HEALTH_TIMEOUT="${KOBA_PROXY_HEALTH_TIMEOUT:-15}"
TUNNEL_URL_TIMEOUT="${KOBA_TUNNEL_URL_TIMEOUT:-30}"
TUNNEL_HEALTH_TIMEOUT="${KOBA_TUNNEL_HEALTH_TIMEOUT:-90}"

APP_URL="${KOBA_APP_URL:-http://127.0.0.1:${KOBA_PORT:-8787}}"
APP_URL="${APP_URL%/}"
PROXY_HOST="${KOBA_PROXY_HOST:-127.0.0.1}"
PROXY_PORT="${KOBA_PROXY_PORT:-8788}"
PROXY_SCRIPT="$ROOT_DIR/scripts/koba-auth-proxy.mjs"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"
CLOUDFLARED_BIN="${CLOUDFLARED_BIN:-$(command -v cloudflared || true)}"

AUTH_USER=""
AUTH_PASS=""
TUNNEL_MODE="quick"
TUNNEL_TOKEN=""
STABLE_URL=""
TUNNEL_CONFIG_ERROR=""
FOREGROUND=0
PROXY_CHILD_PID=""
TUNNEL_CHILD_PID=""

usage() {
  cat <<'EOF'
Usage: scripts/koba-tunnel.sh <command>

Commands:
  start    Start the password proxy and Cloudflare tunnel.
  stop     Stop both managed processes (or the systemd service if active).
  restart  Restart both processes.
  status   Show process, URL and health status.
  logs     Show proxy and tunnel logs. Usage: logs [proxy|tunnel|all|service] [-f]
  run      Run in the foreground for systemd; Ctrl+C stops both processes.

Stable URL:
  Create a named Cloudflare tunnel with public hostname http://127.0.0.1:8788,
  then put its token and URL in .run/koba-tunnel/stable.env:
    KOBA_TUNNEL_TOKEN=...
    KOBA_TUNNEL_URL=https://koba.example.com
  Without those values the script uses a rotating quick tunnel.

Environment overrides:
  KOBA_APP_URL          Upstream app URL       (default http://127.0.0.1:8787)
  KOBA_PORT             Upstream app port      (used when KOBA_APP_URL is unset; default 8787)
  KOBA_PROXY_HOST       Proxy listen address   (default 127.0.0.1)
  KOBA_PROXY_PORT       Proxy listen port      (default 8788)
  KOBA_TUNNEL_STATE_DIR Runtime state directory (default .run/koba-tunnel)
  KOBA_PROXY_HEALTH_TIMEOUT  Proxy health cap in seconds (default 15)
  KOBA_TUNNEL_URL_TIMEOUT    URL discovery cap in seconds (default 30)
  KOBA_TUNNEL_HEALTH_TIMEOUT Tunnel health cap in seconds (default 90)
  KOBA_LOG_LINES             Lines shown by `logs` (default 80)
EOF
}

fail() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

require_command() {
  local command_name=$1
  command -v "$command_name" >/dev/null 2>&1 || fail "required command not found: $command_name"
}

state_init() {
  umask 077
  mkdir -p "$STATE_DIR"
  chmod 700 "$STATE_DIR"
}

load_stable_config() {
  TUNNEL_MODE="quick"
  TUNNEL_TOKEN=""
  STABLE_URL=""
  TUNNEL_CONFIG_ERROR=""

  if [[ -f "$STABLE_ENV_FILE" ]]; then
    chmod 600 "$STABLE_ENV_FILE"
    # Keep the token out of child environments; it goes to cloudflared through
    # a mode-600 token file instead.
    # shellcheck disable=SC1090
    . "$STABLE_ENV_FILE"
  fi

  TUNNEL_TOKEN="${KOBA_TUNNEL_TOKEN:-}"
  STABLE_URL="${KOBA_TUNNEL_URL:-}"
  STABLE_URL="${STABLE_URL%/}"
  unset KOBA_TUNNEL_TOKEN KOBA_TUNNEL_URL
  export -n TUNNEL_TOKEN STABLE_URL 2>/dev/null || true

  if [[ -z "$TUNNEL_TOKEN" && -z "$STABLE_URL" ]]; then
    return 0
  fi
  if [[ -z "$TUNNEL_TOKEN" || -z "$STABLE_URL" ]]; then
    TUNNEL_CONFIG_ERROR="set both KOBA_TUNNEL_TOKEN and KOBA_TUNNEL_URL in $STABLE_ENV_FILE"
    return 0
  fi
  if [[ ! "$STABLE_URL" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
    TUNNEL_CONFIG_ERROR="KOBA_TUNNEL_URL must be an https origin without a path in $STABLE_ENV_FILE"
    return 0
  fi
  TUNNEL_MODE="stable"
}

require_stable_config() {
  [[ -z "$TUNNEL_CONFIG_ERROR" ]] || fail "$TUNNEL_CONFIG_ERROR"
}

systemd_service_active() {
  command -v systemctl >/dev/null 2>&1 && systemctl --user is-active --quiet "$SERVICE_NAME" 2>/dev/null
}

systemd_service_installed() {
  command -v systemctl >/dev/null 2>&1 && systemctl --user cat "$SERVICE_NAME" >/dev/null 2>&1
}

load_credentials() {
  if [[ -f "$CRED_FILE" ]]; then
    chmod 600 "$CRED_FILE"
    # shellcheck disable=SC1090
    set -a
    . "$CRED_FILE"
    set +a
  fi

  AUTH_USER="${TUNNEL_USER:-koba}"
  AUTH_PASS="${TUNNEL_PASS:-}"

  if [[ -z "$AUTH_PASS" ]]; then
    printf 'error: credentials are missing; run: %s start\n' "$0" >&2
    return 1
  fi
  if [[ ! "$AUTH_USER" =~ ^[A-Za-z0-9._-]+$ ]]; then
    printf 'error: invalid tunnel username in %s\n' "$CRED_FILE" >&2
    return 1
  fi
  if [[ ! "$AUTH_PASS" =~ ^[A-Za-z0-9._-]+$ ]]; then
    printf 'error: invalid tunnel password in %s\n' "$CRED_FILE" >&2
    return 1
  fi
  export -n AUTH_USER AUTH_PASS 2>/dev/null || true
  unset TUNNEL_USER TUNNEL_PASS
}

ensure_credentials() {
  if [[ -f "$CRED_FILE" ]]; then
    load_credentials
    return 0
  fi

  AUTH_USER="${TUNNEL_USER:-koba}"
  if command -v openssl >/dev/null 2>&1; then
    AUTH_PASS="$(openssl rand -hex 16)"
  else
    AUTH_PASS="$("$NODE_BIN" -e "process.stdout.write(require('crypto').randomBytes(16).toString('hex'))")"
  fi

  local temp_file
  temp_file="$(mktemp "$STATE_DIR/auth.env.XXXXXX")"
  printf 'TUNNEL_USER=%s\nTUNNEL_PASS=%s\n' "$AUTH_USER" "$AUTH_PASS" >"$temp_file"
  chmod 600 "$temp_file"
  mv "$temp_file" "$CRED_FILE"
  printf 'Generated tunnel credentials.\n  User: %s\n  Password: %s\n  Saved to: %s\n' "$AUTH_USER" "$AUTH_PASS" "$CRED_FILE"
  export -n AUTH_USER AUTH_PASS 2>/dev/null || true
  unset TUNNEL_USER TUNNEL_PASS
}

read_pid() {
  local pid_file=$1
  [[ -f "$pid_file" ]] || return 1
  local pid
  pid="$(tr -d '[:space:]' <"$pid_file")"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  printf '%s\n' "$pid"
}

process_args() {
  local pid=$1
  ps -p "$pid" -o args= 2>/dev/null || true
}

proxy_running() {
  local pid
  pid="$(read_pid "$PROXY_PID_FILE")" || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  [[ "$(process_args "$pid")" == *"$PROXY_SCRIPT"* ]]
}

tunnel_process_running() {
  local pid
  pid="$(read_pid "$TUNNEL_PID_FILE")" || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  local args
  args="$(process_args "$pid")"
  [[ "$args" == *"cloudflared"* ]] && [[ "$args" == *"tunnel"* ]] || return 1
  [[ "$args" == *"--url http://$PROXY_HOST:$PROXY_PORT"* || "$args" == *"token-file"* ]]
}

tunnel_running() {
  tunnel_process_running || return 1
  local args
  args="$(process_args "$(read_pid "$TUNNEL_PID_FILE")")"
  if [[ "$TUNNEL_MODE" == "stable" ]]; then
    [[ "$args" == *"token-file"* ]]
  else
    [[ "$args" == *"--url http://$PROXY_HOST:$PROXY_PORT"* ]]
  fi
}

http_code() {
  local url=$1
  local code
  code="$(curl -sS --max-time 4 -o /dev/null -w '%{http_code}' -u "$AUTH_USER:$AUTH_PASS" "$url" 2>/dev/null || true)"
  printf '%s' "${code:-000}"
}

unauth_code() {
  local url=$1
  local code
  code="$(curl -sS --max-time 4 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || true)"
  printf '%s' "${code:-000}"
}

wait_for_code() {
  local url=$1 expected=$2 max_seconds=$3
  local deadline=$((SECONDS + max_seconds))
  while ((SECONDS < deadline)); do
    if [[ "$(http_code "$url")" == "$expected" ]]; then
      return 0
    fi
    sleep 0.5
  done
  return 1
}

port_in_use() {
  (exec 3<>"/dev/tcp/$PROXY_HOST/$PROXY_PORT") 2>/dev/null && {
    exec 3>&-
    return 0
  }
  return 1
}

stop_pid_file() {
  local pid_file=$1 expected=$2 label=$3
  local pid
  pid="$(read_pid "$pid_file")" || {
    rm -f "$pid_file"
    return 0
  }
  rm -f "$pid_file"

  kill -0 "$pid" 2>/dev/null || return 0

  local args
  args="$(process_args "$pid")"
  if [[ "$args" != *"$expected"* ]]; then
    printf 'Skipped %s PID %s: command no longer matches.\n' "$label" "$pid" >&2
    return 0
  fi

  kill -TERM "$pid" 2>/dev/null || true
  local attempt
  for ((attempt = 1; attempt <= 50; attempt++)); do
    kill -0 "$pid" 2>/dev/null || {
      printf 'Stopped %s (PID %s).\n' "$label" "$pid"
      return 0
    }
    sleep 0.1
  done
  kill -KILL "$pid" 2>/dev/null || true
  printf 'Killed %s (PID %s) after timeout.\n' "$label" "$pid"
}

stop_managed() {
  # Match either a quick tunnel or a named-tunnel token process. The PID file
  # is written by this manager, and the command check prevents PID reuse.
  stop_pid_file "$TUNNEL_PID_FILE" "cloudflared" "tunnel"
  stop_pid_file "$PROXY_PID_FILE" "$PROXY_SCRIPT" "password proxy"
  rm -f "$URL_FILE"
}

# Start a detached process and capture its real PID. `setsid` may fork when it
# is already a process-group leader, so $! is not a reliable child PID.
start_detached() {
  local pid_file=$1 log_file=$2
  shift 2
  rm -f "$pid_file"

  local launcher='pid_file=$1
shift
printf "%s\n" "$$" >"$pid_file"
exec "$@"'

  if command -v setsid >/dev/null 2>&1; then
    setsid bash -c "$launcher" _ "$pid_file" "$@" >>"$log_file" 2>&1 </dev/null &
  else
    nohup bash -c "$launcher" _ "$pid_file" "$@" >>"$log_file" 2>&1 </dev/null &
  fi

  local attempt
  for ((attempt = 1; attempt <= 100; attempt++)); do
    [[ -s "$pid_file" ]] && break
    sleep 0.05
  done
  if [[ ! -s "$pid_file" ]]; then
    printf 'error: detached process did not report a PID\n' >&2
    return 1
  fi
  chmod 600 "$pid_file"

  local pid
  pid="$(read_pid "$pid_file")" || return 1
  if ! kill -0 "$pid" 2>/dev/null; then
    printf 'error: detached process exited immediately (PID %s)\n' "$pid" >&2
    return 1
  fi
}

# In systemd mode the children stay in the service cgroup so systemd can stop
# the whole group. In manual mode start_detached keeps them alive after exit.
start_process() {
  local pid_file=$1 log_file=$2
  shift 2
  if [[ "$FOREGROUND" != "1" ]]; then
    start_detached "$pid_file" "$log_file" "$@"
    return
  fi

  rm -f "$pid_file"
  "$@" >>"$log_file" 2>&1 </dev/null &
  local pid=$!
  printf '%s\n' "$pid" >"$pid_file"
  chmod 600 "$pid_file"
  if ! kill -0 "$pid" 2>/dev/null; then
    printf 'error: foreground process exited immediately (PID %s)\n' "$pid" >&2
    return 1
  fi
}

start_proxy() {
  : >"$PROXY_LOG"
  chmod 600 "$PROXY_LOG"
  start_process "$PROXY_PID_FILE" "$PROXY_LOG" env \
    TUNNEL_USER="$AUTH_USER" \
    TUNNEL_PASS="$AUTH_PASS" \
    KOBA_APP_URL="$APP_URL" \
    KOBA_PROXY_HOST="$PROXY_HOST" \
    KOBA_PROXY_PORT="$PROXY_PORT" \
    KOBA_AUTH_MAX_FAILURES="${KOBA_AUTH_MAX_FAILURES:-}" \
    KOBA_AUTH_WINDOW_MS="${KOBA_AUTH_WINDOW_MS:-}" \
    KOBA_AUTH_BLOCK_MS="${KOBA_AUTH_BLOCK_MS:-}" \
    KOBA_AUTH_TRUST_CLOUDFLARE="${KOBA_AUTH_TRUST_CLOUDFLARE:-}" \
    "$NODE_BIN" "$PROXY_SCRIPT" || return 1
  PROXY_CHILD_PID="$(read_pid "$PROXY_PID_FILE")" || return 1

  if ! wait_for_code "http://$PROXY_HOST:$PROXY_PORT/api/health" 200 "$PROXY_HEALTH_TIMEOUT"; then
    tail -n 20 "$PROXY_LOG" >&2 || true
    printf 'error: password proxy did not become healthy\n' >&2
    return 1
  fi
  if [[ "$(unauth_code "http://$PROXY_HOST:$PROXY_PORT/")" != "401" ]]; then
    printf 'error: password proxy is reachable without authentication\n' >&2
    return 1
  fi
  printf 'Password proxy ready on http://%s:%s.\n' "$PROXY_HOST" "$PROXY_PORT"
}

start_tunnel() {
  : >"$TUNNEL_LOG"
  chmod 600 "$TUNNEL_LOG"

  local url=""
  if [[ "$TUNNEL_MODE" == "stable" ]]; then
    printf '%s' "$TUNNEL_TOKEN" >"$TOKEN_FILE"
    chmod 600 "$TOKEN_FILE"
    start_process "$TUNNEL_PID_FILE" "$TUNNEL_LOG" \
      "$CLOUDFLARED_BIN" tunnel --no-autoupdate run --token-file "$TOKEN_FILE" || return 1
    url="$STABLE_URL"
    printf 'Tunnel URL (stable): %s\n' "$url"
  else
    start_process "$TUNNEL_PID_FILE" "$TUNNEL_LOG" \
      "$CLOUDFLARED_BIN" tunnel --url "http://$PROXY_HOST:$PROXY_PORT" --no-autoupdate || return 1

    local deadline=$((SECONDS + TUNNEL_URL_TIMEOUT))
    while ((SECONDS < deadline)); do
      url="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" | head -n 1 || true)"
      [[ -n "$url" ]] && break
      sleep 0.5
    done
    if [[ -z "$url" ]]; then
      tail -n 30 "$TUNNEL_LOG" >&2 || true
      printf 'error: cloudflared did not publish a tunnel URL\n' >&2
      return 1
    fi
    printf 'Tunnel URL: %s\n' "$url"
  fi

  TUNNEL_CHILD_PID="$(read_pid "$TUNNEL_PID_FILE")" || return 1
  if ! wait_for_code "$url/api/health" 200 "$TUNNEL_HEALTH_TIMEOUT"; then
    tail -n 30 "$TUNNEL_LOG" >&2 || true
    printf 'error: tunnel did not pass its health check\n' >&2
    return 1
  fi
  if [[ "$(unauth_code "$url/")" != "401" ]]; then
    printf 'error: tunnel gate check failed (expected HTTP 401)\n' >&2
    return 1
  fi

  printf '%s\n' "$url" >"$URL_FILE"
  chmod 600 "$URL_FILE"
}

print_access() {
  local url=$1
  printf '\nKOBA remote access is up.\n'
  printf 'URL: %s\n' "$url"
  printf 'Login user: %s\n' "$AUTH_USER"
  printf 'Password: stored in %s\n' "$CRED_FILE"
  printf 'Stop: %s stop\n' "$0"
}

check_app() {
  require_command curl
  local code
  code="$(curl -sS --max-time 4 -o /dev/null -w '%{http_code}' "$APP_URL/api/health" 2>/dev/null || true)"
  if [[ "$code" != "200" ]]; then
    fail "KOBA is not healthy at $APP_URL (HTTP ${code:-000}); start the app first"
  fi
}

start_interrupted() {
  local code=$1
  trap - INT TERM
  printf '\nInterrupted; stopping managed processes...\n' >&2
  stop_managed
  exit "$code"
}

start_command() {
  if systemd_service_installed; then
    printf 'Starting systemd service %s...\n' "$SERVICE_NAME"
    systemctl --user start "$SERVICE_NAME"
    return
  fi

  require_command curl
  [[ -n "$NODE_BIN" ]] || fail "required command not found: node"
  [[ -n "$CLOUDFLARED_BIN" ]] || fail "required command not found: cloudflared"
  state_init
  load_stable_config
  require_stable_config
  ensure_credentials
  check_app

  if proxy_running && tunnel_running && [[ -s "$URL_FILE" ]]; then
    local existing_url
    existing_url="$(tr -d '[:space:]' <"$URL_FILE")"
    printf 'KOBA remote access is already running.\n'
    print_access "$existing_url"
    return 0
  fi

  if proxy_running || tunnel_running || [[ -f "$PROXY_PID_FILE" ]] || [[ -f "$TUNNEL_PID_FILE" ]]; then
    stop_managed
  fi

  if port_in_use; then
    fail "port $PROXY_PORT is already in use; stop the process using it and retry"
  fi

  trap 'start_interrupted 130' INT
  trap 'start_interrupted 143' TERM
  if ! start_proxy; then
    stop_managed
    exit 1
  fi
  if ! start_tunnel; then
    stop_managed
    exit 1
  fi
  trap - INT TERM

  print_access "$(tr -d '[:space:]' <"$URL_FILE")"
}

stop_command() {
  if systemd_service_active; then
    printf 'Stopping systemd service %s...\n' "$SERVICE_NAME"
    systemctl --user stop "$SERVICE_NAME"
    printf 'KOBA remote access stopped.\n'
    return
  fi
  state_init
  stop_managed
  printf 'KOBA remote access stopped.\n'
}

restart_command() {
  if systemd_service_installed; then
    printf 'Restarting systemd service %s...\n' "$SERVICE_NAME"
    systemctl --user restart "$SERVICE_NAME"
    return
  fi
  stop_command
  start_command
}

run_cleanup() {
  local code=$1
  trap - INT TERM
  printf '\nStopping KOBA remote access...\n' >&2
  stop_managed
  exit "$code"
}

run_command() {
  require_command curl
  [[ -n "$NODE_BIN" ]] || fail "required command not found: node"
  [[ -n "$CLOUDFLARED_BIN" ]] || fail "required command not found: cloudflared"
  state_init
  load_stable_config
  require_stable_config
  ensure_credentials
  check_app

  if proxy_running || tunnel_process_running || [[ -f "$PROXY_PID_FILE" ]] || [[ -f "$TUNNEL_PID_FILE" ]]; then
    stop_managed
  fi
  if port_in_use; then
    fail "port $PROXY_PORT is already in use; stop the process using it and retry"
  fi

  FOREGROUND=1
  trap 'run_cleanup 130' INT
  trap 'run_cleanup 143' TERM
  if ! start_proxy; then
    stop_managed
    exit 1
  fi
  if ! start_tunnel; then
    stop_managed
    exit 1
  fi

  print_access "$(tr -d '[:space:]' <"$URL_FILE")"
  printf 'Running in foreground. Press Ctrl+C to stop.\n'
  local status=0
  wait -n "$PROXY_CHILD_PID" "$TUNNEL_CHILD_PID" || status=$?
  printf 'A managed process exited (status %s); stopping the rest.\n' "$status" >&2
  stop_managed
  exit 1
}

status_command() {
  state_init
  load_stable_config
  if [[ -f "$CRED_FILE" ]]; then
    load_credentials || true
  fi

  local proxy_state="stopped"
  local tunnel_state="stopped"
  proxy_running && proxy_state="running (PID $(read_pid "$PROXY_PID_FILE"))"
  tunnel_process_running && tunnel_state="running (PID $(read_pid "$TUNNEL_PID_FILE"))"
  printf 'Password proxy: %s\n' "$proxy_state"
  printf 'Tunnel: %s\n' "$tunnel_state"
  printf 'Mode: %s\n' "$TUNNEL_MODE"
  if [[ -n "$TUNNEL_CONFIG_ERROR" ]]; then
    printf 'Stable config: %s\n' "$TUNNEL_CONFIG_ERROR"
  elif [[ "$TUNNEL_MODE" == "stable" ]]; then
    printf 'Stable URL: %s\n' "$STABLE_URL"
  else
    printf 'Stable URL: not configured (quick tunnel rotates on restart)\n'
  fi
  if systemd_service_active; then
    printf 'Systemd: active (%s)\n' "$SERVICE_NAME"
  elif command -v systemctl >/dev/null 2>&1 && systemctl --user cat "$SERVICE_NAME" >/dev/null 2>&1; then
    printf 'Systemd: inactive (%s)\n' "$SERVICE_NAME"
  fi

  if [[ -s "$URL_FILE" ]]; then
    local url
    url="$(tr -d '[:space:]' <"$URL_FILE")"
    printf 'URL: %s\n' "$url"
    if [[ -n "$AUTH_PASS" ]]; then
      printf 'Health: HTTP %s\n' "$(http_code "$url/api/health")"
    fi
  fi
}

logs_command() {
  state_init
  local target="all"
  local follow=0
  local arg
  for arg in "$@"; do
    case "$arg" in
      -f|--follow) follow=1 ;;
      proxy|tunnel|all|service) target="$arg" ;;
      *) usage >&2; exit 2 ;;
    esac
  done

  if [[ "$target" == "service" ]]; then
    require_command journalctl
    if ((follow)); then
      journalctl --user -u "$SERVICE_NAME" -n "$LOGS_LINES" -f
    else
      journalctl --user -u "$SERVICE_NAME" -n "$LOGS_LINES" --no-pager
    fi
    return
  fi

  local files=()
  if [[ "$target" == "proxy" || "$target" == "all" ]] && [[ -f "$PROXY_LOG" ]]; then
    files+=("$PROXY_LOG")
  fi
  if [[ "$target" == "tunnel" || "$target" == "all" ]] && [[ -f "$TUNNEL_LOG" ]]; then
    files+=("$TUNNEL_LOG")
  fi
  if [[ ${#files[@]} -eq 0 ]]; then
    printf 'No %s logs yet.\n' "$target"
    return
  fi
  if ((follow)); then
    tail -n "$LOGS_LINES" -f "${files[@]}"
  else
    tail -n "$LOGS_LINES" "${files[@]}"
  fi
}

case "${1:-}" in
  start) start_command ;;
  stop) stop_command ;;
  restart) restart_command ;;
  status) status_command ;;
  logs) shift; logs_command "$@" ;;
  run) run_command ;;
  -h|--help|help|"") usage ;;
  *) usage >&2; exit 2 ;;
esac
