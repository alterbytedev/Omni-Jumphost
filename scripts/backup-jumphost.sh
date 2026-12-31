#!/usr/bin/env bash
# Saves what the jump host cannot make again, and puts it back.
#
#   sudo ./scripts/backup-jumphost.sh                     one new backup
#   sudo ./scripts/backup-jumphost.sh restore <folder>    replaces the database and the saved host keys
#
# FILES=1 adds the files of people and the screen recordings. BACKUP_DIR chooses the folder, KEEP how many stay (14).
# A backup holds the settings file with VAULT_KEY: whoever has it can read every saved password. More: docs/guide/gateway.md
set -euo pipefail
umask 077

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../services/gateway" && pwd)"
ENV_FILE="${ENV_FILE:-$DIR/.env}"
KEEP="${KEEP:-14}"
if [[ -z "${BACKUP_DIR:-}" ]]; then
  if [[ $EUID -eq 0 ]]; then BACKUP_DIR=/var/backups/jumphost; else BACKUP_DIR="$HOME/jumphost-backups"; fi
fi

step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
stop() { printf '\n\033[1;31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
compose() { docker compose --env-file "$ENV_FILE" -f "$DIR/compose.yaml" "$@"; }

[[ -f "$ENV_FILE" ]] || stop "there is no settings file at $ENV_FILE."
[[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || stop "KEEP is a number from 1."

backup() {
  local target="$BACKUP_DIR/$(date -u +%Y%m%d-%H%M%S)"
  mkdir -p "$BACKUP_DIR"
  # A half one has another name, and is never taken for a backup.
  rm -rf "$target.partial"
  mkdir "$target.partial"
  step "Database"
  compose exec -T db pg_dump -U postgres --no-owner jumphost | gzip > "$target.partial/database.sql.gz"
  step "Settings and host keys"
  cp "$ENV_FILE" "$target.partial/env"
  compose exec -T gateway tar -C /data -cz . > "$target.partial/gateway-data.tar.gz"
  if [[ -n "${FILES:-}" ]]; then
    step "Files and recordings"
    compose exec -T gateway tar -C /files -cz . > "$target.partial/files.tar.gz"
    compose exec -T app tar -C /recordings -cz . > "$target.partial/recordings.tar.gz"
  fi
  mv "$target.partial" "$target"
  # Only folders that this script named, oldest first.
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '????????-??????' | sort | head -n "-$KEEP" | while IFS= read -r old; do rm -rf -- "$old"; done
  printf '\nSaved: %s\nKeep a copy on another machine.\n' "$target"
}

restore() {
  local from="$1" answer
  [[ -f "$from/database.sql.gz" && -f "$from/env" ]] || stop "'$from' is not a backup folder."
  gzip -t "$from/database.sql.gz" || stop "the database file of this backup is damaged."
  [[ "$(sed -n 's/^VAULT_KEY=//p' "$from/env")" == "$(sed -n 's/^VAULT_KEY=//p' "$ENV_FILE")" ]] ||
    stop "this backup has another VAULT_KEY. Copy $from/env to $ENV_FILE first, and run install-jumphost.sh."
  if [[ "${YES:-}" != 1 ]]; then
    read -rp "This replaces everything in the database with the backup of $(basename "$from"). Type yes: " answer
    [[ "$answer" == yes ]] || stop "nothing was changed."
  fi
  step "Stop the app and the gateway"
  compose stop app gateway
  step "Database"
  # In one transaction: a backup that cannot be read leaves the database as it was.
  { echo 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; gzip -dc "$from/database.sql.gz"; } |
    compose exec -T db psql -q -v ON_ERROR_STOP=1 --single-transaction -U postgres jumphost > /dev/null
  step "Host keys and files"
  compose run --rm --no-deps -T gateway tar -C /data -xz < "$from/gateway-data.tar.gz"
  [[ ! -f "$from/files.tar.gz" ]] || compose run --rm --no-deps -T gateway tar -C /files -xz < "$from/files.tar.gz"
  [[ ! -f "$from/recordings.tar.gz" ]] || compose run --rm --no-deps -T app tar -C /recordings -xz < "$from/recordings.tar.gz"
  step "Start"
  compose up -d app gateway
  printf '\nRestored from %s\n' "$from"
}

case "${1:-}" in
  "") backup ;;
  restore) [[ -n "${2:-}" ]] || stop "name the folder of the backup."; restore "$2" ;;
  *) stop "use: backup-jumphost.sh [restore <folder>]" ;;
esac
