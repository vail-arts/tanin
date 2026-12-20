#!/usr/bin/env bash
# Applies supabase/migrations/*.sql to a throwaway local PostgreSQL (16 recommended) with a stub of Supabase auth,
# then runs supabase/tests/rls_test.sql. Needs the PostgreSQL server binaries (initdb, pg_ctl) on this machine.
# Usage: scripts/verify-migration.sh   (PG_BIN=/usr/lib/postgresql/16/bin by default)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
WORK="$(mktemp -d)"
PORT="${PG_PORT:-54329}"
RUN=()
if [ "$(id -u)" = "0" ]; then
  # initdb refuses to run as root: use an unprivileged account.
  USERNAME="${PG_RUN_AS:-$(getent passwd 1000 | cut -d: -f1)}"
  chown "$USERNAME" "$WORK"
  RUN=(runuser -u "$USERNAME" --)
fi
cleanup() { "${RUN[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
"${RUN[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" start >/dev/null
PSQL=("${RUN[@]}" "$PG_BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f "$ROOT/supabase/tests/stub_auth.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
echo "Migration applied."
OUT="$("${PSQL[@]}" -f "$ROOT/supabase/tests/rls_test.sql" 2>&1)"
echo "$OUT" | sed -n 's/^psql:.*NOTICE:  //p'
PASS=$(echo "$OUT" | grep -c "NOTICE:  PASS" || true)
FAIL=$(echo "$OUT" | grep -c "NOTICE:  FAIL" || true)
echo "SQL checks: $PASS passed, $FAIL failed"
[ "$FAIL" = "0" ] && [ "$PASS" -gt 0 ]
