-- Run only in a disposable database after migrations 006, 007 and 021 (see run_part1.sh).
BEGIN;
DO $$
DECLARE
  v_body text := 'The supplier must provide Java and Spring Boot development. '
    || 'Experience with Azure cloud hosting is desirable. The framework has 14 lots.';
  v_base jsonb := jsonb_build_object(
    'source','ted','external_id','2026-90001','source_url','https://ted.europa.eu/en/notice/-/detail/2026-90001',
    'title','Software development services','organization','Example Agency',
    'summary','Software development and cloud hosting for the agency.',
    'deadline',(current_date+30)::text,'language','fi','it_relevant',true,'source_text',v_body,
    'requirements',jsonb_build_array(
      jsonb_build_object('label','Java and Spring Boot development','quote','must provide Java and Spring Boot development','mandatory',true,'kind','technology'),
      jsonb_build_object('label','Azure cloud hosting experience','quote','Experience with  Azure cloud hosting','mandatory',false,'kind','skill')));
  v_case record; v_repeat record; v_first record; v_again record; v_other record; v_job record; v_lead uuid; v_row public.opportunity_candidates%ROWTYPE;
BEGIN
  SELECT * INTO v_first FROM public.record_discovered_opportunity(v_base);
  IF v_first.status <> 'queued' OR v_first.lead_id IS NULL OR v_first.job_id IS NULL THEN
    RAISE EXCEPTION 'object requirements with verbatim quotes did not enter intake';
  END IF;
  IF (SELECT raw_payload->>'language' FROM public.leads WHERE id=v_first.lead_id) <> 'fi' OR
     (SELECT language FROM public.opportunity_candidates WHERE id=v_first.candidate_id) <> 'fi' THEN
    RAISE EXCEPTION 'language was not stored';
  END IF;
  IF (SELECT extracted->'requirements'->0->>'mandatory' FROM public.leads WHERE id=v_first.lead_id) <> 'true' THEN
    RAISE EXCEPTION 'mandatory flag was lost';
  END IF;

  -- 023: the deadline kind is stored on the candidate and passed to the lead.
  IF to_regclass('public.opportunity_candidates') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_name='opportunity_candidates' AND column_name='deadline_kind') THEN
    SELECT * INTO v_other FROM public.record_discovered_opportunity(v_base || jsonb_build_object(
      'external_id','2026-90004','source_url','https://ted.europa.eu/en/notice/-/detail/2026-90004','deadline_kind','request'));
    IF (SELECT deadline_kind FROM public.opportunity_candidates WHERE id=v_other.candidate_id) IS DISTINCT FROM 'request' OR
       (SELECT raw_payload->>'deadline_kind' FROM public.leads WHERE id=v_other.lead_id) IS DISTINCT FROM 'request' THEN
      RAISE EXCEPTION 'deadline kind was not kept';
    END IF;
  END IF;

  -- A re-scan with an empty extraction keeps the stored requirements and stays queued.
  SELECT * INTO v_again FROM public.record_discovered_opportunity(v_base || jsonb_build_object('requirements','[]'::jsonb,'deadline',NULL));
  SELECT * INTO v_row FROM public.opportunity_candidates WHERE id=v_first.candidate_id;
  IF jsonb_array_length(v_row.requirements) <> 2 OR v_row.deadline IS NULL OR v_again.status <> 'queued' THEN
    RAISE EXCEPTION 'a re-scan replaced good data with emptier values';
  END IF;

  -- Non-IT notices and unverifiable quotes are kept for review, never queued.
  SELECT * INTO v_other FROM public.record_discovered_opportunity(v_base || jsonb_build_object(
    'external_id','2026-90002','source_url','https://ted.europa.eu/en/notice/-/detail/2026-90002','it_relevant',false));
  IF v_other.status <> 'needs_review' OR v_other.lead_id IS NOT NULL OR
     (SELECT review_reason FROM public.opportunity_candidates WHERE id=v_other.candidate_id) <> 'NOT_IT' THEN
    RAISE EXCEPTION 'non-IT notice was not held for review';
  END IF;
  SELECT * INTO v_other FROM public.record_discovered_opportunity(v_base || jsonb_build_object(
    'external_id','2026-90003','source_url','https://ted.europa.eu/en/notice/-/detail/2026-90003',
    'requirements',jsonb_build_array(jsonb_build_object('label','Kubernetes operations','quote','must run Kubernetes clusters','mandatory',true))));
  IF v_other.status <> 'needs_review' OR
     (SELECT review_reason FROM public.opportunity_candidates WHERE id=v_other.candidate_id) <> 'INVALID_REQUIREMENTS' THEN
    RAISE EXCEPTION 'a quote missing from the source was accepted';
  END IF;

  -- First-failing-rule cases are held with an explicit reason, without creating leads/jobs.
  FOR v_case IN SELECT * FROM (VALUES
    ('NO_DEADLINE', jsonb_build_object('deadline',NULL)),
    ('THIN_SOURCE', jsonb_build_object('source_text','Too short')),
    ('NO_REQUIREMENTS', jsonb_build_object('requirements','[]'::jsonb)),
    ('UNKNOWN_BUYER', jsonb_build_object('organization','Unknown buyer'))
  ) AS cases(reason,patch) LOOP
    SELECT * INTO v_other FROM public.record_discovered_opportunity(v_base || v_case.patch || jsonb_build_object(
      'external_id','edge-'||v_case.reason,'source_url','https://example.test/edge/'||v_case.reason));
    SELECT * INTO v_row FROM public.opportunity_candidates WHERE id=v_other.candidate_id;
    IF v_other.status IS DISTINCT FROM 'needs_review' OR v_other.lead_id IS NOT NULL OR v_other.job_id IS NOT NULL OR
       v_row.status IS DISTINCT FROM 'needs_review' OR v_row.review_reason IS DISTINCT FROM v_case.reason THEN
      RAISE EXCEPTION 'Review gate % did not record reason/status or queued a lead: %', v_case.reason, row_to_json(v_row);
    END IF;
    SELECT * INTO v_repeat FROM public.record_discovered_opportunity(v_base || v_case.patch || jsonb_build_object(
      'external_id','edge-'||v_case.reason,'source_url','https://example.test/edge/'||v_case.reason));
    IF v_repeat.candidate_id IS DISTINCT FROM v_other.candidate_id OR v_repeat.status IS DISTINCT FROM 'needs_review' OR
       (SELECT count(*) FROM public.opportunity_candidates WHERE external_id='edge-'||v_case.reason) <> 1 THEN
      RAISE EXCEPTION 'Review gate % replay was not idempotent', v_case.reason;
    END IF;
  END LOOP;

  -- Plain-string requirements stay valid (manual review path) and are no longer mandatory by default.
  IF position($q$WHEN jsonb_typeof(r.value)='string' THEN false$q$ IN
       pg_get_functiondef('public.persist_requirement_matrix(uuid,jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'string requirements are still mandatory by default';
  END IF;

  -- Leases cover a long matching run.
  SELECT * INTO v_job FROM public.claim_pipeline_job();
  IF v_job.id IS NULL OR v_job.lease_until < now() + interval '19 minutes' THEN
    RAISE EXCEPTION 'lease is still too short';
  END IF;

  -- requeue_pipeline_job resets a failed job of an unmatched lead, never a matched one.
  UPDATE public.pipeline_jobs SET state='failed', attempts=3, lease_token=NULL, lease_until=NULL,
    error=jsonb_build_object('message','Retry limit reached') WHERE id=v_job.id;
  UPDATE public.leads SET status='researched' WHERE id=v_job.lead_id;
  SELECT * INTO v_other FROM public.requeue_pipeline_job(v_job.id);
  IF NOT v_other.requeued OR (SELECT attempts FROM public.pipeline_jobs WHERE id=v_job.id) <> 0 OR
     (SELECT state FROM public.pipeline_jobs WHERE id=v_job.id) <> 'queued' THEN
    RAISE EXCEPTION 'failed job of a researched lead was not requeued';
  END IF;
  UPDATE public.pipeline_jobs SET state='failed' WHERE id=v_job.id;
  UPDATE public.leads SET status='matched' WHERE id=v_job.lead_id;
  SELECT * INTO v_other FROM public.requeue_pipeline_job(v_job.id);
  IF v_other.requeued THEN RAISE EXCEPTION 'a matched lead was requeued'; END IF;

  -- Review candidates expire with their deadline.
  UPDATE public.opportunity_candidates SET deadline=current_date-1 WHERE external_id='2026-90002';
  IF public.expire_opportunity_candidates() <> 1 THEN RAISE EXCEPTION 'expiry count is wrong'; END IF;
  IF (SELECT status FROM public.opportunity_candidates WHERE external_id='2026-90002') <> 'expired' THEN
    RAISE EXCEPTION 'expired review candidate was kept';
  END IF;
  RAISE NOTICE '021 assertions passed';
END $$;
ROLLBACK;
