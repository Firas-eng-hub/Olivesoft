#!/usr/bin/env bash
# Disposable local PostgreSQL only; no shared volume, port or production access.
set -euo pipefail
cd "$(dirname "$0")/../.."
delivery_test_container="olivesoft-phase7-test-$$"
trap 'docker rm -fv "$delivery_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$delivery_test_container" --label olivesoft.task=phase9 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
for attempt in {1..30}; do if docker exec "$delivery_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi; sleep 1; done
docker exec -i "$delivery_test_container" psql -U postgres -v ON_ERROR_STOP=1 -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;"
for sql in db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql db/migrations/010_company_research.sql db/migrations/011_proposal_content.sql db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql db/migrations/014_proposal_pdf.sql; do docker exec -i "$delivery_test_container" psql -U postgres -v ON_ERROR_STOP=1 < "$sql"; done
OLIVESOFT_TEST_REVIEW=1 node n8n/tests/proposal_delivery.integration.js "$delivery_test_container"
