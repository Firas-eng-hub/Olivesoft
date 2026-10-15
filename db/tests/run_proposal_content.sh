#!/usr/bin/env bash
# Task-owned disposable database only. No volumes/ports/production access.
set -euo pipefail
cd "$(dirname "$0")/../.."
content_test_container="olivesoft-phase4-test-$$"
trap 'docker rm -fv "$content_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$content_test_container" \
 --label olivesoft.task=phase4 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
for attempt in {1..30}; do
 if docker exec "$content_test_container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
 sleep 1
done
run_sql() { docker exec -i "$content_test_container" psql -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql db/tests/008_auth_fixture.sql
run_sql db/migrations/008_proposal_foundation.sql
run_sql db/tests/008_assertions.sql
run_sql db/tests/009_storage_fixture.sql
run_sql db/migrations/009_rfp_ingestion.sql
run_sql db/migrations/010_company_research.sql
run_sql db/migrations/011_proposal_content.sql
PHASE4_EVIDENCE_PATH=/tmp/olivesoft-phase4-evidence.json node n8n/tests/proposal_content.integration.js "$content_test_container"
run_sql db/tests/009_assertions.sql
