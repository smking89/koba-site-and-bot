#!/usr/bin/env bash
# Interactively set dashboard and KOBAbot environment values, including the
# Stripe price IDs that checkout needs. Input is masked for secrets, values are
# never echoed back, and each key is replaced in place (mode 600).
#
#   npm run env:setup
#   ENV_FILE=/srv/koba/.env BOT_ENV_FILE=/srv/kobabot/.env ./scripts/set-env.sh
#
# Blank input keeps the current value, so the script is safe to rerun.
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
BOT_ENV_FILE="${BOT_ENV_FILE:-$ROOT_DIR/kobabot/.env}"

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  printf 'Usage: %s [--help]\n\nPrompts for Stripe, Xbox and Discord values, writes %s and %s,\nwith mode 600, then runs the env preflight. Blank keeps the current value.\n' \
    "$(basename "$0")" "$ENV_FILE" "$BOT_ENV_FILE"
  exit 0
fi

if [[ ! -t 0 ]]; then
  printf 'error: run this from a terminal; it needs to prompt without echoing\n' >&2
  exit 1
fi

umask 077

has_key() {
  grep -qE "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=" "$2" 2>/dev/null
}

set_kv() {
  local key="$1" val="$2" file="$3"
  mkdir -p -- "$(dirname -- "$file")"
  touch -- "$file"
  # Replace the key wherever it appears (plain, indented or `export KEY=`),
  # keep the export prefix and drop any duplicate definitions of the same key.
  KEY="$key" VALUE="$val" awk '
    BEGIN { k = ENVIRON["KEY"]; v = ENVIRON["VALUE"] }
    {
      line = $0
      sub(/^[[:space:]]+/, "", line)
      prefix = ""
      if (line ~ /^export[[:space:]]+/) {
        prefix = "export "
        sub(/^export[[:space:]]+/, "", line)
      }
      eq = index(line, "=")
      if (eq > 0) {
        name = substr(line, 1, eq - 1)
        sub(/[[:space:]]+$/, "", name)
        if (name == k) {
          if (!found) {
            print prefix k "=" v
            found = 1
          }
          next
        }
      }
      print $0
    }
    END { if (!found) print k "=" v }
  ' "$file" >"$file.tmp"
  mv -- "$file.tmp" "$file"
  chmod 600 -- "$file"
}

# ask KEY LABEL FILE secret|plain PATTERN HINT
ask() {
  local key="$1" label="$2" file="$3" secret="$4" pattern="$5" hint="$6"
  local current="not set" val=""
  if [[ -f "$file" ]] && has_key "$key" "$file"; then current="set"; fi
  while true; do
    if [[ "$secret" == "secret" ]]; then
      printf '%s [%s, Enter keeps]: ' "$label" "$current" >&2
      IFS= read -rs val
      printf '\n' >&2
    else
      printf '%s [%s, Enter keeps]: ' "$label" "$current" >&2
      IFS= read -r val
    fi
    if [[ -z "$val" ]]; then
      printf '  kept %s\n' "$key"
      return 0
    fi
    if [[ -n "$pattern" && ! "$val" =~ $pattern ]]; then
      printf '  %s\n' "$hint" >&2
      continue
    fi
    set_kv "$key" "$val" "$file"
    printf '  saved %s\n' "$key"
    return 0
  done
}

printf '\nKOBA env setup\n  dashboard: %s\n  KOBAbot:   %s\n\n' "$ENV_FILE" "$BOT_ENV_FILE"
printf 'Values are masked and never printed. Blank keeps the current value.\n\n'

printf 'Stripe (price IDs are the recurring price_… IDs, not product IDs)\n'
ask STRIPE_SECRET_KEY "Stripe secret key" "$ENV_FILE" secret '^(sk|rk)_(live|test)_[A-Za-z0-9_]+$' "Use sk_live_… or rk_live_…"
ask STRIPE_WEBHOOK_SECRET "Stripe webhook signing secret" "$ENV_FILE" secret '^whsec_[A-Za-z0-9+/=_-]{8,}$' "Use the whsec_… signing secret for /api/stripe/webhook"
ask STRIPE_PRICE_PRO "Stripe Pro monthly price ID" "$ENV_FILE" plain '^price_[A-Za-z0-9_]{6,}$' "Use the price_… ID of the recurring monthly Pro price"
ask STRIPE_PRICE_MAX "Stripe Max monthly price ID" "$ENV_FILE" plain '^price_[A-Za-z0-9_]{6,}$' "Use the price_… ID of the recurring monthly Max price"
ask STRIPE_PRICE_PRO_ANNUAL "Stripe Pro yearly price ID (optional)" "$ENV_FILE" plain '^price_[A-Za-z0-9_]{6,}$' "Use the price_… ID of the recurring yearly Pro price"
ask STRIPE_PRICE_MAX_ANNUAL "Stripe Max yearly price ID (optional)" "$ENV_FILE" plain '^price_[A-Za-z0-9_]{6,}$' "Use the price_… ID of the recurring yearly Max price"

printf '\nResend inbound email\n'
printf 'Create a Webhooks endpoint for email.received at <APP_ORIGIN>/api/email/inbound first.\n'
ask RESEND_WEBHOOK_SECRET "Resend webhook signing secret" "$ENV_FILE" secret '^whsec_[A-Za-z0-9+/=_-]{8,}$' "Copy the whsec_… signing secret from the webhook details"

printf '\nDiscord sign-in (set both or neither; Discord developer portal > OAuth2)\n'
ask DISCORD_CLIENT_ID "Discord application ID" "$ENV_FILE" plain '^[0-9]{17,20}$' "Use the numeric Application ID"
ask DISCORD_CLIENT_SECRET "Discord client secret" "$ENV_FILE" secret '' ""

printf '\nXbox sign-in (set both or neither)\n'
ask XBOX_CLIENT_ID "Xbox client ID" "$ENV_FILE" plain '' ""
ask XBOX_CLIENT_SECRET "Xbox client secret" "$ENV_FILE" secret '' ""

printf '\nKOBAbot\n'
ask DISCORD_TOKEN "Discord bot token" "$BOT_ENV_FILE" secret '' ""

printf '\nRunning env preflight…\n'
if command -v node >/dev/null 2>&1; then
  if ! node "$ROOT_DIR/scripts/env-preflight.mjs" --env "$ENV_FILE" --bot-env "$BOT_ENV_FILE"; then
    printf '\nValues were saved, but the preflight found blockers above. Fix them, then rerun npm run env:check.\n' >&2
    exit 1
  fi
else
  printf 'node is not available here; run npm run env:check on the dashboard host.\n'
fi

printf '\nNext:\n'
printf '  npm run bot:health -- --env %s     # validates the token without printing it\n' "$BOT_ENV_FILE"
printf '  systemctl --user restart koba-app.service\n'
printf '  systemctl --user restart koba-bot.service  # only where the bot runs\n'
