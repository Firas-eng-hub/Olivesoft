-- 027: orchestration (workflows 07, 09, 24, 26).
-- * Jobs gain operation 'research' (Refresh research for one lead, 09 -> 07 -> 02) and 'draft' (automatic
--   first draft above 70%, queued by 07 after matching with no click). At most one draft job per lead, ever:
--   a unique index, not a UI rule. A failed draft is retried by resetting that same row.
-- * Proposals gain kind draft|accepted. A lead can have one draft and one accepted proposal; accepting keeps
--   the draft as history. Draft progress lives in proposal_private.lead_drafts (same shape as lead_generations).
-- * lead_generation_claim makes Accept idempotent: under one lock per lead and kind, a running (fresh) or ready
--   proposal is returned and no new generation starts. Two concurrent Accepts start at most one.
-- * queue_test_tender_intake replays fixtures (26) through the normal intake as is_test leads.
-- Apply after 017, 021 and 024. Function bodies of 021/017 are patched in place (same pattern as 018/021/023).
BEGIN;

-- ---------- jobs ----------
ALTER TABLE public.pipeline_jobs DROP CONSTRAINT IF EXISTS pipeline_jobs_operation_check;
ALTER TABLE public.pipeline_jobs ADD CONSTRAINT pipeline_jobs_operation_check
  CHECK (operation IN ('intake','proposal','retry','research','draft'));
CREATE UNIQUE INDEX IF NOT EXISTS pipeline_one_draft_per_lead_uq ON public.pipeline_jobs (lead_id) WHERE operation='draft';
CREATE UNIQUE INDEX IF NOT EXISTS pipeline_active_research_uq
  ON public.pipeline_jobs (scope, lead_id) WHERE operation='research' AND state IN ('queued','running');

DO $$
DECLARE def text; patched text;
BEGIN
  def := pg_get_functiondef('public.claim_pipeline_job()'::regprocedure);
  patched := replace(def, $q$operation IN ('intake','retry','proposal')$q$, $q$operation IN ('intake','retry','proposal','research','draft')$q$);
  IF (length(patched)-length(def)) <> 2*length($q$,'research','draft'$q$) THEN
    RAISE EXCEPTION '027: claim_pipeline_job does not match the reviewed contract';
  END IF;
  EXECUTE patched;
END $$;

-- Refresh research for one lead. A repeated click (or key) returns the queued or running job.
CREATE OR REPLACE FUNCTION public.queue_pipeline_research(p_scope text, p_key text, p_lead uuid)
RETURNS TABLE(job_id uuid, state text, conflict boolean, existing boolean)
LANGUAGE plpgsql AS $$
DECLARE v_job public.pipeline_jobs%ROWTYPE;
BEGIN
  IF p_scope IS NULL OR length(p_scope) NOT BETWEEN 1 AND 80 OR
     p_key IS NULL OR length(p_key) NOT BETWEEN 8 AND 200 OR p_lead IS NULL THEN
    RAISE EXCEPTION 'invalid research request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_scope || ':research:' || p_lead::text,0));
  SELECT * INTO v_job FROM public.pipeline_jobs j WHERE j.scope=p_scope AND j.operation='research' AND j.idempotency_key=p_key;
  IF FOUND THEN RETURN QUERY SELECT v_job.id,v_job.state,v_job.lead_id<>p_lead,true; RETURN; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.leads l WHERE l.id=p_lead AND NOT l.is_test AND l.status<>'detected') THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,true,false; RETURN;
  END IF;
  SELECT * INTO v_job FROM public.pipeline_jobs j
    WHERE j.scope=p_scope AND j.operation='research' AND j.lead_id=p_lead AND j.state IN ('queued','running') LIMIT 1;
  IF FOUND THEN RETURN QUERY SELECT v_job.id,v_job.state,false,true; RETURN; END IF;
  INSERT INTO public.pipeline_jobs(lead_id,scope,operation,idempotency_key,request_hash,input)
  VALUES(p_lead,p_scope,'research',p_key,encode(digest('research:'||p_lead::text,'sha256'),'hex'),jsonb_build_object('lead_id',p_lead))
  RETURNING * INTO v_job;
  RETURN QUERY SELECT v_job.id,v_job.state,false,false;
