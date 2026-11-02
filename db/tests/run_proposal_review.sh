#!/usr/bin/env bash
# Disposable local PostgreSQL only; no shared volume, port or production access.
set -euo pipefail
cd "$(dirname "$0")/../.."
delivery_test_container="olivesoft-phase7-test-$$"
trap 'docker rm -fv "$delivery_test_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --name "$delivery_test_container" --label olivesoft.task=phase9 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
source db/tests/wait_postgres.sh
wait_for_test_postgres "$delivery_test_container" docker
bash db/tests/proposal_integration_schema.sh "$delivery_test_container"
OLIVESOFT_TEST_REVIEW=1 node n8n/tests/proposal_delivery.integration.js "$delivery_test_container"
