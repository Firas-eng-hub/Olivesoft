#!/usr/bin/env bash
# All work occurs in a fresh, isolated local container. No ambient DB credentials used.
set -euo pipefail
cd "$(dirname "$0")/../.."
recovery_container="olivesoft-recovery-test-$$"
d(){ docker --host=unix:///var/run/docker.sock "$@"; }
trap 'd rm -fv "$recovery_container" >/dev/null 2>&1 || true' EXIT
d run --pull=never --detach --rm --network none --name "$recovery_container" --label olivesoft.disposable=true -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
source db/tests/wait_postgres.sh
wait_for_test_postgres "$recovery_container" d
q(){ d exec -i "$recovery_container" psql -h 127.0.0.1 -X -U postgres -v ON_ERROR_STOP=1 "$@"; }
q -c 'CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions; ALTER DATABASE postgres SET search_path=public,extensions;'
# Provider stand-ins are only for replay, not a claim to restore Supabase Auth or Storage.
q < db/tests/008_auth_fixture.sql
q < db/tests/009_storage_fixture.sql
while IFS= read -r migration; do
 echo "Applying $migration"; q < "$migration"
done < <(node scripts/migration-manifest.mjs --paths)
q < db/tests/030_access_assertions.sql
q < db/tests/031_upload_assertions.sql
q < db/tests/035_template_assertions.sql
# Measure a real synthetic data dump/restore, separately from schema replay.
started=$(date +%s)
q -c "INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status) VALUES('Recovery sentinel','manual','{}','{}',0,'detected');"
d exec "$recovery_container" pg_dump -U postgres -Fc postgres | d exec -i "$recovery_container" sh -c 'cat > /tmp/recovery.dump'
q -c 'CREATE DATABASE recovered;'
d exec "$recovery_container" pg_restore -U postgres -d recovered --exit-on-error /tmp/recovery.dump
count=$(q -d recovered -At -c "SELECT count(*) FROM public.leads WHERE title='Recovery sentinel';")
[[ "$count" == 1 ]]
echo "Synthetic database dump and restore: $(( $(date +%s)-started )) seconds; sentinel verified. Storage, n8n credentials and production backup coverage NOT measured."