END $$;

-- Automatic first draft: only for a matched, non-test lead in the pipeline with a fit strictly above 70%
-- that has not been accepted yet. The unique index makes a second call (or a race) a no-op.
CREATE OR REPLACE FUNCTION public.queue_auto_draft(p_lead uuid)
RETURNS TABLE(job_id uuid, state text, queued boolean, reason text)
LANGUAGE plpgsql AS $$
DECLARE v_job public.pipeline_jobs%ROWTYPE; v_fit integer; v_status text; v_test boolean;
BEGIN
  IF p_lead IS NULL THEN RAISE EXCEPTION 'invalid draft request' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('team:draft:' || p_lead::text,0));
  SELECT * INTO v_job FROM public.pipeline_jobs j WHERE j.operation='draft' AND j.lead_id=p_lead;
  IF FOUND THEN RETURN QUERY SELECT v_job.id,v_job.state,false,'ALREADY_QUEUED'::text; RETURN; END IF;
  SELECT l.status,l.is_test,a.fit_score INTO v_status,v_test,v_fit
    FROM public.leads l LEFT JOIN public.opportunity_assessments a ON a.lead_id=l.id WHERE l.id=p_lead;
  IF v_status IS NULL THEN RETURN QUERY SELECT NULL::uuid,NULL::text,false,'LEAD_NOT_FOUND'::text; RETURN; END IF;
  IF v_test THEN RETURN QUERY SELECT NULL::uuid,NULL::text,false,'TEST_LEAD'::text; RETURN; END IF;
  IF v_status NOT IN ('matched','proposal_ready') THEN RETURN QUERY SELECT NULL::uuid,NULL::text,false,'NOT_MATCHED'::text; RETURN; END IF;
  IF v_fit IS NULL OR v_fit <= 70 THEN RETURN QUERY SELECT NULL::uuid,NULL::text,false,'FIT_NOT_ABOVE_70'::text; RETURN; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.opportunity_pipeline p WHERE p.lead_id=p_lead) THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,false,'NOT_IN_PIPELINE'::text; RETURN;
  END IF;
  IF EXISTS(SELECT 1 FROM public.opportunity_acceptances a WHERE a.lead_id=p_lead) THEN
    RETURN QUERY SELECT NULL::uuid,NULL::text,false,'ALREADY_ACCEPTED'::text; RETURN;
  END IF;
  INSERT INTO public.pipeline_jobs(lead_id,scope,operation,idempotency_key,request_hash,input)
  VALUES(p_lead,'team','draft','draft:'||p_lead::text,encode(digest('draft:'||p_lead::text,'sha256'),'hex'),
    jsonb_build_object('lead_id',p_lead,'mode','draft'))
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_job;
  IF v_job.id IS NULL THEN
    SELECT * INTO v_job FROM public.pipeline_jobs j WHERE j.operation='draft' AND j.lead_id=p_lead;
    RETURN QUERY SELECT v_job.id,v_job.state,false,'ALREADY_QUEUED'::text; RETURN;
  END IF;
  RETURN QUERY SELECT v_job.id,v_job.state,true,NULL::text;
END $$;

-- Explicit, safe draft retry: resets the one draft job of the lead when it (or its generation) failed.
CREATE OR REPLACE FUNCTION public.queue_draft_retry(p_lead uuid)
RETURNS TABLE(job_id uuid, state text, requeued boolean, reason text)
LANGUAGE plpgsql AS $$
DECLARE v_job public.pipeline_jobs%ROWTYPE; v_gen text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('team:draft:' || p_lead::text,0));
  SELECT * INTO v_job FROM public.pipeline_jobs j WHERE j.operation='draft' AND j.lead_id=p_lead FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT NULL::uuid,NULL::text,false,'NO_DRAFT'::text; RETURN; END IF;
  SELECT s.state INTO v_gen FROM public.lead_draft_status(ARRAY[p_lead]) s;
  IF v_job.state IN ('queued','running') OR (v_job.state='completed' AND v_gen IS DISTINCT FROM 'failed') THEN
    RETURN QUERY SELECT v_job.id,v_job.state,false,'NOT_FAILED'::text; RETURN;
  END IF;
  UPDATE public.pipeline_jobs SET state='queued',stage='queued',attempts=0,next_retry_at=now(),
    lease_until=NULL,lease_token=NULL,error=NULL,updated_at=now() WHERE id=v_job.id RETURNING * INTO v_job;
  RETURN QUERY SELECT v_job.id,v_job.state,true,NULL::text;
