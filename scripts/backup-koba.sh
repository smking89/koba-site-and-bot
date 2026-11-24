#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$ROOT_DIR/data"
BACKUP_DIR="${KOBA_BACKUP_DIR:-$ROOT_DIR/backups}"
RETENTION_DAYS="${KOBA_BACKUP_RETENTION_DAYS:-14}"
OFFSITE_RCLONE="${KOBA_BACKUP_RCLONE_REMOTE:-}"
OFFSITE_RSYNC="${KOBA_BACKUP_RSYNC_TARGET:-}"
OFFSITE_GPG_RECIPIENT="${KOBA_BACKUP_GPG_RECIPIENT:-}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

# shellcheck source=alert-lib.sh
. "$ROOT_DIR/scripts/alert-lib.sh"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

if command -v flock >/dev/null 2>&1; then
  exec 9>"$BACKUP_DIR/.lock"
  flock -n 9 || exit 0
fi

[[ -f "$DATA_DIR/db.json" ]] || {
  printf 'error: %s/db.json is missing\n' "$DATA_DIR" >&2
  koba_alert "backup-failed" "error" "KOBA backup could not find $DATA_DIR/db.json."
  exit 1
}

stage="$(mktemp -d "$BACKUP_DIR/.stage.XXXXXX")"
archive="$BACKUP_DIR/koba-backup-$STAMP.tar.gz"
checksum="$archive.sha256"
tmp_archive="$BACKUP_DIR/.koba-backup-$STAMP.tar.gz.tmp"
tmp_checksum="$BACKUP_DIR/.koba-backup-$STAMP.tar.gz.sha256.tmp"
offsite_stage=""
cleanup() {
  rm -rf "$stage"
  rm -f "$tmp_archive" "$tmp_checksum"
  [[ -z "$offsite_stage" ]] || rm -rf "$offsite_stage"
}
trap cleanup EXIT
trap 'koba_alert "backup-failed" "error" "KOBA local backup failed at line $LINENO."' ERR

# Copy the JSON database, then verify it parses. The dashboard writes this file
# while running, so retry a few times if a read lands during a partial write.
valid=0
for _attempt in 1 2 3 4 5; do
  cp -- "$DATA_DIR/db.json" "$stage/db.json"
  if node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$stage/db.json" >/dev/null 2>&1; then
    valid=1
    break
  fi
  sleep 0.25
done
if [[ "$valid" != "1" ]]; then
  printf 'error: could not read a consistent db.json snapshot\n' >&2
  koba_alert "backup-failed" "error" "KOBA backup could not read a consistent db.json snapshot."
  exit 1
fi

if [[ -d "$DATA_DIR/uploads" ]]; then
  mkdir -p "$stage/uploads"
  cp -a -- "$DATA_DIR/uploads/." "$stage/uploads/"
fi

printf 'KOBA backup\ncreated: %s\nsource: %s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$ROOT_DIR" >"$stage/BACKUP_INFO.txt"

tar -czf "$tmp_archive" -C "$stage" .
chmod 600 "$tmp_archive"
mv -- "$tmp_archive" "$archive"

# A checksum travels with the archive so an offsite copy can be verified
# independently of the backup host.
(cd "$BACKUP_DIR" && sha256sum "$(basename -- "$archive")") >"$tmp_checksum"
chmod 600 "$tmp_checksum"
mv -- "$tmp_checksum" "$checksum"

offsite_file="$archive"
offsite_checksum="$checksum"
if [[ -n "$OFFSITE_GPG_RECIPIENT" ]]; then
  command -v gpg >/dev/null 2>&1 || {
    koba_alert "backup-encryption" "error" "KOBA_BACKUP_GPG_RECIPIENT is set but gpg is not installed."
    printf 'error: gpg is required for KOBA_BACKUP_GPG_RECIPIENT\n' >&2
    exit 1
  }
  offsite_stage=$(mktemp -d "$BACKUP_DIR/.offsite.XXXXXX")
  offsite_file="$offsite_stage/$(basename -- "$archive").gpg"
  offsite_checksum="$offsite_file.sha256"
  gpg --batch --yes --trust-model always --recipient "$OFFSITE_GPG_RECIPIENT" \
    --output "$offsite_file" --encrypt "$archive"
  (cd "$offsite_stage" && sha256sum "$(basename -- "$offsite_file")") >"$offsite_checksum"
fi

if [[ -n "$OFFSITE_RCLONE" && -n "$OFFSITE_RSYNC" ]]; then
  koba_alert "backup-config" "error" "Set only one of KOBA_BACKUP_RCLONE_REMOTE and KOBA_BACKUP_RSYNC_TARGET."
  printf 'error: set only one offsite backup target\n' >&2
  exit 1
fi

if [[ -n "$OFFSITE_RCLONE" ]]; then
  command -v rclone >/dev/null 2>&1 || {
    koba_alert "backup-offsite" "error" "rclone is configured but not installed; local archive was kept."
    printf 'error: rclone is required for KOBA_BACKUP_RCLONE_REMOTE\n' >&2
    exit 1
  }
  remote_dir="${OFFSITE_RCLONE%/}"
  if ! rclone copyto --checksum "$offsite_file" "$remote_dir/$(basename -- "$offsite_file")" \
    || ! rclone copyto --checksum "$offsite_checksum" "$remote_dir/$(basename -- "$offsite_checksum")"; then
    koba_alert "backup-offsite" "error" "rclone offsite copy failed; the local archive is intact."
    printf 'error: offsite rclone copy failed\n' >&2
    exit 1
  fi
elif [[ -n "$OFFSITE_RSYNC" ]]; then
  command -v rsync >/dev/null 2>&1 || {
    koba_alert "backup-offsite" "error" "rsync is configured but not installed; local archive was kept."
    printf 'error: rsync is required for KOBA_BACKUP_RSYNC_TARGET\n' >&2
    exit 1
  }
  target="${OFFSITE_RSYNC%/}/"
  if ! rsync -a -- "$offsite_file" "$offsite_checksum" "$target"; then
    koba_alert "backup-offsite" "error" "rsync offsite copy failed; the local archive is intact."
    printf 'error: offsite rsync copy failed\n' >&2
    exit 1
  fi
fi

# Keep a rolling window. The current archive is new and will not match the age
# cutoff until it has aged past the retention period.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'koba-backup-*.tar.gz*' -mtime +"$RETENTION_DAYS" -delete
printf 'Backup written: %s (%s bytes)\n' "$archive" "$(stat -c %s "$archive")"
printf 'Checksum: %s\n' "$checksum"
if [[ -n "$OFFSITE_RCLONE" || -n "$OFFSITE_RSYNC" ]]; then
  printf 'Offsite copy: %s -> %s (%s)\n' "$offsite_file" "${OFFSITE_RCLONE:-$OFFSITE_RSYNC}" "$([[ -n "$OFFSITE_RCLONE" ]] && printf 'rclone' || printf 'rsync')"
fi
