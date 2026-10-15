-- Follow-up: no proposal jobs before explicit opportunity acceptance.
BEGIN;
CREATE OR REPLACE FUNCTION public.queue_pipeline_proposal(p_scope text,p_key text,p_lead uuid)
RETURNS TABLE(job_id uuid,state text,conflict boolean)
LANGUAGE plpgsql AS $$
DECLARE v_job public.pipeline_jobs%ROWTYPE; v_stage text; v_requirements integer;
BEGIN
  IF p_scope IS NULL OR length(p_scope) NOT BETWEEN 1 AND 80 OR
     p_key IS NULL OR length(p_key) NOT BETWEEN 8 AND 200 OR p_lead IS NULL THEN
    RAISE EXCEPTION 'invalid proposal request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_scope || ':proposal:' || p_lead::text,0));
  IF NOT EXISTS(SELECT 1 FROM public.opportunity_acceptances WHERE lead_id=p_lead) THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,true; RETURN;
  END IF;
  SELECT * INTO v_job FROM public.pipeline_jobs j
    WHERE j.scope=p_scope AND j.operation='proposal' AND j.idempotency_key=p_key;
  IF FOUND THEN
    RETURN QUERY SELECT v_job.id,v_job.state,v_job.lead_id<>p_lead;
    RETURN;
  END IF;
  SELECT l.status,jsonb_array_length(coalesce(l.extracted->'requirements','[]'::jsonb))
    INTO v_stage,v_requirements FROM public.leads l WHERE l.id=p_lead FOR UPDATE;
  IF v_stage IS DISTINCT FROM 'matched' AND v_stage IS DISTINCT FROM 'proposal_ready' THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,true;
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.requirement_judgments j WHERE j.lead_id=p_lead)<>v_requirements THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,true;
    RETURN;
  END IF;
  SELECT * INTO v_job FROM public.pipeline_jobs j
    WHERE j.scope=p_scope AND j.operation='proposal' AND j.lead_id=p_lead
    ORDER BY j.created_at DESC LIMIT 1;
  IF FOUND AND v_job.state IN ('queued','running','completed') THEN
    RETURN QUERY SELECT v_job.id,v_job.state,false;
    RETURN;
  END IF;
  IF FOUND AND v_job.state='failed' THEN
    UPDATE public.pipeline_jobs SET state='queued',stage='queued',attempts=0,
      next_retry_at=now(),lease_until=NULL,lease_token=NULL,error=NULL,updated_at=now()
      WHERE id=v_job.id RETURNING * INTO v_job;
    RETURN QUERY SELECT v_job.id,v_job.state,false;
    RETURN;
  END IF;
  INSERT INTO public.pipeline_jobs(lead_id,scope,operation,idempotency_key,request_hash,input)
  VALUES(p_lead,p_scope,'proposal',p_key,encode(digest(p_lead::text,'sha256'),'hex'),jsonb_build_object('lead_id',p_lead))
  RETURNING * INTO v_job;
  RETURN QUERY SELECT v_job.id,v_job.state,false;
END $$;

-- SKIP LOCKED and a fencing token prevent two workers from claiming one job.
COMMIT;
