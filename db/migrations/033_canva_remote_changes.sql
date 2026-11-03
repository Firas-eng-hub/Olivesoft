-- 033: detect edits made in Canva. Additive.
-- * canva_designs.remote_updated_at is the design's own updated_at (Unix seconds, from Canva) recorded at the last
--   import or sync. A new read-only operation `check` lets n8n compare it with Canva's current value, so the dashboard
--   can offer "update from Canva" when the two differ. Refreshing an old edit link keeps the baseline.
-- * canva_api is replaced in place (same signature, grants kept).
-- Apply after 032.
BEGIN;
ALTER TABLE proposal_private.canva_designs
  ADD COLUMN IF NOT EXISTS remote_updated_at bigint CHECK (remote_updated_at BETWEEN 0 AND 4102444800);

CREATE OR REPLACE FUNCTION public.canva_api(p_actor uuid, p_proposal uuid, p_operation text, p_input jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO 'pg_catalog','public' AS $$
DECLARE p proposal_private.proposals%ROWTYPE; d proposal_private.delivery_runs%ROWTYPE;
  c proposal_private.canva_designs%ROWTYPE; a proposal_private.artifacts%ROWTYPE;
  k text := p_input->>'idempotencyKey'; mode text; rev integer; pptx uuid; pdf uuid; current boolean;
BEGIN
  IF NOT proposal_private.actor_allowed(p_actor) THEN
    RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
  IF p_operation IS NULL OR p_operation NOT IN ('get','check','open','sync','job','opened','synced','fail') THEN RAISE invalid_parameter_value; END IF;
  -- Same proposal-first locking order as delivery and review. Claims also take one global lock.
  IF p_operation IN ('open','sync') THEN PERFORM pg_advisory_xact_lock(hashtext('olivesoft-canva-run')); END IF;
  SELECT * INTO p FROM proposal_private.proposals WHERE id = p_proposal AND owner_id = p_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
  SELECT * INTO d FROM proposal_private.delivery_runs WHERE proposal_id = p.id FOR UPDATE;
  SELECT * INTO c FROM proposal_private.canva_designs WHERE proposal_id = p.id FOR UPDATE;
  current := c.design_id IS NOT NULL AND d.artifact_id IN (c.base_artifact_id, c.synced_artifact_id);

  IF p_operation = 'get' THEN
    RETURN jsonb_build_object('http_status',200,'body',proposal_private.canva_snapshot(c, d)); END IF;

  -- check: read-only. n8n compares Canva's updated_at for the current design with remote_updated_at.
  IF p_operation = 'check' THEN
    IF current AND c.state = 'ready' THEN
      RETURN jsonb_build_object('http_status',200,'check',true,'design_id',c.design_id,'remote_updated_at',c.remote_updated_at,
        'body',proposal_private.canva_snapshot(c, d)); END IF;
    RETURN jsonb_build_object('http_status',200,'body',proposal_private.canva_snapshot(c, d));
  END IF;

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
      remote_updated_at = CASE WHEN mode = 'import' THEN NULL ELSE t.remote_updated_at END,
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
    IF p_input->>'remoteUpdatedAt' IS NOT NULL AND p_input->>'remoteUpdatedAt' !~ '^[0-9]{1,10}$' THEN RAISE invalid_parameter_value; END IF;
    -- A refresh keeps the baseline: edits made before the link was renewed must still show as pending.
    UPDATE proposal_private.canva_designs SET state = 'ready', design_id = p_input->>'designId', edit_url = p_input->>'editUrl',
      remote_updated_at = CASE WHEN p_input->>'remoteUpdatedAt' IS NOT NULL THEN (p_input->>'remoteUpdatedAt')::bigint ELSE remote_updated_at END,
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
    IF p_input->>'remoteUpdatedAt' IS NOT NULL AND p_input->>'remoteUpdatedAt' !~ '^[0-9]{1,10}$' THEN RAISE invalid_parameter_value; END IF;
    UPDATE proposal_private.canva_designs SET state = 'ready', synced_artifact_id = pptx, last_synced_at = clock_timestamp(),
      remote_updated_at = CASE WHEN p_input->>'remoteUpdatedAt' IS NOT NULL THEN (p_input->>'remoteUpdatedAt')::bigint ELSE remote_updated_at END,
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

COMMIT;
