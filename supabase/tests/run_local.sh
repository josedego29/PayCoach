#!/usr/bin/env bash
# Corre la migración y las pruebas de RLS contra un PostgreSQL 16 local, en una base nueva.
# Uso: PGHOST=/ruta/al/socket PGPORT=5499 supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=flexivo_rls_test
psql -U postgres -d postgres -qc "drop database if exists $DB" -c "create database $DB"
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f supabase/tests/00_local_shim.sql
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261226000001_init.sql
psql -U postgres -d "$DB" -q -v ON_ERROR_STOP=1 -t -f supabase/tests/10_rls_test.sql 2>&1 \
  | sed 's/^psql:[^ ]* NOTICE:  //' | grep -E '^(PASS|FAIL|ERROR| FIN)|ERROR:|FAIL:' || true
