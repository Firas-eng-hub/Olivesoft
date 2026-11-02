-- 032: Canva round-trip (workflow 28_canva). Additive, private, invoker-rights backend API.
-- * Artifacts gain revisions above 1 (stored under /<revision>/) and a source: generated or canva.
-- * canva_designs holds one design per proposal: imported from the current PPTX, verified edit URL,
--   and a lease while n8n imports or syncs. One live Canva run at a time across all proposals,
--   because a single company OAuth credential with rotating refresh tokens is shared.
-- * A sync registers the exported PPTX and PDF as a new revision and repoints delivery_runs, so the
--   existing download claim, inline preview and lead status serve the Canva version unchanged.
--   Previous artifacts stay as history. A regeneration later replaces the pair again.
-- Apply after 012, 014 and 016. Grants the backend role from 030 when that role exists.
BEGIN;

DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='proposal_private.artifacts'::regclass AND contype='c'
    AND (pg_get_constraintdef(oid) LIKE '%revision = 1%' OR pg_get_constraintdef(oid) LIKE '%''/1/''%') LOOP
    EXECUTE format('ALTER TABLE proposal_private.artifacts DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE proposal_private.artifacts
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'generated',
  ADD CONSTRAINT artifacts_revision_positive CHECK (revision >= 1),
  ADD CONSTRAINT artifacts_revision_path CHECK (path = owner_id::text || '/' || proposal_id::text || '/' || revision::text || '/' || id::text),
  ADD CONSTRAINT artifacts_source_check CHECK (source IN ('generated','canva'));

CREATE TABLE proposal_private.canva_designs (
  proposal_id uuid PRIMARY KEY, owner_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('importing','syncing','ready','failed')),
  key text NOT NULL CHECK (key ~ '^[A-Za-z0-9_-]{8,120}$'),
  operation text NOT NULL CHECK (operation IN ('open','sync')),
  design_id text CHECK (design_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  edit_url text CHECK (edit_url LIKE 'https://www.canva.com/%'), edit_url_verified_at timestamptz,
  base_artifact_id uuid, synced_artifact_id uuid, run_artifact_id uuid,
  provider_job_id text CHECK (provider_job_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  lease_token uuid, lease_until timestamptz, error_code text CHECK (error_code ~ '^[A-Z_]{3,60}$'),
  last_synced_at timestamptz, trace jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CHECK ((state IN ('importing','syncing')) = (lease_token IS NOT NULL AND lease_until IS NOT NULL))
);
ALTER TABLE proposal_private.canva_designs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON proposal_private.canva_designs FROM PUBLIC, anon, authenticated;

-- What the dashboard may show. The edit URL is account-specific and documented as valid for 30 days.
CREATE FUNCTION proposal_private.canva_snapshot(c proposal_private.canva_designs, d proposal_private.delivery_runs)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'pg_catalog' AS $$
  SELECT jsonb_build_object(
    'state', CASE WHEN c.proposal_id IS NULL THEN 'none'
      WHEN c.state IN ('importing','syncing') AND c.lease_until <= clock_timestamp() THEN 'interrupted' ELSE c.state END,
    'designCurrent', c.design_id IS NOT NULL AND d.artifact_id IN (c.base_artifact_id, c.synced_artifact_id),
    'editUrl', CASE WHEN c.state = 'ready' AND c.edit_url_verified_at > clock_timestamp() - interval '29 days'
      AND d.artifact_id IN (c.base_artifact_id, c.synced_artifact_id) THEN c.edit_url END,
    'editUrlVerifiedAt', c.edit_url_verified_at, 'lastSyncedAt', c.last_synced_at, 'errorCode', c.error_code,
    'current', (SELECT jsonb_build_object('revision', a.revision, 'source', a.source)
      FROM proposal_private.artifacts a WHERE a.id = d.artifact_id))
$$;

-- p_operation: get | open | sync (claims), job | opened | synced | fail (lease holder only).
CREATE FUNCTION public.canva_api(p_actor uuid, p_proposal uuid, p_operation text, p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'pg_catalog','public' AS $$
DECLARE p proposal_private.proposals%ROWTYPE; d proposal_private.delivery_runs%ROWTYPE;
  c proposal_private.canva_designs%ROWTYPE; a proposal_private.artifacts%ROWTYPE;
  k text := p_input->>'idempotencyKey'; mode text; rev integer; pptx uuid; pdf uuid; current boolean;
BEGIN
  IF NOT proposal_private.actor_allowed(p_actor) THEN
    RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('get','open','sync','job','opened','synced','fail') THEN RAISE invalid_parameter_value; END IF;
  -- Same proposal-first locking order as delivery and review. Claims also take one global lock.
  IF p_operation IN ('open','sync') THEN PERFORM pg_advisory_xact_lock(hashtext('olivesoft-canva-run')); END IF;
  SELECT * INTO p FROM proposal_private.proposals WHERE id = p_proposal AND owner_id = p_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
  SELECT * INTO d FROM proposal_private.delivery_runs WHERE proposal_id = p.id FOR UPDATE;
  SELECT * INTO c FROM proposal_private.canva_designs WHERE proposal_id = p.id FOR UPDATE;
  current := c.design_id IS NOT NULL AND d.artifact_id IN (c.base_artifact_id, c.synced_artifact_id);

  IF p_operation = 'get' THEN
    RETURN jsonb_build_object('http_status',200,'body',proposal_private.canva_snapshot(c, d)); END IF;

  IF p_operation IN ('open','sync') THEN
    IF k IS NULL OR k !~ '^[A-Za-z0-9_-]{8,120}$' THEN RAISE invalid_parameter_value; END IF;
    IF d.state IS DISTINCT FROM 'ready' THEN
      RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','PROPOSAL_NOT_READY')); END IF;
    IF c.state IN ('importing','syncing') AND c.lease_until > clock_timestamp() THEN
      IF c.key = k AND c.operation = p_operation THEN
        RETURN jsonb_build_object('http_status',202,'body',proposal_private.canva_snapshot(c, d)); END IF;
      RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','CANVA_BUSY')); END IF;
    IF EXISTS (SELECT 1 FROM proposal_private.canva_designs o WHERE o.proposal_id <> p.id
        AND o.state IN ('importing','syncing') AND o.lease_until > clock_timestamp()) THEN
      RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','CANVA_BUSY')); END IF;
    IF c.key = k AND c.operation = p_operation AND c.state = 'ready' THEN
      RETURN jsonb_build_object('http_status',200,'body',proposal_private.canva_snapshot(c, d) || '{"replayed":true}'); END IF;

    IF p_operation = 'open' THEN
      IF current AND c.state = 'ready' AND c.edit_url_verified_at > clock_timestamp() - interval '25 days' THEN
        RETURN jsonb_build_object('http_status',200,'body',proposal_private.canva_snapshot(c, d)); END IF;
      -- Current design with an old link: read it again. Interrupted import of this PPTX: resume polling.
      -- Anything else imports the current PPTX again. A POST whose outcome was unknown is never resumed.
      mode := CASE WHEN current THEN 'refresh'
        WHEN c.state IN ('importing','failed') AND c.provider_job_id IS NOT NULL AND c.base_artifact_id = d.artifact_id
          AND c.error_code IS DISTINCT FROM 'CANVA_OUTCOME_UNKNOWN' THEN 'poll' ELSE 'import' END;
      SELECT * INTO a FROM proposal_private.artifacts WHERE id = d.artifact_id AND kind = 'pptx' AND verified_at IS NOT NULL;
      IF NOT FOUND THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','PROPOSAL_NOT_READY')); END IF;
    ELSE
      IF NOT current OR c.state NOT IN ('ready','failed') THEN
        RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','CANVA_DESIGN_MISSING')); END IF;
      mode := 'export';
    END IF;

    INSERT INTO proposal_private.canva_designs AS t (proposal_id, owner_id, state, key, operation, base_artifact_id, lease_token, lease_until)
    VALUES (p.id, p_actor, CASE WHEN p_operation = 'open' THEN 'importing' ELSE 'syncing' END, k, p_operation, d.artifact_id,
      gen_random_uuid(), clock_timestamp() + interval '10 minutes')
    ON CONFLICT (proposal_id) DO UPDATE SET state = excluded.state, key = excluded.key, operation = excluded.operation,
      base_artifact_id = CASE WHEN mode = 'import' THEN excluded.base_artifact_id ELSE t.base_artifact_id END,
      design_id = CASE WHEN mode = 'import' THEN NULL ELSE t.design_id END,
      edit_url = CASE WHEN mode = 'import' THEN NULL ELSE t.edit_url END,
      provider_job_id = CASE WHEN mode = 'import' THEN NULL ELSE t.provider_job_id END,
      synced_artifact_id = CASE WHEN mode = 'import' THEN NULL ELSE t.synced_artifact_id END,
      run_artifact_id = d.artifact_id, lease_token = excluded.lease_token, lease_until = excluded.lease_until, error_code = NULL,
      trace = t.trace || jsonb_build_array(jsonb_build_object('stage', p_operation, 'mode', mode, 'at', clock_timestamp())),
      updated_at = now()
    RETURNING * INTO c;
    IF c.run_artifact_id IS NULL THEN UPDATE proposal_private.canva_designs SET run_artifact_id = d.artifact_id WHERE proposal_id = p.id RETURNING * INTO c; END IF;
    SELECT coalesce(max(revision), 1) + 1 INTO rev FROM proposal_private.artifacts WHERE proposal_id = p.id;
    RETURN jsonb_build_object('proceed', true, 'http_status', 202, 'mode', mode, 'lease_token', c.lease_token,
      'owner_id', p_actor, 'proposal_id', p.id, 'title', left(coalesce(p.request->>'title', 'OliveSoft proposal'), 50),
      'design_id', c.design_id, 'provider_job_id', c.provider_job_id, 'artifact', CASE WHEN a.id IS NULL THEN NULL ELSE to_jsonb(a) END,
      'revision', rev, 'pptx_id', gen_random_uuid(), 'pdf_id', gen_random_uuid(),
      'body', proposal_private.canva_snapshot(c, d));
  END IF;

  -- Lease holder steps.
  IF c.proposal_id IS NULL OR c.state NOT IN ('importing','syncing') OR c.lease_token IS DISTINCT FROM (p_input->>'leaseToken')::uuid
      OR c.lease_until <= clock_timestamp() THEN
    RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_CANVA_RUN')); END IF;

  IF p_operation = 'job' THEN
    -- Persist the provider job right after the POST so an interrupted run resumes polling, not re-uploading.
    UPDATE proposal_private.canva_designs SET provider_job_id = p_input->>'jobId', updated_at = now(),
      trace = trace || jsonb_build_array(jsonb_build_object('stage','job','at',clock_timestamp()))
    WHERE proposal_id = p.id RETURNING * INTO c;
    RETURN jsonb_build_object('proceed', true, 'http_status', 202, 'body', proposal_private.canva_snapshot(c, d));
  END IF;

  IF p_operation = 'opened' THEN
    IF c.state <> 'importing' OR p_input->>'designId' !~ '^[A-Za-z0-9_-]{1,128}$' OR p_input->>'editUrl' NOT LIKE 'https://www.canva.com/%' THEN
      RAISE invalid_parameter_value; END IF;
    UPDATE proposal_private.canva_designs SET state = 'ready', design_id = p_input->>'designId', edit_url = p_input->>'editUrl',
      edit_url_verified_at = clock_timestamp(), lease_token = NULL, lease_until = NULL, error_code = NULL, updated_at = now(),
      trace = trace || jsonb_build_array(jsonb_build_object('stage','opened','at',clock_timestamp()))
    WHERE proposal_id = p.id RETURNING * INTO c;
    RETURN jsonb_build_object('http_status', 200, 'body', proposal_private.canva_snapshot(c, d));
  END IF;

  IF p_operation = 'synced' THEN
    IF c.state <> 'syncing' THEN RAISE invalid_parameter_value; END IF;
    -- A regeneration or revision during the sync makes the export stale. Never overwrite newer files.
    IF d.state IS DISTINCT FROM 'ready' OR d.artifact_id IS DISTINCT FROM c.run_artifact_id THEN
      UPDATE proposal_private.canva_designs SET state = 'failed', error_code = 'CANVA_SYNC_STALE', lease_token = NULL, lease_until = NULL, updated_at = now()
      WHERE proposal_id = p.id RETURNING * INTO c;
      RETURN jsonb_build_object('http_status', 409, 'body', proposal_private.canva_snapshot(c, d)); END IF;
    rev := (p_input->>'revision')::integer; pptx := (p_input#>>'{pptx,id}')::uuid; pdf := (p_input#>>'{pdf,id}')::uuid;
    IF rev IS NULL OR rev <= (SELECT max(revision) FROM proposal_private.artifacts WHERE proposal_id = p.id) OR pptx IS NULL OR pdf IS NULL
      OR p_input#>>'{pptx,sha256}' !~ '^[a-f0-9]{64}$' OR p_input#>>'{pdf,sha256}' !~ '^[a-f0-9]{64}$' THEN RAISE invalid_parameter_value; END IF;
    INSERT INTO proposal_private.artifacts (id, proposal_id, owner_id, revision, kind, path, mime_type, size_bytes, sha256, verified_at, template_version, source)
    VALUES (pptx, p.id, p_actor, rev, 'pptx', p_actor::text || '/' || p.id::text || '/' || rev || '/' || pptx,
      'application/vnd.openxmlformats-officedocument.presentationml.presentation', (p_input#>>'{pptx,sizeBytes}')::bigint, p_input#>>'{pptx,sha256}', now(), 'canva', 'canva'),
      (pdf, p.id, p_actor, rev, 'pdf', p_actor::text || '/' || p.id::text || '/' || rev || '/' || pdf,
      'application/pdf', (p_input#>>'{pdf,sizeBytes}')::bigint, p_input#>>'{pdf,sha256}', now(), 'canva', 'canva');
    UPDATE proposal_private.delivery_runs SET artifact_id = pptx, pdf_artifact_id = pdf, updated_at = now(),
      trace = trace || jsonb_build_array(jsonb_build_object('stage','canva_sync','revision',rev,'at',clock_timestamp()))
    WHERE id = d.id RETURNING * INTO d;
    -- The review cache described the previous files (same rule as a manual revision in 013).
    DELETE FROM proposal_private.proposal_reviews WHERE proposal_id = p.id;
    UPDATE proposal_private.canva_designs SET state = 'ready', synced_artifact_id = pptx, last_synced_at = clock_timestamp(),
      lease_token = NULL, lease_until = NULL, error_code = NULL, updated_at = now(),
      trace = trace || jsonb_build_array(jsonb_build_object('stage','synced','revision',rev,'at',clock_timestamp()))
    WHERE proposal_id = p.id RETURNING * INTO c;
    RETURN jsonb_build_object('http_status', 200, 'body', proposal_private.canva_snapshot(c, d));
  END IF;

  -- fail: keep a still-current design usable; the PPTX/PDF delivery is never touched.
  UPDATE proposal_private.canva_designs SET
    state = CASE WHEN current AND c.edit_url IS NOT NULL THEN 'ready' ELSE 'failed' END,
    error_code = CASE WHEN p_input->>'code' ~ '^[A-Z_]{3,60}$' THEN p_input->>'code' ELSE 'CANVA_FAILED' END,
    lease_token = NULL, lease_until = NULL, updated_at = now(),
    trace = trace || jsonb_build_array(jsonb_build_object('stage','failed','at',clock_timestamp()))
  WHERE proposal_id = p.id RETURNING * INTO c;
  RETURN jsonb_build_object('http_status', 503, 'body', proposal_private.canva_snapshot(c, d));
EXCEPTION WHEN invalid_parameter_value OR invalid_text_representation OR numeric_value_out_of_range OR check_violation THEN
  RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_REQUEST'));
END $$;
REVOKE ALL ON FUNCTION public.canva_api(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION proposal_private.canva_snapshot(proposal_private.canva_designs, proposal_private.delivery_runs) FROM PUBLIC, anon, authenticated;

-- Same backend access as 030 gives every other table and function, when 030's role exists.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'olivesoft_n8n') THEN
    GRANT ALL ON TABLE proposal_private.canva_designs TO olivesoft_n8n;
    CREATE POLICY n8n_backend_access ON proposal_private.canva_designs TO olivesoft_n8n USING (true) WITH CHECK (true);
    GRANT EXECUTE ON FUNCTION public.canva_api(uuid, uuid, text, jsonb) TO olivesoft_n8n;
    GRANT EXECUTE ON FUNCTION proposal_private.canva_snapshot(proposal_private.canva_designs, proposal_private.delivery_runs) TO olivesoft_n8n;
  END IF;
END $$;

COMMIT;
