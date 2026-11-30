#!/usr/bin/env bash
set -euo pipefail
PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}"
FINANCE_TEST_DIR="$(mktemp -d /tmp/atlas-finance-db.XXXXXX)"
FINANCE_TEST_PORT="${FINANCE_TEST_PORT:-25440}"
cleanup() { "$PG_BIN/pg_ctl" -D "$FINANCE_TEST_DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$FINANCE_TEST_DIR"; }
trap cleanup EXIT
"$PG_BIN/initdb" -D "$FINANCE_TEST_DIR/data" -A trust >"$FINANCE_TEST_DIR/init.log"
"$PG_BIN/pg_ctl" -D "$FINANCE_TEST_DIR/data" -l "$FINANCE_TEST_DIR/server.log" -o "-p $FINANCE_TEST_PORT -k $FINANCE_TEST_DIR" start >/dev/null
"$PG_BIN/psql" -h "$FINANCE_TEST_DIR" -p "$FINANCE_TEST_PORT" -d postgres -v ON_ERROR_STOP=1 \
 -f tests/fixtures/finance-report-schema.sql \
 -f supabase/migrations/20261130062352_finance_reporting.sql \
 -f tests/finance-report-db.sql