END $$;

-- ---------- proposals: draft | accepted ----------
ALTER TABLE proposal_private.proposals ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'accepted';
ALTER TABLE proposal_private.proposals DROP CONSTRAINT IF EXISTS proposals_kind_check;
ALTER TABLE proposal_private.proposals ADD CONSTRAINT proposals_kind_check CHECK (kind IN ('draft','accepted'));
DO $$
DECLARE c text;
BEGIN
  -- 017 declared lead_id UNIQUE; a lead now has at most one proposal per kind.
  FOR c IN SELECT con.conname FROM pg_constraint con
    WHERE con.conrelid='proposal_private.proposals'::regclass AND con.contype='u'
      AND con.conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='proposal_private.proposals'::regclass AND attname='lead_id')]
  LOOP EXECUTE format('ALTER TABLE proposal_private.proposals DROP CONSTRAINT %I', c); END LOOP;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS proposals_lead_kind_uq ON proposal_private.proposals (lead_id, kind) WHERE lead_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS proposal_private.lead_drafts(
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id),
  proposal_id uuid REFERENCES proposal_private.proposals(id),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','ready','failed')),
  stage text NOT NULL DEFAULT 'seeding' CHECK (stage IN ('seeding','rfp','generating','ready','failed')),
  error text CHECK (error IS NULL OR length(error) <= 200),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE proposal_private.lead_drafts ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE def text; patched text; draft text;
