#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="${KOBA_DEPLOY_TARGET:-}"
RESTART_CMD="${KOBA_DEPLOY_RESTART_CMD:-}"
HEALTH_URL="${KOBA_DEPLOY_HEALTH_URL:-}"
APPLY=0
MODE="direct"
ROLLBACK_ID=""
RELEASE_ID_INPUT="${KOBA_RELEASE_ID:-}"

usage() {
  cat <<'EOF'
Usage: scripts/deploy.sh --target <user@host:/path | /local/path> [options]

Copies the KOBA runtime (server, public assets and catalogue) without touching
remote data, backups, secrets, dependencies or Git metadata. Dry run by default.

Options:
  --target <destination>   rsync destination, e.g. haygnky@host:/var/www/koba
  --apply                  Perform the copy; without this only a dry run runs
  --release                Copy into releases/<id>, checksum it and switch current
  --release-id <id>        Fixed release name (default: UTC timestamp + git SHA)
  --rollback [id]          Switch current to the previous (or named) release
  --list                   List releases and the current release
  --restart <command>      Run after a successful copy/switch, inside the deploy path
  --health <url>           Poll this URL for HTTP 200 after a restart
  -h, --help               Show this help

Environment equivalents:
  KOBA_DEPLOY_TARGET, KOBA_DEPLOY_RESTART_CMD, KOBA_DEPLOY_HEALTH_URL,
  KOBA_RELEASE_ID

Examples:
  ./scripts/deploy.sh --target user@host:/var/www/koba
  ./scripts/deploy.sh --target user@host:/var/www/koba --release --apply \
    --restart 'systemctl --user restart koba-app.service' \
    --health "http://127.0.0.1:${KOBA_PORT:-8787}/api/health"
  ./scripts/deploy.sh --target user@host:/var/www/koba --list
  ./scripts/deploy.sh --target user@host:/var/www/koba --rollback --apply

Data and .env files are never copied. In release mode, each release gets a
symlink to the target's persistent data/ directory, so switching releases does
not switch databases. A release is only activated after SHA256SUMS verifies.
EOF
}

