#!/usr/bin/env bash
# Disposable local PostgreSQL cluster only (no shared volume, port or production access):
# migrations 006-021, then the assertions for discovery, matching and lead proposals.
# PG_BIN selects local PostgreSQL 16+ binaries; otherwise use disposable Docker.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ -n "${PG_BIN:-}" ]]; then
  dir=$(mktemp -d); port=${PG_PORT:-55421}
  trap '"$PG_BIN/pg_ctl" -D "$dir" stop -m fast >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
  "$PG_BIN/initdb" -D "$dir" -U postgres -A trust -E UTF8 >/dev/null
  "$PG_BIN/pg_ctl" -D "$dir" -o "-h 127.0.0.1 -p $port" -l "$dir/log" start >/dev/null
  q(){ "$PG_BIN/psql" -h 127.0.0.1 -p "$port" -U postgres -q -v ON_ERROR_STOP=1 "$@"; }
else
  part1_test_container="olivesoft-part1-test-$$"
  trap 'docker rm -fv "$part1_test_container" >/dev/null 2>&1 || true' EXIT
  docker run --pull=never --detach --rm --name "$part1_test_container" \
    -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
  for attempt in {1..30}; do
    if docker exec "$part1_test_container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
    sleep 1
  done
  docker exec "$part1_test_container" pg_isready -U postgres >/dev/null
  # SQL files belong to the checkout, not the container filesystem.
  q(){
    if [[ "${1:-}" == "-f" ]]; then
      docker exec -i "$part1_test_container" psql -U postgres -q -v ON_ERROR_STOP=1 < "$2"
    else
      docker exec -i "$part1_test_container" psql -U postgres -q -v ON_ERROR_STOP=1 "$@"
    fi
  }
fi
# Supabase resolves pgcrypto through the extensions schema on the default search path.
q -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; ALTER DATABASE postgres SET search_path = public, extensions;"
run(){ for sql in "$@"; do echo "== $sql"; out=$(q -f "$sql" 2>&1) || { echo "$out"; echo "FAILED at $sql"; exit 1; }; grep -v '^$' <<<"$out" || true; done; }
run db/tests/006_base_fixture.sql db/migrations/006_pipeline_jobs.sql db/migrations/007_opportunities.sql \
  db/migrations/015_require_opportunity_acceptance.sql db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql \
  db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql db/migrations/010_company_research.sql \
  db/migrations/011_proposal_content.sql db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql \
  db/migrations/014_proposal_pdf.sql db/migrations/016_workspace_actor.sql db/migrations/017_proposal_from_lead.sql \
  db/migrations/018_template_v2.sql db/migrations/019_agent_content.sql db/migrations/020_content_diagnostic.sql \
  db/tests/007_assertions.sql
run db/tests/015_assertions.sql
# Fingerprints of the functions 021 replaces, to compare with the live project before applying it.
q -At -c "SELECT p.proname||' '||md5(pg_get_functiondef(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('record_discovered_opportunity','persist_requirement_matrix','claim_pipeline_job','complete_pipeline_stage','proposal_seed_from_lead') ORDER BY 1"
run db/migrations/021_discovery_quality.sql db/migrations/022_test_leads.sql db/migrations/023_deadline_kind.sql ${PART1_EXTRA:-} \
  db/tests/017_assertions.sql db/tests/018_assertions.sql db/tests/019_assertions.sql db/tests/021_assertions.sql
echo "part 1 database checks passed"
