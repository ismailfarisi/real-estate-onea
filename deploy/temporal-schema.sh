#!/bin/sh
# Makes Temporal's two databases in our Postgres and brings their tables up to this version.
# From Temporal's own sample (samples-server, compose/scripts/setup-postgres.sh). Creating what is
# already there fails harmlessly on a second run; the update step is the one that has to succeed.
set -eu
tool() { temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" -u "$POSTGRES_USER" -p "$DB_PORT" --db "$@"; }

tool temporal create || true
tool temporal setup-schema -v 0.0 || true
tool temporal update-schema -d /etc/temporal/schema/postgresql/v12/temporal/versioned

tool temporal_visibility create || true
tool temporal_visibility setup-schema -v 0.0 || true
tool temporal_visibility update-schema -d /etc/temporal/schema/postgresql/v12/visibility/versioned
