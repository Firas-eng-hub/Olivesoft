#!/usr/bin/env bash
# Disposable local PostgreSQL only; no shared volume, port or production access.
set -euo pipefail
cd "$(dirname "$0")/../.."
delivery_test_container="olivesoft-phase7-test-$$"
trap 'docker rm -fv "$delivery_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$delivery_test_container" --label olivesoft.task=phase9 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
for attempt in {1..30}; do if docker exec "$delivery_test_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi; sleep 1; done
bash db/tests/proposal_integration_schema.sh "$delivery_test_container"
OLIVESOFT_TEST_REVIEW=1 node n8n/tests/proposal_delivery.integration.js "$delivery_test_container"
