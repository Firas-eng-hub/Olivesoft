#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="olivesoft-country-check-$$"
docker run -d --rm --name "$container" --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine >/dev/null
trap 'docker rm -f "$container" >/dev/null' EXIT
for attempt in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
query(){ docker exec -i "$container" psql -h 127.0.0.1 -U postgres -q -v ON_ERROR_STOP=1; }
query <<'SQL'
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
ALTER DATABASE postgres SET search_path = public, extensions;
SQL
for sql in db/tests/006_base_fixture.sql db/migrations/006_pipeline_jobs.sql db/migrations/007_opportunities.sql; do query < "$sql"; done
# A minimal 021-compatible discovery contract is sufficient; unrelated proposal migrations are excluded.
python3 - <<'PY' | query
from pathlib import Path
s=Path('db/migrations/021_discovery_quality.sql').read_text()
print(s[:s.index('-- Function bodies below')]+ '\nCOMMIT;')
PY
query < db/migrations/023_country_discovery_sources.sql
query < db/migrations/023_country_discovery_sources.sql
query < db/tests/023_assertions.sql
query < db/migrations/022_test_leads.sql
query < db/migrations/024_opportunity_pipeline.sql
query < db/tests/024_assertions.sql
query <<'SQL'
-- Stand-in for the unrelated proposal status function, only in this disposable schema.
CREATE FUNCTION public.lead_proposal_status(uuid[]) RETURNS TABLE(lead_id uuid)
LANGUAGE sql AS $$ SELECT NULL::uuid WHERE false $$;
CREATE FUNCTION public.lead_draft_status(uuid[]) RETURNS TABLE(lead_id uuid)
LANGUAGE sql AS $$ SELECT NULL::uuid WHERE false $$;
SQL
node - <<'JS' | query
const w=require('./n8n/workflows/25_opportunity_pipeline.json');
console.log(w.nodes.find(n=>n.name==='Read pipeline').parameters.query);
console.log('PREPARE pipeline_add(text) AS '+w.nodes.find(n=>n.name==='Add manual pipeline membership').parameters.query);
console.log("EXECUTE pipeline_add('invalid'); DEALLOCATE pipeline_add;");
JS
echo 'Country source and pipeline migration/query checks passed'
