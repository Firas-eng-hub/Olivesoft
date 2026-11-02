#!/usr/bin/env bash
# Hold the image's temporary server open to reproduce the CI startup race.
set -euo pipefail
cd "$(dirname "$0")/../.."
source db/tests/wait_postgres.sh
readiness_container="olivesoft-readiness-test-$$"
trap 'docker rm -fv "$readiness_container" >/dev/null 2>&1 || true' EXIT
docker run --pull=never --detach --rm --network none --name "$readiness_container" \
  --label olivesoft.disposable=true -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine \
  sh -c 'printf "sleep 4\n" > /docker-entrypoint-initdb.d/hold-initialization.sh; exec docker-entrypoint.sh postgres' >/dev/null
# Observe the misleading Unix readiness while initialization is held open.
for attempt in {1..100}; do
  if docker exec "$readiness_container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 0.1
done
docker exec "$readiness_container" pg_isready -U postgres >/dev/null
if docker exec "$readiness_container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then
  echo 'Fixture did not observe the initialization-only server' >&2
  exit 1
fi
wait_for_test_postgres "$readiness_container"
result=$(docker exec "$readiness_container" psql -h 127.0.0.1 -U postgres -At -c 'SELECT 1;')
[[ "$result" == 1 ]]
echo 'Readiness regression passed: ignored the temporary Unix server and waited for the final TCP server.'
