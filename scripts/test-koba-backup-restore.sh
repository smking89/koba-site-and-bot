#!/usr/bin/env bash
set -euo pipefail

# Rehearse a restore without touching the live data directory. The archive is
# extracted into a private temporary directory, its database is parsed, and its
# uploads are counted. The live database is compared only to report whether the
# snapshot matches the current state; it is never overwritten.
#
# Usage: scripts/test-koba-backup-restore.sh [archive.tar.gz]

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${KOBA_BACKUP_DIR:-$ROOT_DIR/backups}"
ARCHIVE="${1:-}"

if [[ -z "$ARCHIVE" ]]; then
  ARCHIVE="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'koba-backup-*.tar.gz' -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 1 | cut -d' ' -f2-)"
fi

[[ -n "$ARCHIVE" && -f "$ARCHIVE" ]] || {
  printf 'error: no backup archive found in %s\n' "$BACKUP_DIR" >&2
  exit 1
}

if [[ -f "$ARCHIVE.sha256" ]]; then
  (cd "$(dirname -- "$ARCHIVE")" && sha256sum -c "$(basename -- "$ARCHIVE").sha256") || {
    printf 'error: backup checksum does not match %s\n' "$ARCHIVE" >&2
    exit 1
  }
else
  printf 'warning: no checksum beside %s (older backup)\n' "$ARCHIVE" >&2
fi

command -v node >/dev/null 2>&1 || {
  printf 'error: node is required to validate the restored database\n' >&2
  exit 1
}

tmp="$(mktemp -d "${TMPDIR:-/tmp}/koba-restore-test.XXXXXX")"
cleanup() { rm -rf "$tmp"; }
trap cleanup EXIT
umask 077

# The archive is made by this project, but reject absolute and parent-traversal
# entries before extracting it so a damaged archive cannot write outside $tmp.
if tar -tzf "$ARCHIVE" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
  printf 'error: archive contains an unsafe path\n' >&2
  exit 1
fi

tar --no-same-owner --no-same-permissions -xzf "$ARCHIVE" -C "$tmp"

[[ -f "$tmp/db.json" ]] || {
  printf 'error: restored archive has no db.json\n' >&2
  exit 1
}
node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$tmp/db.json"
[[ -d "$tmp/uploads" ]] || {
  printf 'error: restored archive has no uploads directory\n' >&2
  exit 1
}

upload_count=$(find "$tmp/uploads" -type f | wc -l | tr -d ' ')
db_bytes=$(stat -c '%s' "$tmp/db.json")

printf 'Archive: %s\n' "$ARCHIVE"
printf 'Restored database: %s bytes, valid JSON\n' "$db_bytes"
printf 'Restored upload files: %s\n' "$upload_count"
printf 'Extraction target: temporary directory only (live data untouched)\n'

if [[ -f "$ROOT_DIR/data/db.json" ]]; then
  if cmp -s "$tmp/db.json" "$ROOT_DIR/data/db.json"; then
    printf 'Snapshot comparison: database matches live data\n'
  else
    printf 'Snapshot comparison: database differs from live data (valid snapshot; writes occurred since backup)\n'
  fi
fi

printf 'RESULT: PASS\n'
