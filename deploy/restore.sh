#!/bin/sh
# Restores a backup made by backup.sh into the database in DATABASE_URL.
#
#   docker compose -f deploy/docker-compose.prod.yml run --rm backup restore.sh /backups/realestate-2026-12-12-0300.dump
#
# Stop the api, web and admin services first so nobody writes while it runs. It replaces the
# tables that are in the dump (--clean), so restore into a fresh database when you only want to look.
set -eu
file="${1:?usage: restore.sh /backups/<file>.dump}"
[ -f "$file" ] || { echo "No such backup: $file" >&2; exit 1; }
pg_restore --list "$file" > /dev/null
pg_restore --clean --if-exists --no-owner --single-transaction --exit-on-error --dbname="$DATABASE_URL" "$file"
echo "Restored $file"