BEGIN
  -- Line endings depend on how the migration files were checked out; anchors compare without CR.
  def := replace(pg_get_functiondef('public.proposal_seed_from_lead(uuid)'::regprocedure), E'', '');
  -- Accepted seed: only the accepted proposal of the lead, never its draft.
  patched := replace(def, $q$SELECT * INTO p FROM proposal_private.proposals WHERE lead_id=p_lead;$q$,
                          $q$SELECT * INTO p FROM proposal_private.proposals WHERE lead_id=p_lead AND kind='accepted';$q$);
  patched := replace(patched, $q$UPDATE proposal_private.proposals SET lead_id=p_lead WHERE$q$,
                              $q$UPDATE proposal_private.proposals SET lead_id=p_lead,kind='accepted' WHERE$q$);
  IF position($q$AND kind='accepted';$q$ IN patched)=0 OR position($q$kind='accepted' WHERE$q$ IN patched)=0 THEN
    RAISE EXCEPTION '027: proposal_seed_from_lead does not match the reviewed contract';
  END IF;
  -- Draft seed: same request (language, template, slide count) with default guidance, no acceptance needed.
  draft := replace(patched, 'FUNCTION public.proposal_seed_from_lead(p_lead uuid)', 'FUNCTION public.proposal_seed_draft_from_lead(p_lead uuid)');
  draft := replace(draft, replace($q$SELECT * INTO a FROM public.opportunity_acceptances WHERE lead_id=p_lead;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','NOT_ACCEPTED'); END IF;$q$, E'', ''),
    replace($q$IF NOT EXISTS(SELECT 1 FROM public.opportunity_pipeline op JOIN public.opportunity_assessments s ON s.lead_id=op.lead_id
    WHERE op.lead_id=p_lead AND s.fit_score>70) THEN RETURN jsonb_build_object('ok',false,'code','NOT_DRAFT_ELIGIBLE'); END IF;$q$, E'', ''));
  draft := replace(draft, $q$AND kind='accepted';$q$, $q$AND kind='draft';$q$);
  draft := replace(draft, $q$'idempotencyKey','lead-'||p_lead::text$q$, $q$'idempotencyKey','draft-'||p_lead::text$q$);
  draft := replace(draft, $q$kind='accepted' WHERE$q$, $q$kind='draft' WHERE$q$);
  draft := replace(draft, $q$INSERT INTO proposal_private.lead_generations(lead_id,proposal_id)$q$, $q$INSERT INTO proposal_private.lead_drafts(lead_id,proposal_id)$q$);
  IF position('proposal_seed_draft_from_lead' IN draft)=0 OR position('NOT_DRAFT_ELIGIBLE' IN draft)=0 OR position($q$'draft-'||p_lead$q$ IN draft)=0
     OR position($q$kind='draft' WHERE$q$ IN draft)=0 OR position('lead_drafts(lead_id,proposal_id)' IN draft)=0 OR position('NOT_ACCEPTED' IN draft)>0 THEN
    RAISE EXCEPTION '027: draft seed not fully derived';
  END IF;
  EXECUTE patched;
  EXECUTE draft;
END $$;

CREATE OR REPLACE FUNCTION public.proposal_seed_from_lead(p_lead uuid, p_kind text)
RETURNS jsonb LANGUAGE sql SET search_path TO 'pg_catalog','public' AS $$
  SELECT CASE p_kind WHEN 'accepted' THEN public.proposal_seed_from_lead(p_lead)
    WHEN 'draft' THEN public.proposal_seed_draft_from_lead(p_lead) || '{"kind":"draft"}'::jsonb
    ELSE jsonb_build_object('ok',false,'code','INVALID_KIND') END
$$;

CREATE OR REPLACE FUNCTION public.lead_draft_status(p_leads uuid[])
RETURNS TABLE(lead_id uuid, proposal_id uuid, language text, state text, stage text, error text, attempts integer,
  rfp_status text, delivery_state text, delivery_stage text, delivery_error text,
  pptx_artifact_id uuid, pdf_artifact_id uuid, updated_at timestamptz)
LANGUAGE sql STABLE SET search_path TO 'pg_catalog','public' AS $$
  SELECT g.lead_id, p.id, p.request->>'language',
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state='failed' OR r.status='failed' THEN 'failed' ELSE g.state END,
    CASE WHEN d.state='ready' THEN 'ready' WHEN d.state IS NOT NULL THEN d.stage ELSE g.stage END,
    coalesce(d.error, r.error, g.error), g.attempts, r.status, d.state, d.stage, d.error,
    CASE WHEN d.state='ready' THEN d.artifact_id END, CASE WHEN d.state='ready' THEN d.pdf_artifact_id END,
    greatest(g.updated_at, d.updated_at, r.updated_at)
  FROM proposal_private.lead_drafts g
  LEFT JOIN proposal_private.proposals p ON p.id=g.proposal_id
  LEFT JOIN proposal_private.rfp_ingestions r ON r.proposal_id=p.id
  LEFT JOIN proposal_private.delivery_runs d ON d.proposal_id=p.id
  WHERE g.lead_id = ANY(p_leads)
$$;

CREATE OR REPLACE FUNCTION public.lead_generation_mark_kind(p_lead uuid, p_kind text, p_state text, p_stage text, p_error text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $$
DECLARE g proposal_private.lead_drafts%ROWTYPE;
BEGIN
  IF p_kind='accepted' THEN RETURN public.lead_generation_mark(p_lead,p_state,p_stage,p_error) || '{"kind":"accepted"}'::jsonb; END IF;
  IF p_kind IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'invalid proposal kind' USING ERRCODE='22023'; END IF;
  INSERT INTO proposal_private.lead_drafts(lead_id,state,stage,error,attempts)
    VALUES(p_lead,p_state,p_stage,left(p_error,200),CASE WHEN p_stage='seeding' THEN 1 ELSE 0 END)
  ON CONFLICT (lead_id) DO UPDATE SET state=excluded.state,stage=excluded.stage,error=excluded.error,
    attempts=LEAST(proposal_private.lead_drafts.attempts+CASE WHEN excluded.stage='seeding' THEN 1 ELSE 0 END,20),updated_at=now()
  RETURNING * INTO g;
  RETURN to_jsonb(g) || '{"kind":"draft"}'::jsonb;
END $$;

-- Idempotent start of a generation (Accept, retry, automatic draft). A ready proposal, or one whose progress
-- is running with progress in the last 20 minutes, is returned with proceed=false; otherwise (none, seeded only,
-- failed or stale) the run is marked started.
CREATE OR REPLACE FUNCTION public.lead_generation_claim(p_lead uuid, p_kind text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'pg_catalog','public' AS $$
DECLARE s record; m jsonb;
BEGIN
  IF p_lead IS NULL OR p_kind NOT IN ('draft','accepted') THEN RAISE EXCEPTION 'invalid generation claim' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('lead-generation:'||p_kind||':'||p_lead::text,0));
  IF p_kind='accepted' THEN SELECT * INTO s FROM public.lead_proposal_status(ARRAY[p_lead]);
  ELSE SELECT * INTO s FROM public.lead_draft_status(ARRAY[p_lead]); END IF;
  IF s.lead_id IS NOT NULL AND (s.state='ready' OR (s.state='running' AND s.updated_at > now()-interval '20 minutes')) THEN
    RETURN jsonb_build_object('proceed',false,'kind',p_kind,'lead_id',p_lead,'proposal_id',s.proposal_id,'state',s.state,'stage',s.stage);
  END IF;
  m := public.lead_generation_mark_kind(p_lead,p_kind,'running','seeding');
  RETURN jsonb_build_object('proceed',true,'kind',p_kind,'lead_id',p_lead,'proposal_id',m->'proposal_id','state','running','stage','seeding');
END $$;

-- ---------- simulated feed (26) ----------
CREATE OR REPLACE FUNCTION public.queue_test_tender_intake(p_key text, p_input jsonb)
RETURNS TABLE(job_id uuid, lead_id uuid, status text, conflict boolean, is_test boolean)
LANGUAGE plpgsql AS $$
DECLARE r record;
BEGIN
  IF p_key !~ '^simfeed-T-[0-9]{3}-[0-9a-f]{16}$' OR coalesce(p_input->>'source_url','') !~ '^https://fixtures\.olivesoft\.invalid/' THEN
    RAISE EXCEPTION 'invalid simulated intake' USING ERRCODE='22023';
  END IF;
  SELECT * INTO r FROM public.queue_tender_intake('simulated', p_key, p_input);
  -- Scope 'simulated' keeps fixture identities apart from team leads; only those leads are flagged.
  UPDATE public.leads l SET is_test=true WHERE l.id=r.lead_id
    AND EXISTS(SELECT 1 FROM public.pipeline_lead_identities i WHERE i.lead_id=l.id AND i.identity LIKE 'simulated:%');
  RETURN QUERY SELECT r.job_id, r.lead_id, r.status, r.conflict, (SELECT l.is_test FROM public.leads l WHERE l.id=r.lead_id);
END $$;

REVOKE ALL ON FUNCTION public.queue_pipeline_research(text,text,uuid), public.queue_auto_draft(uuid), public.queue_draft_retry(uuid),
  public.proposal_seed_from_lead(uuid,text), public.proposal_seed_draft_from_lead(uuid), public.lead_draft_status(uuid[]),
  public.lead_generation_mark_kind(uuid,text,text,text,text), public.lead_generation_claim(uuid,text), public.queue_test_tender_intake(text,jsonb) FROM PUBLIC;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF to_regrole(role_name) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.queue_pipeline_research(text,text,uuid), public.queue_auto_draft(uuid), public.queue_draft_retry(uuid), public.proposal_seed_from_lead(uuid,text), public.proposal_seed_draft_from_lead(uuid), public.lead_draft_status(uuid[]), public.lead_generation_mark_kind(uuid,text,text,text,text), public.lead_generation_claim(uuid,text), public.queue_test_tender_intake(text,jsonb) FROM %I',role_name);
      EXECUTE format('REVOKE ALL ON proposal_private.lead_drafts FROM %I',role_name);
    END IF;
  END LOOP;
END $$;
COMMIT;
