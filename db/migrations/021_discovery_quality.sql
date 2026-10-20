-- 021: discovery and matching quality (Part 1 review, 2026-10-20).
-- * Discovered requirements may be objects {label, quote, mandatory, kind}: label is a short capability
--   statement, quote is verbatim source text. A requirement is mandatory only when the source says so;
--   plain-string requirements are no longer mandatory by default (they were procedural sentences).
-- * Candidates record language, IT relevance and a review reason; non-IT notices are not queued.
-- * A re-scan never replaces requirements, deadline or buyer with emptier values.
-- * Leases are 20 minutes: matching 15-20 requirements took longer than 5 minutes, so other workers
--   re-claimed the running job until it failed with "Retry limit reached".
-- * requeue_pipeline_job resets a failed intake/retry job whose lead is not matched yet.
-- * Lead proposals use the offer's detected language: French when the offer is French, else English.
BEGIN;

ALTER TABLE public.opportunity_candidates
  ADD COLUMN IF NOT EXISTS language text CHECK (language IS NULL OR language ~ '^[a-z]{2}$'),
  ADD COLUMN IF NOT EXISTS it_relevant boolean,
  ADD COLUMN IF NOT EXISTS review_reason text;

CREATE OR REPLACE FUNCTION public.discovery_text(p_text text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(btrim(regexp_replace(coalesce(p_text,''), '\s+', ' ', 'g')))
$$;

CREATE OR REPLACE FUNCTION public.record_discovered_opportunity(p_candidate jsonb)
RETURNS TABLE(candidate_id uuid, lead_id uuid, status text, job_id uuid)
LANGUAGE plpgsql AS $$
DECLARE
  v_source text := lower(p_candidate->>'source');
  v_external_id text := trim(coalesce(p_candidate->>'external_id', ''));
  v_url text := trim(coalesce(p_candidate->>'source_url', ''));
  v_title text := trim(coalesce(p_candidate->>'title', ''));
  v_org text := trim(coalesce(p_candidate->>'organization', ''));
  v_summary text := trim(coalesce(p_candidate->>'summary', ''));
  v_body text := coalesce(p_candidate->>'source_text', '');
  v_requirements jsonb := coalesce(p_candidate->'requirements', '[]'::jsonb);
  v_language text := CASE WHEN p_candidate->>'language' ~ '^[a-z]{2}$' THEN p_candidate->>'language' END;
  v_relevant boolean := CASE p_candidate->>'it_relevant' WHEN 'true' THEN true WHEN 'false' THEN false END;
  v_deadline date;
  v_reason text;
  v_row public.opportunity_candidates%ROWTYPE;
  v_intake record;
BEGIN
  IF jsonb_typeof(p_candidate) IS DISTINCT FROM 'object' OR
     v_source NOT IN ('ted', 'tavily', 'serpapi') OR
     length(v_external_id) NOT BETWEEN 1 AND 500 OR
     length(v_url) NOT BETWEEN 12 AND 1000 OR v_url !~ '^https://' OR
     length(v_title) NOT BETWEEN 4 AND 180 OR
     length(v_org) NOT BETWEEN 2 AND 120 OR
     length(v_summary) NOT BETWEEN 12 AND 1000 OR
     jsonb_typeof(v_requirements) IS DISTINCT FROM 'array' OR
     jsonb_array_length(v_requirements) > 50 THEN
    RAISE EXCEPTION 'invalid discovered opportunity' USING ERRCODE = '22023';
  END IF;
  IF p_candidate->>'deadline' ~ '^\d{4}-\d{2}-\d{2}$' THEN
    v_deadline := (p_candidate->>'deadline')::date;
  END IF;
  -- First failing rule wins; NULL means the candidate can enter intake.
  v_reason := CASE
    WHEN v_deadline IS NOT NULL AND v_deadline < current_date THEN 'EXPIRED'
    WHEN v_relevant IS FALSE THEN 'NOT_IT'
    WHEN v_org IN ('Review source', 'Unknown buyer') THEN 'UNKNOWN_BUYER'
    WHEN v_deadline IS NULL THEN 'NO_DEADLINE'
    WHEN length(v_summary) > 700 OR length(v_body) < 20 THEN 'THIN_SOURCE'
    WHEN jsonb_array_length(v_requirements) = 0 THEN 'NO_REQUIREMENTS'
    WHEN EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_requirements) r(value)
      WHERE CASE jsonb_typeof(r.value)
        WHEN 'string' THEN length(trim(r.value #>> '{}')) NOT BETWEEN 4 AND 500 OR
          position(public.discovery_text(r.value #>> '{}') IN public.discovery_text(v_body)) = 0
        WHEN 'object' THEN length(trim(coalesce(r.value->>'label', ''))) NOT BETWEEN 4 AND 300 OR
          length(trim(coalesce(r.value->>'quote', ''))) NOT BETWEEN 4 AND 500 OR
          position(public.discovery_text(r.value->>'quote') IN public.discovery_text(v_body)) = 0 OR
          coalesce(jsonb_typeof(r.value->'mandatory'), 'boolean') <> 'boolean'
        ELSE true END
    ) THEN 'INVALID_REQUIREMENTS'
  END;
  PERFORM pg_advisory_xact_lock(hashtextextended('discovery:' || v_source || ':' || v_external_id, 0));
  INSERT INTO public.opportunity_candidates AS c
    (source, external_id, source_url, title, organization, summary, published_at,
     deadline, requirements, extraction_evidence, status, language, it_relevant, review_reason)
  VALUES
    (v_source, v_external_id, v_url, v_title, v_org, v_summary,
     CASE WHEN p_candidate->>'published_at' ~ '^\d{4}-\d{2}-\d{2}$'
       THEN (p_candidate->>'published_at')::date ELSE NULL END,
     v_deadline, v_requirements,
     coalesce(p_candidate->'extraction_evidence', '[]'::jsonb),
     CASE WHEN v_reason = 'EXPIRED' THEN 'expired' WHEN v_reason IS NULL THEN 'queued' ELSE 'needs_review' END,
     v_language, v_relevant, v_reason)
  ON CONFLICT (source, external_id) DO UPDATE SET
    last_seen_at = now(),
    source_url = excluded.source_url,
    title = excluded.title,
    organization = CASE WHEN excluded.organization IN ('Review source', 'Unknown buyer')
      THEN c.organization ELSE excluded.organization END,
    summary = excluded.summary,
    published_at = coalesce(excluded.published_at, c.published_at),
    deadline = coalesce(excluded.deadline, c.deadline),
    requirements = CASE WHEN c.lead_id IS NOT NULL OR jsonb_array_length(excluded.requirements) = 0
      THEN c.requirements ELSE excluded.requirements END,
    extraction_evidence = CASE WHEN c.lead_id IS NOT NULL OR jsonb_array_length(excluded.requirements) = 0
      THEN c.extraction_evidence ELSE excluded.extraction_evidence END,
    language = coalesce(excluded.language, c.language),
    it_relevant = coalesce(excluded.it_relevant, c.it_relevant),
    review_reason = CASE WHEN c.lead_id IS NOT NULL THEN NULL ELSE excluded.review_reason END,
    status = CASE WHEN c.lead_id IS NOT NULL THEN 'queued' ELSE excluded.status END
  RETURNING * INTO v_row;
  IF v_reason IS NULL AND v_row.lead_id IS NULL THEN
    SELECT * INTO v_intake FROM public.queue_tender_intake(
      'team', 'discovery:' || encode(digest(v_source || ':' || v_external_id, 'sha256'), 'hex'),
      jsonb_build_object('title',left(v_title,100),'organization',left(v_org,80),'summary',v_summary,
        'requirements',v_requirements,'deadline',v_deadline,'source',v_source,'source_url',v_url,
        'language',v_language));
    IF v_intake.conflict THEN
      RAISE EXCEPTION 'discovery intake key conflict' USING ERRCODE = '23505';
    END IF;
    UPDATE public.opportunity_candidates SET lead_id = v_intake.lead_id, status = 'queued'
      WHERE id = v_row.id;
    RETURN QUERY SELECT v_row.id, v_intake.lead_id, 'queued'::text, v_intake.job_id;
  ELSE
    RETURN QUERY SELECT v_row.id, v_row.lead_id, v_row.status, NULL::uuid;
  END IF;
END $$;

-- Candidates waiting for review expire with their deadline; scans only look back a few days.
CREATE OR REPLACE FUNCTION public.expire_opportunity_candidates()
RETURNS integer LANGUAGE sql AS $$
  WITH expired AS (
    UPDATE public.opportunity_candidates SET status = 'expired', review_reason = 'EXPIRED'
    WHERE status = 'needs_review' AND lead_id IS NULL AND deadline < current_date
    RETURNING 1)
  SELECT count(*)::integer FROM expired
$$;

-- Function bodies below are patched in place (same pattern as 018) so they keep every other rule.
DO $$
DECLARE f record; def text; patched text;
BEGIN
  -- Plain-string requirements are not mandatory unless stated (05 sends the same default).
  SELECT p.oid INTO f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='persist_requirement_matrix';
  def := pg_get_functiondef(f.oid);
  patched := replace(def, $q$CASE WHEN jsonb_typeof(r.value)='string' THEN true$q$,
                          $q$CASE WHEN jsonb_typeof(r.value)='string' THEN false$q$);
  patched := replace(patched, $q$ELSE coalesce((r.value->>'mandatory')::boolean,true) END$q$,
                              $q$ELSE coalesce((r.value->>'mandatory')::boolean,false) END$q$);
  patched := replace(patched, $q$coalesce((v_row->>'mandatory')::boolean,true) IS DISTINCT FROM v_mandatory$q$,
                              $q$coalesce((v_row->>'mandatory')::boolean,false) IS DISTINCT FROM v_mandatory$q$);
  IF patched = def OR patched LIKE '%THEN true%ELSE coalesce((r.value%' THEN
    RAISE EXCEPTION '021: persist_requirement_matrix not patched';
  END IF;
  EXECUTE patched;

  FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('claim_pipeline_job','complete_pipeline_stage') LOOP
    def := pg_get_functiondef(f.oid);
    patched := replace(def, $q$interval '5 minutes'$q$, $q$interval '20 minutes'$q$);
    IF patched = def THEN RAISE EXCEPTION '021: no lease to extend in %', f.oid::regprocedure; END IF;
    EXECUTE patched;
  END LOOP;

  SELECT p.oid INTO f FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='proposal_seed_from_lead';
  IF f.oid IS NOT NULL THEN
    def := pg_get_functiondef(f.oid);
    patched := replace(def, $q$proposal_private.offer_language(concat_ws(' ',l.title,l.extracted->>'summary'))$q$,
      $q$CASE WHEN l.raw_payload->>'language'='fr' THEN 'fr' WHEN l.raw_payload->>'language' ~ '^[a-z]{2}$' THEN 'en' ELSE proposal_private.offer_language(concat_ws(' ',l.title,l.extracted->>'summary')) END$q$);
    IF patched = def THEN RAISE EXCEPTION '021: proposal_seed_from_lead language not patched'; END IF;
    EXECUTE patched;
  END IF;
END $$;

-- Reset a job that failed before matching finished (e.g. on lease expiry). Matched or later leads
-- are never re-run; the reset is idempotent.
CREATE OR REPLACE FUNCTION public.requeue_pipeline_job(p_job uuid)
RETURNS TABLE(job_id uuid, state text, requeued boolean)
LANGUAGE plpgsql AS $$
DECLARE v_job public.pipeline_jobs%ROWTYPE; v_stage text;
BEGIN
  SELECT * INTO v_job FROM public.pipeline_jobs j WHERE j.id = p_job FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown job' USING ERRCODE = '22023'; END IF;
  SELECT l.status INTO v_stage FROM public.leads l WHERE l.id = v_job.lead_id;
  IF v_job.operation NOT IN ('intake', 'retry') OR v_job.state <> 'failed' OR
     v_stage NOT IN ('detected', 'researched', 'failed') THEN
    RETURN QUERY SELECT v_job.id, v_job.state, false;
    RETURN;
  END IF;
  UPDATE public.pipeline_jobs SET state = 'queued', attempts = 0, next_retry_at = now(),
    lease_until = NULL, lease_token = NULL, error = NULL, updated_at = now()
    WHERE id = p_job;
  RETURN QUERY SELECT p_job, 'queued'::text, true;
END $$;

REVOKE ALL ON FUNCTION public.record_discovered_opportunity(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expire_opportunity_candidates() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.requeue_pipeline_job(uuid) FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.record_discovered_opportunity(jsonb), public.expire_opportunity_candidates(), public.requeue_pipeline_job(uuid) FROM %I', role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
