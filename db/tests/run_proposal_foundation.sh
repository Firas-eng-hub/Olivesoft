#!/usr/bin/env bash
# Local testing ONLY. Production database remains Supabase PostgreSQL.
set -euo pipefail
cd "$(dirname "$0")/../.."
proposal_test_container="olivesoft-phase1-test-$$"
trap 'docker rm -f "$proposal_test_container" >/dev/null 2>&1 || true' EXIT
# No mounted volumes, published ports, hosted credentials or production writes.
docker run --pull=never --detach --rm --name "$proposal_test_container" \
  --label olivesoft.task=phase1 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
for attempt in {1..30}; do
  if docker exec "$proposal_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
run_sql() { docker exec -i "$proposal_test_container" psql -U postgres -v ON_ERROR_STOP=1 < "$1"; }
run_sql db/tests/006_base_fixture.sql
run_sql db/migrations/006_pipeline_jobs.sql
python3 -c 'from pathlib import Path; print("BEGIN;\n"+Path("db/tests/006_assertions.sql").read_text()+"\nROLLBACK;")' | docker exec -i "$proposal_test_container" psql -U postgres -v ON_ERROR_STOP=1
run_sql db/migrations/007_opportunities.sql
run_sql db/tests/007_assertions.sql
run_sql db/tests/008_auth_fixture.sql
run_sql db/migrations/008_proposal_foundation.sql
run_sql db/tests/008_assertions.sql
python3 db/tests/008_concurrency.py "$proposal_test_container"
