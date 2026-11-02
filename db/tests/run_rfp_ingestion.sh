#!/usr/bin/env bash
# Supabase is production. This container is disposable testing only.
set -euo pipefail
cd "$(dirname "$0")/../.."
rfp_test_container="olivesoft-phase2-test-$$"
trap 'docker rm -f "$rfp_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$rfp_test_container" \
 --label olivesoft.task=phase2 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
for attempt in {1..30}; do
 if docker exec "$rfp_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
 sleep 1
done
run_sql() { docker exec -i "$rfp_test_container" psql -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql db/tests/008_auth_fixture.sql
run_sql db/migrations/008_proposal_foundation.sql
run_sql db/tests/008_assertions.sql
run_sql db/tests/009_storage_fixture.sql
run_sql db/migrations/009_rfp_ingestion.sql
node n8n/tests/rfp_ingestion.integration.js "$rfp_test_container"
run_sql db/tests/009_assertions.sql
