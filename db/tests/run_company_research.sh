#!/usr/bin/env bash
# No shared volumes, host ports, production accounts or Supabase mutations.
set -euo pipefail
cd "$(dirname "$0")/../.."
company_test_container="olivesoft-phase3-test-$$"
trap 'docker rm -f "$company_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$company_test_container" \
 --label olivesoft.task=phase3 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
source db/tests/wait_postgres.sh
wait_for_test_postgres "$company_test_container" docker
run_sql() { docker exec -i "$company_test_container" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql db/tests/008_auth_fixture.sql
run_sql db/migrations/008_proposal_foundation.sql
run_sql db/tests/008_assertions.sql
run_sql db/migrations/010_company_research.sql
node n8n/tests/company_research.integration.js "$company_test_container"
