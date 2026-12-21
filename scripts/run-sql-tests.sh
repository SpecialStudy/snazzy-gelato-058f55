#!/usr/bin/env bash
# Apply the Supabase-compatible bootstrap + all migrations + SQL/RLS tests
# against a DISPOSABLE PostgreSQL 17 database.
#
# Required environment:
#   DATABASE_URL  postgresql://postgres:postgres@localhost:5432/androdex_test
#   psql          PostgreSQL 17 client on PATH
#
# NEVER point DATABASE_URL at production or any shared Supabase project: the
# bootstrap file recreates auth.uid()/storage tables and the tests mutate data
# inside a rolled-back transaction.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point at a disposable PostgreSQL 17 database}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Hosted Supabase exposes extension types (citext) through the extensions
# schema on the search_path; replicate that for every psql session.
export PGOPTIONS="${PGOPTIONS:-} -c search_path=public,extensions"

run_sql() {
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f "$1"
}

echo "[sql-tests] bootstrap Supabase-compatible roles/schemas"
run_sql "$ROOT/supabase/tests/bootstrap.sql"

echo "[sql-tests] applying migrations"
for file in "$ROOT"/supabase/migrations/*.sql; do
  echo "  - $(basename "$file")"
  run_sql "$file"
done

echo "[sql-tests] running RLS/authorization suite"
run_sql "$ROOT/supabase/tests/rls.test.sql"

echo "[sql-tests] PASS"
