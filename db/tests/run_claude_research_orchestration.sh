#!/usr/bin/env bash
# Disposable local PostgreSQL only (fresh initdb cluster or disposable Docker; never a shared volume or production):
# migrations 006-024 as in run_part1.sh and run_country_sources.sh, then 025-028 (prospect research, lead knowledge,
# orchestration jobs, cross-source dedup), their assertions, and a PREPARE of every SQL query in the workflows
# these migrations serve, so query/schema drift fails here.
# PG_BIN selects local PostgreSQL 16+ binaries; otherwise a disposable postgres:16-alpine container is used.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ -n "${PG_BIN:-}" ]]; then
  dir=$(mktemp -d); port=${PG_PORT:-55432}
  trap '"$PG_BIN/pg_ctl" -D "$dir" stop -m fast >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
  "$PG_BIN/initdb" -D "$dir" -U postgres -A trust -E UTF8 >/dev/null
  "$PG_BIN/pg_ctl" -D "$dir" -o "-h 127.0.0.1 -p $port" -l "$dir/log" start >/dev/null
  q(){ "$PG_BIN/psql" -h 127.0.0.1 -p "$port" -U postgres -q -v ON_ERROR_STOP=1 "$@"; }
else
  container="olivesoft-claude-test-$$"
  trap 'docker rm -fv "$container" >/dev/null 2>&1 || true' EXIT
  docker run --pull=never --detach --rm --name "$container" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
  for attempt in {1..30}; do docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
  q(){ if [[ "${1:-}" == "-f" ]]; then docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < "$2"; else docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 "$@"; fi; }
fi
q -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; ALTER DATABASE postgres SET search_path = public, extensions;"
run(){ for sql in "$@"; do echo "== $sql"; out=$(q -f "$sql" 2>&1) || { echo "$out"; echo "FAILED at $sql"; exit 1; }; grep -v '^$' <<<"$out" || true; done; }
run db/tests/006_base_fixture.sql db/migrations/006_pipeline_jobs.sql db/migrations/007_opportunities.sql \
  db/migrations/015_require_opportunity_acceptance.sql db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql \
  db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql db/migrations/010_company_research.sql \
  db/migrations/011_proposal_content.sql db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql \
  db/migrations/014_proposal_pdf.sql db/migrations/016_workspace_actor.sql db/migrations/017_proposal_from_lead.sql \
  db/migrations/018_template_v2.sql db/migrations/019_agent_content.sql db/migrations/020_content_diagnostic.sql \
  db/migrations/021_discovery_quality.sql db/migrations/022_test_leads.sql db/migrations/023_country_discovery_sources.sql \
  db/migrations/023_deadline_kind.sql db/migrations/024_opportunity_pipeline.sql
run db/migrations/025_prospect_research.sql db/migrations/026_lead_knowledge_prospect.sql \
  db/migrations/027_orchestration_jobs.sql db/migrations/028_cross_source_dedup.sql
# Earlier suites still hold on the new schema.
run db/tests/017_assertions.sql db/tests/019_assertions.sql db/tests/024_assertions.sql
run db/tests/025_prospect_research_assertions.sql db/tests/026_lead_knowledge_prospect_assertions.sql \
  db/tests/027_orchestration_assertions.sql db/tests/028_cross_source_dedup_assertions.sql
echo "== concurrent Accept and automatic draft (two sessions)"
race=aaaaaaaa-0027-4027-8027-000000000027
q -c "INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status,deadline) VALUES('$race','Race','manual','{}','{\"requirements\":[\"A\"]}',0,'matched',current_date+30);
  INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids) VALUES('$race','R-01','A',false,'supported',ARRAY[gen_random_uuid()]);"
racer(){ q -At -c "BEGIN; SELECT $1; SELECT pg_sleep(0.7); COMMIT;" | tr -d '\r' | head -1; }
a=$(mktemp); b=$(mktemp); c=$(mktemp); d=$(mktemp)
racer "(public.lead_generation_claim('$race','accepted')->>'proceed')" >"$a" & racer "(public.lead_generation_claim('$race','accepted')->>'proceed')" >"$b" &
racer "(SELECT queued FROM public.queue_auto_draft('$race'))" >"$c" & racer "(SELECT queued FROM public.queue_auto_draft('$race'))" >"$d" &
wait
claims=$(cat "$a" "$b" | sort | tr '\n' ' '); drafts=$(cat "$c" "$d" | sort | tr '\n' ' '); rm -f "$a" "$b" "$c" "$d"
[[ "$claims" == "false true " ]] || { echo "concurrent accepts: $claims"; exit 1; }
[[ "$drafts" == "f t " ]] || { echo "concurrent drafts: $drafts"; exit 1; }
[[ $(q -At -c "SELECT count(*) FROM public.pipeline_jobs WHERE lead_id='$race' AND operation='draft'" | tr -d '\r') == 1 ]] || { echo "draft jobs not unique"; exit 1; }
echo "one generation started and one draft queued under concurrency"
echo "== research backfill fill-rate gate (fixture cohort, rolled back)"
gate=$(mktemp); bad=$(mktemp)
{ echo "BEGIN;"; cat db/tests/research_backfill_fixture.sql db/tests/research_backfill_fill_rates.sql; echo "ROLLBACK;"; } >"$gate"
out=$(q -f "$gate" 2>&1) || { echo "$out"; echo "FAILED: the fill-rate gate rejected a passing cohort"; exit 1; }
grep -o "research backfill: .*" <<<"$out" || true
{ echo "BEGIN;"; cat db/tests/research_backfill_fixture.sql
  echo "UPDATE public.prospects SET partners='[{\"name\":\"Invented\",\"source_urls\":[\"https://nowhere.example.org\"]}]' WHERE id=(SELECT id FROM public.prospects ORDER BY created_at DESC LIMIT 1);"
  cat db/tests/research_backfill_fill_rates.sql; echo "ROLLBACK;"; } >"$bad"
if out=$(q -f "$bad" 2>&1); then echo "$out"; echo "FAILED: the gate accepted an uncited claim"; exit 1; fi
grep -q "1 uncited claim" <<<"$out" || { echo "$out"; echo "FAILED: unexpected gate error"; exit 1; }
rm -f "$gate" "$bad"
echo "fill-rate gate passes the fixture cohort and rejects an uncited claim"
echo "== PREPARE workflow queries"
# Stand-in for the knowledge registry that lives outside these migrations (08 lists it); this disposable schema only.
q -c "CREATE TABLE IF NOT EXISTS public.knowledge_documents(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), doc_id text, asset_type text, title text, version integer, state text, metadata jsonb, created_at timestamptz DEFAULT now());"
out=$(node n8n/tests/orchestration_sql_prepare.js | q 2>&1) || { echo "$out"; echo "FAILED preparing workflow queries"; exit 1; }
grep -v '^$' <<<"$out" || true
echo "research and orchestration database checks passed"
