#!/usr/bin/env bash
# Disposable local PostgreSQL only; no shared volume, port or production access.
set -euo pipefail
cd "$(dirname "$0")/../.."
canva_test_container="olivesoft-canva-test-$$"
trap 'docker rm -fv "$canva_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$canva_test_container" --label olivesoft.task=canva -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
source db/tests/wait_postgres.sh
wait_for_test_postgres "$canva_test_container" docker
docker exec -i "$canva_test_container" psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -c "CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;"
for sql in db/tests/008_auth_fixture.sql db/migrations/008_proposal_foundation.sql db/tests/009_storage_fixture.sql db/migrations/009_rfp_ingestion.sql db/migrations/010_company_research.sql db/migrations/011_proposal_content.sql db/migrations/012_proposal_delivery.sql db/migrations/013_proposal_review.sql db/migrations/014_proposal_pdf.sql db/migrations/016_workspace_actor.sql db/migrations/030_private_application_access.sql db/migrations/032_canva_designs.sql db/tests/032_canva_assertions.sql db/migrations/033_canva_remote_changes.sql db/tests/033_canva_assertions.sql; do docker exec -i "$canva_test_container" psql -h 127.0.0.1 -U postgres -q -v ON_ERROR_STOP=1 < "$sql"; done
node n8n/tests/canva.integration.js "$canva_test_container"