while (($#)); do
  case "$1" in
    --target)
      [[ $# -ge 2 ]] || { printf 'error: --target needs a destination\n' >&2; exit 2; }
      TARGET="$2"
      shift 2
      ;;
    --apply)
      APPLY=1
      shift
      ;;
    --release)
      MODE="release"
      shift
      ;;
    --release-id)
      [[ $# -ge 2 ]] || { printf 'error: --release-id needs a name\n' >&2; exit 2; }
      RELEASE_ID_INPUT="$2"
      shift 2
      ;;
    --rollback)
      MODE="rollback"
      if [[ $# -ge 2 && "$2" != -* ]]; then
        ROLLBACK_ID="$2"
        shift 2
      else
        shift
      fi
      ;;
    --list)
      MODE="list"
      shift
      ;;
    --restart)
      [[ $# -ge 2 ]] || { printf 'error: --restart needs a command\n' >&2; exit 2; }
      RESTART_CMD="$2"
      shift 2
      ;;
    --health)
      [[ $# -ge 2 ]] || { printf 'error: --health needs a URL\n' >&2; exit 2; }
      HEALTH_URL="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      printf 'error: unknown option %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ -z "$TARGET" ]]; then
  printf 'error: --target is required (or set KOBA_DEPLOY_TARGET)\n' >&2
  usage >&2
  exit 2
fi

command -v rsync >/dev/null 2>&1 || {
  printf 'error: rsync is required\n' >&2
  exit 1
}

for required in server.ts package.json public; do
  [[ -e "$ROOT_DIR/$required" ]] || {
    printf 'error: %s is missing from %s\n' "$required" "$ROOT_DIR" >&2
    exit 1
  }
done

REMOTE=0
REMOTE_HOST=""
DEST_PATH=""
if [[ "$TARGET" == *:* ]]; then
  REMOTE=1
  REMOTE_HOST="${TARGET%%:*}"
  DEST_PATH="${TARGET#*:}"
  [[ -n "$REMOTE_HOST" && "$DEST_PATH" == /* ]] || {
    printf 'error: remote targets need the form user@host:/absolute/path\n' >&2
    exit 2
  }
  # Keep remote shell quoting predictable; deployment paths never need globs,
  # quotes or spaces.
  [[ "$DEST_PATH" =~ ^[A-Za-z0-9_./-]+$ ]] || {
    printf 'error: remote deploy paths may only contain letters, numbers, . _ / and -\n' >&2
    exit 2
  }
else
  [[ "$TARGET" == /* ]] || {
    printf 'error: local targets need an absolute path\n' >&2
    exit 2
  }
  DEST_PATH="$TARGET"
fi

remote_run() {
  ssh "$REMOTE_HOST" "$1"
}

run_in_dest() {
  if ((REMOTE)); then
    remote_run "cd '$DEST_PATH' && $1"
  else
    (cd "$DEST_PATH" && bash -c "$1")
  fi
}

run_in_path() {
  local path="$1"
  local command="$2"
  if ((REMOTE)); then
    remote_run "cd '$path' && $command"
  else
    (cd "$path" && bash -c "$command")
  fi
}

ensure_target() {
  if ((REMOTE)); then
    remote_run "test -d '$DEST_PATH' && test -w '$DEST_PATH'" || {
      printf 'error: %s:%s is not a writable directory for this account\n' "$REMOTE_HOST" "$DEST_PATH" >&2
      printf 'Check the SSH user, path ownership and permissions first.\n' >&2
      exit 1
    }
  else
    mkdir -p "$DEST_PATH"
    [[ -w "$DEST_PATH" ]] || {
      printf 'error: %s is not writable\n' "$DEST_PATH" >&2
      exit 1
    }
  fi
}

ensure_target

# Never deploy secrets, runtime state or dependencies. The target keeps its own
# data/, .env and installed packages between releases.
EXCLUDES=(
  --exclude='.git/'
  --exclude='.freebuff/'
  --exclude='.cloud-attachments/'
  --exclude='.run/'
  --exclude='verification/'
  --include='.env.example'
  --exclude='.env'
  --exclude='.env.*'
  --exclude='data/'
  --exclude='backups/'
  --exclude='node_modules/'
  --exclude='kobabot/'
  --exclude='bot/'
  --exclude='public/uploads/'
  --exclude='*.log'
  --exclude='*.pid'
  --exclude='.DS_Store'
  --exclude='__pycache__/'
)

make_release_id() {
  local base="${RELEASE_ID_INPUT:-$(date -u +%Y%m%dT%H%M%SZ)}"
  if [[ -z "$RELEASE_ID_INPUT" ]]; then
    local sha
    sha="$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || true)"
    base="${base}-${sha:-nogit}"
  fi
  [[ "$base" =~ ^[A-Za-z0-9._-]+$ ]] || {
    printf 'error: release id may only contain letters, numbers, . _ and -\n' >&2
    exit 2
  }
  printf '%s' "$base"
}

list_releases() {
  if ((REMOTE)); then
    remote_run "if test -d '$DEST_PATH/releases'; then find '$DEST_PATH/releases' -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' | sort; fi" || true
  else
    if [[ -d "$DEST_PATH/releases" ]]; then
      find "$DEST_PATH/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort || true
    fi
  fi
}

current_release() {
  if ((REMOTE)); then
    remote_run "if test -L '$DEST_PATH/current'; then readlink '$DEST_PATH/current'; fi" 2>/dev/null | sed 's#.*/##' || true
  else
    if [[ -L "$DEST_PATH/current" ]]; then
      readlink "$DEST_PATH/current" | sed 's#.*/##'
    fi
  fi
}

checksum_release() {
  local release_path="$1"
  if ((REMOTE)); then
    remote_run "cd '$release_path' && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 -r sha256sum > SHA256SUMS && sha256sum -c --quiet SHA256SUMS"
  else
    (cd "$release_path" && find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 -r sha256sum > SHA256SUMS && sha256sum -c --quiet SHA256SUMS)
  fi
}

link_release_data() {
  local release_path="$1"
  if ((REMOTE)); then
    remote_run "mkdir -p '$DEST_PATH/data' && cd '$release_path' && ln -sfn ../../data data && if test -f '$DEST_PATH/.env'; then ln -sfn ../../.env .env; fi"
  else
    mkdir -p "$DEST_PATH/data"
    (cd "$release_path" && ln -sfn ../../data data && if [[ -f "$DEST_PATH/.env" ]]; then ln -sfn ../../.env .env; fi)
  fi
}

switch_release() {
  local release_id="$1"
  local release_path="$DEST_PATH/releases/$release_id"
  if ((REMOTE)); then
    remote_run "test -d '$release_path'" || {
      printf 'error: release %s does not exist\n' "$release_id" >&2
      exit 1
    }
  else
    [[ -d "$release_path" ]] || {
      printf 'error: release %s does not exist\n' "$release_id" >&2
      exit 1
    }
  fi
  checksum_release "$release_path"
  if ((REMOTE)); then
    remote_run "cd '$DEST_PATH' && ln -sfn 'releases/$release_id' .current.tmp && mv -Tf .current.tmp current"
  else
    (cd "$DEST_PATH" && ln -sfn "releases/$release_id" .current.tmp && mv -Tf .current.tmp current)
  fi
  printf 'Current release: %s\n' "$release_id"
}

if [[ "$MODE" == "list" ]]; then
  current="$(current_release)"
  printf 'Target:  %s\n' "$TARGET"
  printf 'Current: %s\n' "${current:-none}"
  printf 'Releases:\n'
  while IFS= read -r release; do
    [[ -n "$release" ]] || continue
    marker=" "
    [[ "$release" == "$current" ]] && marker="*"
    printf '  %s %s\n' "$marker" "$release"
  done < <(list_releases)
  if [[ -z "$(list_releases)" ]]; then printf '  (none)\n'; fi
  exit 0
fi

if [[ "$MODE" == "rollback" ]]; then
  mapfile -t releases < <(list_releases)
  ((${#releases[@]})) || {
    printf 'error: no releases found under %s/releases\n' "$DEST_PATH" >&2
    exit 1
  }
  current="$(current_release)"
  target_release="$ROLLBACK_ID"
  if [[ -z "$target_release" ]]; then
    for i in "${!releases[@]}"; do
      if [[ "${releases[$i]}" == "$current" ]]; then
        if ((i == 0)); then
          printf 'error: %s is already the oldest release; there is nothing to roll back to\n' "$current" >&2
          exit 1
        fi
        target_release="${releases[$((i - 1))]}"
        break
      fi
    done
    if [[ -z "$target_release" ]]; then
      target_release="${releases[-1]}"
    fi
  fi
  if [[ ! " ${releases[*]} " == *" $target_release "* ]]; then
    printf 'error: release %s does not exist\n' "$target_release" >&2
    exit 1
  fi
  printf 'Target:  %s\n' "$TARGET"
  printf 'Rollback: %s -> %s\n' "${current:-none}" "$target_release"
  if (( ! APPLY )); then
    printf 'Dry run complete. Re-run with --apply to switch releases.\n'
    exit 0
  fi
  switch_release "$target_release"
else
  RELEASE_ID=""
  RSYNC_DEST="$TARGET"
  RELEASE_PATH=""
  if [[ "$MODE" == "release" ]]; then
    RELEASE_ID="$(make_release_id)"
    RELEASE_PATH="$DEST_PATH/releases/$RELEASE_ID"
    if ((REMOTE)); then
      RSYNC_DEST="$REMOTE_HOST:$RELEASE_PATH/"
      if ((APPLY)); then remote_run "mkdir -p '$RELEASE_PATH'"; fi
    else
      RSYNC_DEST="$RELEASE_PATH/"
      if ((APPLY)); then mkdir -p "$RELEASE_PATH"; fi
    fi
  fi

  RSYNC=(rsync --recursive --links --perms --times --compress --human-readable --itemize-changes "${EXCLUDES[@]}" "$ROOT_DIR/" "$RSYNC_DEST")

  printf 'Target: %s\n' "$TARGET"
  printf 'Mode:   %s\n' "$( ((APPLY)) && printf 'apply' || printf 'dry run' )"
  [[ -n "$RELEASE_ID" ]] && printf 'Release: %s\n' "$RELEASE_ID"
  printf 'Data, backups, .env files and node_modules are excluded.\n\n'

  if (( ! APPLY )); then
    "${RSYNC[@]}" --dry-run
    if [[ -n "$RELEASE_ID" ]]; then
      printf '\nDry run complete. Re-run with --apply to publish %s and switch current.\n' "$RELEASE_ID"
    else
      printf '\nDry run complete. Re-run with --apply to copy these files.\n'
    fi
    exit 0
  fi

  "${RSYNC[@]}"

  if [[ -n "$RELEASE_ID" ]]; then
    link_release_data "$RELEASE_PATH"
    checksum_release "$RELEASE_PATH"
    switch_release "$RELEASE_ID"
  fi
fi

if [[ -n "$RESTART_CMD" ]]; then
  printf '\nRestarting: %s\n' "$RESTART_CMD"
  if [[ "$MODE" == "release" || "$MODE" == "rollback" ]]; then
    run_in_path "$DEST_PATH/current" "$RESTART_CMD"
  else
    run_in_path "$DEST_PATH" "$RESTART_CMD"
  fi
fi

if [[ -n "$HEALTH_URL" ]]; then
  printf '\nWaiting for %s\n' "$HEALTH_URL"
  healthy=0
  code=""
  for attempt in $(seq 1 15); do
    code="$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$HEALTH_URL" 2>/dev/null || true)"
    if [[ "$code" == "200" ]]; then
      healthy=1
      break
    fi
    sleep 2
  done
  if (( ! healthy )); then
    printf 'error: health check did not return 200 (last status %s)\n' "${code:-000}" >&2
    exit 1
  fi
  printf 'Health check passed.\n'
fi

printf '\nDeployed %s to %s\n' "$ROOT_DIR" "$TARGET"
