#!/bin/sh
# Daily database backups. Runs inside the "backup" service of docker-compose.prod.yml
# (the "backup" image in deploy/Dockerfile: postgres:16 tools plus curl, so pg_dump matches the server).
#
#   backup.sh loop   # back up every day at BACKUP_HOUR (Dubai time by default), forever
#   backup.sh once   # one backup now, then exit
#
# Each backup is a compressed custom-format dump in /backups, named realestate-YYYY-MM-DD-HHMM.dump,
# plus uploads-YYYY-MM-DD-HHMM.tar.gz of the uploaded photos and files when they are kept on this server.
# Backups older than BACKUP_KEEP_DAYS (default 14) are deleted. If BACKUP_COPY_CMD is set, it is run
# with the new file's path as $1, to copy it somewhere off this server (for example with rclone or aws s3 cp).
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-3}"
export TZ="${TZ:-Asia/Dubai}"

log() { echo "{\"time\":\"$(date -u +%FT%TZ)\",\"service\":\"backup\",\"msg\":\"$*\"}"; }

alert() {
  # Same webhook the apps use; a plain {"text": ...} body works for Slack, Discord (use /slack) and most chat tools.
  [ -n "${ALERT_WEBHOOK_URL:-}" ] || return 0
  msg=$(echo "$1" | sed 's/["\\]/ /g')
  body=$(printf '{"text":"[backup] %s","content":"[backup] %s"}' "$msg" "$msg")
  curl -fsS -m 10 -o /dev/null -H 'content-type: application/json' -d "$body" "$ALERT_WEBHOOK_URL" || true
}

backup_once() {
  mkdir -p "$BACKUP_DIR"
  file="$BACKUP_DIR/realestate-$(date +%Y-%m-%d-%H%M).dump"
  tmp="$file.partial"
  if ! pg_dump --format=custom --compress=6 --no-owner --file="$tmp" "$DATABASE_URL"; then
    rm -f "$tmp"
    log "backup FAILED"
    alert "Database backup failed on $(hostname)."
    return 1
  fi
  # A dump that pg_restore can't read is not a backup.
  if ! pg_restore --list "$tmp" > /dev/null; then
    rm -f "$tmp"
    log "backup unreadable"
    alert "Database backup was unreadable on $(hostname)."
    return 1
  fi
  mv "$tmp" "$file"
  log "backup ok $(basename "$file") $(du -h "$file" | cut -f1)"
  if [ -n "${BACKUP_COPY_CMD:-}" ]; then
    if ! sh -c "$BACKUP_COPY_CMD" copy "$file"; then
      log "off-site copy FAILED"
      alert "Database backup was made but the off-site copy failed on $(hostname)."
    fi
  fi
  # Uploaded photos and files kept on this server (STORAGE_DRIVER=local) are saved alongside.
  if [ -d "${UPLOADS_DIR:-/uploads}" ] && [ -n "$(ls -A "${UPLOADS_DIR:-/uploads}" 2>/dev/null)" ]; then
    media="$BACKUP_DIR/uploads-$(date +%Y-%m-%d-%H%M).tar.gz"
    if tar -czf "$media.partial" -C "${UPLOADS_DIR:-/uploads}" . && mv "$media.partial" "$media"; then
      log "uploads ok $(basename "$media") $(du -h "$media" | cut -f1)"
      [ -z "${BACKUP_COPY_CMD:-}" ] || sh -c "$BACKUP_COPY_CMD" copy "$media" || alert "Uploads backup was made but the off-site copy failed on $(hostname)."
    else
      rm -f "$media.partial"
      alert "Uploads backup failed on $(hostname)."
    fi
  fi
  find "$BACKUP_DIR" \( -name 'realestate-*.dump' -o -name 'uploads-*.tar.gz' \) -type f -mtime +"$KEEP_DAYS" -delete
}

seconds_until_next_run() {
  now=$(date +%s)
  next=$(date -d "$(date +%F) $(printf %02d "$HOUR"):00" +%s 2>/dev/null || echo 0)
  [ "$next" -gt "$now" ] || next=$((next + 86400))
  echo $((next - now))
}

case "${1:-loop}" in
  once) backup_once ;;
  loop)
    log "daily backups at $HOUR:00 $TZ, keeping $KEEP_DAYS days"
    while true; do
      sleep "$(seconds_until_next_run)"
      backup_once || true
    done
    ;;
  *) echo "usage: backup.sh [once|loop]" >&2; exit 2 ;;
esac
