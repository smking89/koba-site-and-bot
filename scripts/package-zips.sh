#!/usr/bin/env bash
# Builds the KOBA distribution archives:
#   KOBAbot.zip   - the Discord bot (kobabot/ without node_modules, data, secrets)
#   KOBA-Site.zip - the dashboard (project root without bots, backups, secrets)
#
# Usage: scripts/package-zips.sh [output-directory]
# Default output: ~/Desktop/koba zips
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${1:-$HOME/Desktop/koba zips}"

case "$OUT_DIR" in
  /*) ;;
  *) OUT_DIR="$PWD/$OUT_DIR" ;;
esac

for command in rsync zip unzip sha256sum; do
  command -v "$command" >/dev/null 2>&1 || {
    echo "packaging requires the '$command' command" >&2
    exit 1
  }
done

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/out" "$OUT_DIR"

forbidden='(^|/)node_modules/|(^|/)\.git/|(^|/)\.env$|(^|/)\.env\.(local|development|production|test)$|(^|/)\.db(-wal|-shm)?$|\.db(-wal|-shm)?$|\.log$'

validate() {
  local archive="$1" root="$2"
  shift 2
  local entries count

  [[ -s "$archive" ]] || { echo "validation failed: $archive is empty" >&2; return 1; }
  unzip -t "$archive" >/dev/null || { echo "validation failed: $archive is corrupt" >&2; return 1; }

  entries="$(unzip -Z1 "$archive")"
  for path in "$@"; do
    grep -Fqx "$root/$path" <<<"$entries" || { echo "validation failed: $archive is missing $root/$path" >&2; return 1; }
  done
  if grep -Eq "$forbidden" <<<"$entries"; then
    echo "validation failed: $archive contains a secret or runtime entry" >&2
    grep -Eq "$forbidden" <<<"$entries" >&2
    return 1
  fi

  count="$(wc -l <<<"$entries" | tr -d ' ')"
  printf 'Validated %s (%s entries, %s)\n' "$(basename "$archive")" "$count" "$(du -h "$archive" | cut -f1)"
}

echo "Staging KOBAbot/"
rsync -a "$ROOT/kobabot/" "$STAGE/KOBAbot/" \
  --exclude 'node_modules/' --exclude '/data/' --exclude '.git/' \
  --exclude '.env' --exclude '.env.local' --exclude '.env.development' --exclude '.env.production' --exclude '.env.test' \
  --exclude '*.zip' --exclude '*.db' --exclude '*.db-wal' --exclude '*.db-shm' --exclude '*.log' \
  --exclude 'logs/' --exclude 'tmp/'

echo "Staging KOBA-Site/"
rsync -a "$ROOT/" "$STAGE/KOBA-Site/" \
  --exclude 'node_modules/' --exclude '.git/' --exclude '.freebuff/' --exclude '.cloud-attachments/' --exclude '.run/' \
  --exclude '/kobabot/' --exclude '/bot/' --exclude '/backups/' --exclude '/verification/' --exclude '/data/' \
  --exclude '.env' --exclude '.env.local' --exclude '.env.development' --exclude '.env.production' --exclude '.env.test' \
  --exclude '*.zip' --exclude '*.log'
# The demo database is the one runtime file worth shipping; accounts and uploads
# never are.
mkdir -p "$STAGE/KOBA-Site/data"
[[ -f "$ROOT/data/db.json" ]] && cp "$ROOT/data/db.json" "$STAGE/KOBA-Site/data/db.json"

(cd "$STAGE" && zip -r -q out/KOBAbot.zip KOBAbot && zip -r -q out/KOBA-Site.zip KOBA-Site)

validate "$STAGE/out/KOBAbot.zip" KOBAbot package.json README.md src/index.js
validate "$STAGE/out/KOBA-Site.zip" KOBA-Site package.json README.md server.ts seed.ts public/index.html public/js/app.js public/js/views/entities.js

for name in KOBAbot KOBA-Site; do
  cp "$STAGE/out/$name.zip" "$OUT_DIR/.$name.zip.tmp"
  mv -f "$OUT_DIR/.$name.zip.tmp" "$OUT_DIR/$name.zip"
done

echo
sha256sum "$OUT_DIR/KOBAbot.zip" "$OUT_DIR/KOBA-Site.zip"
printf 'Packaged into %s\n' "$OUT_DIR"
