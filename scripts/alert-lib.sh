#!/usr/bin/env bash
# Shared operations alert helper.
#
# Source this file after ROOT_DIR is set. It is deliberately best-effort: a
# missing webhook, curl failure or malformed state file must never stop the
# watchdog or the backup job.
#
# Environment:
#   KOBA_ALERT_WEBHOOK            Discord/Slack-compatible incoming webhook URL
#   KOBA_ALERT_COOLDOWN_SECONDS   duplicate suppression window (default 900)
#   KOBA_ALERT_STATE_FILE         cooldown state path (default .run/koba-alert-state)
#   KOBA_ALERT_HOST               host label shown in the message

koba_alert() {
  local key="${1:-koba}"
  local severity="${2:-warning}"
  local message="${3:-}"
  local webhook="${KOBA_ALERT_WEBHOOK:-}"
  local cooldown="${KOBA_ALERT_COOLDOWN_SECONDS:-900}"
  local state="${KOBA_ALERT_STATE_FILE:-${ROOT_DIR:-$PWD}/.run/koba-alert-state}"
  local host="${KOBA_ALERT_HOST:-$(hostname 2>/dev/null || printf 'unknown')}"

  [[ -n "$webhook" ]] || return 0
  [[ "$cooldown" =~ ^[0-9]+$ ]] || cooldown=900
  [[ "$key" =~ ^[A-Za-z0-9._-]+$ ]] || key="koba"
  [[ "$severity" =~ ^[A-Za-z]+$ ]] || severity="warning"
  message="${message//$'\n'/ }"
  if (( ${#message} > 1500 )); then
    message="${message:0:1497}..."
  fi

  mkdir -p "$(dirname -- "$state")" 2>/dev/null || true
  local now last=0
  now=$(date +%s)
  if [[ -f "$state" ]]; then
    last=$(awk -v key="$key" '$1 == key { value = $2 } END { print value + 0 }' "$state" 2>/dev/null || printf '0')
  fi
  if (( now - last < cooldown )); then
    return 0
  fi

  # Remember the attempt before sending so a broken webhook cannot produce an
  # alert every watchdog tick. Keep the state file small.
  printf '%s %s\n' "$key" "$now" >>"$state" 2>/dev/null || true
  if [[ "$(wc -l <"$state" 2>/dev/null || printf '0')" -gt 200 ]]; then
    tail -n 200 "$state" >"$state.tmp" 2>/dev/null && mv -- "$state.tmp" "$state" 2>/dev/null || true
  fi

  local payload
  payload=$(node -e '
    const [host, severity, message] = process.argv.slice(1);
    const line = `[${String(severity).toUpperCase()}] KOBA ${host}: ${message}`;
    const hook = process.env.KOBA_ALERT_WEBHOOK || "";
    const body = /discord(?:app)?\.com/i.test(hook)
      ? { content: line }
      : /hooks\.slack\.com/i.test(hook)
        ? { text: line }
        : { content: line, text: line };
    process.stdout.write(JSON.stringify(body));
  ' "$host" "$severity" "$message" 2>/dev/null) || {
    printf 'alert: node is unavailable; could not send %s\n' "$key" >&2
    return 0
  }

  curl --silent --show-error --max-time 10 --retry 2 --retry-delay 2 \
    -H 'Content-Type: application/json' \
    --data "$payload" "$webhook" >/dev/null 2>&1 || {
      printf 'alert: delivery failed for %s\n' "$key" >&2
      return 0
    }

  return 0
}
