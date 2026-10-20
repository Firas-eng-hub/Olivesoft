#!/usr/bin/env bash
# Called by task-owned Docker runners; schema for the current 19/22/23 exports.
set -euo pipefail
case "${1:-}" in
  olivesoft-phase4-test-*|olivesoft-phase7-test-*) proposal_schema_container="$1" ;;
  *) echo 'Disposable proposal test container required' >&2; exit 1 ;;
esac
docker exec -i "$proposal_schema_container" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
ALTER DATABASE postgres SET search_path = public, extensions;
SQL
# 019 needs the lead/match tables, 017's lead_id, and the proposal migrations.
# 015 is intentionally before 008, as in the existing Part 1 runner.
for sql in \
  db/tests/006_base_fixture.sql db/migrations/006_pipeline_jobs.sql \
  db/migrations/007_opportunities.sql db/migrations/015_require_opportunity_acceptance.sql \
  db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql \
  db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql \
  db/migrations/010_company_research.sql db/migrations/011_proposal_content.sql \
  db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql \
  db/migrations/014_proposal_pdf.sql db/migrations/016_workspace_actor.sql \
  db/migrations/017_proposal_from_lead.sql db/migrations/018_template_v2.sql \
  db/migrations/019_agent_content.sql db/migrations/020_content_diagnostic.sql; do
  docker exec -i "$proposal_schema_container" psql -U postgres -v ON_ERROR_STOP=1 < "$sql"
done
