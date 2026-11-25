#!/usr/bin/env bash
# Installs the dashboard files staged in ~/koba-redeploy/current and restarts
# koba-app. Must run as root: the app directory belongs to the vhost user.
set -euo pipefail

SRC="/home/haygnky/koba-redeploy/current"
DST="/var/www/vhosts/koba.games/koba-app"
ENV_FILE="/var/www/vhosts/koba.games/koba-app.env"
ENV_FRAGMENT="/home/haygnky/koba-redeploy/resend.env"
HEALTH="https://koba.games/api/health"
FILES=(server.ts seed.ts public/js/api.js public/js/views/owner.js public/landing.html)

if [ "$(id -u)" -ne 0 ]; then
  echo "error: run this as root (su -)" >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%d_%H%M%S)"
BACKUP="$DST/.deploy-backup-$STAMP"
mkdir -p "$BACKUP"
for f in "${FILES[@]}"; do
  [ -f "$SRC/$f" ] || { echo "error: missing staged file $SRC/$f" >&2; exit 1; }
  [ -f "$DST/$f" ] && cp -a "$DST/$f" "$BACKUP/${f//\//__}"
done
echo "backup: $BACKUP"

for f in "${FILES[@]}"; do
  install -o koba.games_vh2hhosqncr -g psaserv -m 644 "$SRC/$f" "$DST/$f"
  echo "installed $f"
done

# The live environment predates the Resend keys, so the inbound webhook answers
# 503 and Resend keeps retrying. Add only the keys that are absent; existing
# values are never replaced. File names are printed, values never are.
if [ -f "$ENV_FRAGMENT" ]; then
  cp -a "$ENV_FILE" "$BACKUP/koba-app.env"
  env_owner="$(stat -c '%U:%G' "$ENV_FILE")"
  env_mode="$(stat -c '%a' "$ENV_FILE")"
  added=()
  if [ -s "$ENV_FILE" ] && [ "$(tail -c1 "$ENV_FILE" | wc -l)" -eq 0 ]; then
    printf '\n' >> "$ENV_FILE"
  fi
  while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    [ -n "$key" ] || continue
    if grep -q "^$key=" "$ENV_FILE"; then
      echo "env: $key already set, left unchanged"
    else
      printf '%s\n' "$line" >> "$ENV_FILE"
      added+=("$key")
    fi
  done < "$ENV_FRAGMENT"
  chown "$env_owner" "$ENV_FILE"
  chmod "$env_mode" "$ENV_FILE"
  if [ "${#added[@]}" -gt 0 ]; then
    echo "env: added ${added[*]} to koba-app.env"
  else
    echo "env: no keys added"
  fi
  rm -f "$ENV_FRAGMENT"
else
  echo "env: no staged Resend keys; using the current environment"
fi

systemctl restart koba-app
for _ in $(seq 1 20); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$HEALTH" || true)"
  if [ "$code" = "200" ]; then
    echo "koba-app healthy"
    exit 0
  fi
  sleep 1
done

echo "koba-app did not answer 200; inspect: journalctl -u koba-app -n 50 --no-pager" >&2
exit 1
