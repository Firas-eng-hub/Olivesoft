#!/usr/bin/env bash
# Disposable local PostgreSQL cluster only (no shared volume, port or production access):
# migrations 006-021, then the assertions for discovery, matching and lead proposals.
# PG_BIN selects local PostgreSQL 16+ binaries; otherwise use disposable Docker.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Prefer an explicitly selected local PostgreSQL; otherwise use an isolated Docker container.
# Never consume ambient PGHOST/PGDATABASE or OLIVESOFT_DB_* credentials.
PG="${PG_BIN:-}"
if [[ -n "$PG" && -x "$PG/initdb" ]]; then
  dir=$(mktemp -d); port=${PG_PORT:-55421}
  trap '"$PG/pg_ctl" -D "$dir" stop -m fast >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
  "$PG/initdb" -D "$dir" -U postgres -A trust -E UTF8 >/dev/null
  "$PG/pg_ctl" -D "$dir" -o "-p $port -h 127.0.0.1" -l "$dir/log" start >/dev/null
  q(){ "$PG/psql" -h 127.0.0.1 -p "$port" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
else
  db_test_container="olivesoft-part1-test-$$"
  docker_local(){ docker --host=unix:///var/run/docker.sock "$@"; }
  trap 'docker_local rm -fv "$db_test_container" >/dev/null 2>&1 || true' EXIT
  docker_local run --pull=never --detach --rm --network none --name "$db_test_container" \
    --label olivesoft.disposable=true -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
  for attempt in {1..30}; do
    if docker_local exec "$db_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker_local exec "$db_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null
  q(){
    # -f paths belong to this checkout, not to the disposable container.
    if [[ "${1:-}" == '-f' ]]; then
      docker_local exec -i "$db_test_container" psql -h 127.0.0.1 -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 < "$2"
    else
      docker_local exec -i "$db_test_container" psql -h 127.0.0.1 -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"
    fi
  }
fi
# Supabase resolves pgcrypto through the extensions schema on the default search path.
q -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; ALTER DATABASE postgres SET search_path = public, extensions;"
run(){ for sql in "$@"; do echo "== $sql"; out=$(q -f "$sql" 2>&1) || { echo "$out"; echo "FAILED at $sql"; exit 1; }; grep -v '^$' <<<"$out" || true; done; }
run db/tests/006_base_fixture.sql db/migrations/006_pipeline_jobs.sql db/migrations/007_opportunities.sql \
  db/migrations/015_require_opportunity_acceptance.sql db/tests/015_assertions.sql db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql \
  db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql db/migrations/010_company_research.sql \
  db/migrations/011_proposal_content.sql db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql \
  db/migrations/014_proposal_pdf.sql db/migrations/016_workspace_actor.sql db/migrations/017_proposal_from_lead.sql \
  db/migrations/018_template_v2.sql db/migrations/019_agent_content.sql db/migrations/020_content_diagnostic.sql \
  db/tests/007_assertions.sql
run db/tests/015_assertions.sql
# Fingerprints of the functions 021 replaces, to compare with the live project before applying it.
q -At -c "SELECT p.proname||' '||md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('record_discovered_opportunity','persist_requirement_matrix','claim_pipeline_job','complete_pipeline_stage','proposal_seed_from_lead') ORDER BY 1"
run db/migrations/021_discovery_quality.sql db/migrations/022_test_leads.sql db/migrations/023_deadline_kind.sql ${PART1_EXTRA:-} \
  db/tests/017_assertions.sql db/tests/018_assertions.sql db/tests/019_assertions.sql db/tests/021_assertions.sql db/tests/021_assertions.sql
# Knowledge registry SQL uses a transaction-scoped model fixture, never hosted credentials.
node n8n/tests/knowledge_registry.integration.js | q > /dev/null
echo "part 1 database checks passed"
