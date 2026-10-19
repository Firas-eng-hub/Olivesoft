-- Live schema reference captured 2026-10-19 from Supabase project okhntgauzbumgidpuyvx
-- (read-only queries through the Supabase MCP). Reference only: not a migration.
-- All proposal_private tables had 0 rows on capture day and RLS enabled.
--
-- Public functions that touch proposal_private (definitions live in db/migrations 008-015):
--   begin_rfp_ingestion, claim_proposal_foundation_job, company_research_context,
--   finish_proposal_foundation_job, finish_rfp_ingestion, proposal_content_advance,
--   proposal_content_begin, proposal_delivery_advance, proposal_delivery_begin,
--   proposal_foundation_api, proposal_review_load, proposal_review_save, save_company_profile
--
-- Constraints that later plan steps must change on purpose:
--   * artifacts.revision = 1 and path '.../1/<id>' (Canva versions, step 11)
--   * proposals.status has no delivery states (draft, queued, running, failed, foundation_ready)
--   * valid_request() requires exactly 9 keys and rfpArtifactId = null (accept flow, step 2)
--   * rfp_ingestions.original_text <= 262144 bytes (PDF text, step 5)
--   * public.opportunity_acceptances(lead_id, comments, priorities, exclusions, accepted_at,
--     updated_at) already records lead acceptance; queue_pipeline_proposal requires it.

CREATE TABLE proposal_private.artifacts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  kind text NOT NULL,
  bucket text NOT NULL DEFAULT 'olivesoft-proposal-private'::text,
  path text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text NOT NULL,
  verified_at timestamp with time zone,
  template_version text,
  CONSTRAINT artifacts_bucket_check CHECK ((bucket = 'olivesoft-proposal-private'::text)),
  CONSTRAINT artifacts_check CHECK ((path = (((((owner_id)::text || '/'::text) || (proposal_id)::text) || '/1/'::text) || (id)::text))),
  CONSTRAINT artifacts_check1 CHECK ((((kind = 'pptx'::text) AND (mime_type = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'::text)) OR ((kind = 'pdf'::text) AND (mime_type = 'application/pdf'::text)) OR ((kind = 'preview'::text) AND (mime_type = 'image/png'::text)) OR ((kind = 'validation'::text) AND (mime_type = 'application/json'::text)) OR ((kind = 'rfp'::text) AND (mime_type = ANY (ARRAY['application/pdf'::text, 'text/plain'::text, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'::text]))))),
  CONSTRAINT artifacts_kind_check CHECK ((kind = ANY (ARRAY['pptx'::text, 'pdf'::text, 'preview'::text, 'validation'::text, 'rfp'::text]))),
  CONSTRAINT artifacts_revision_check CHECK ((revision = 1)),
  CONSTRAINT artifacts_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
  CONSTRAINT artifacts_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 26214400))),
  CONSTRAINT artifacts_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT artifacts_pkey PRIMARY KEY (id),
  CONSTRAINT artifacts_path_key UNIQUE (path)
);

CREATE TABLE proposal_private.command_keys (
  owner_id uuid NOT NULL,
  key text NOT NULL,
  proposal_id uuid NOT NULL,
  operation text NOT NULL,
  CONSTRAINT command_keys_key_check CHECK (((length(key) >= 8) AND (length(key) <= 200))),
  CONSTRAINT command_keys_operation_check CHECK ((operation = ANY (ARRAY['queue'::text, 'retry'::text]))),
  CONSTRAINT command_keys_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id),
  CONSTRAINT command_keys_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT command_keys_pkey PRIMARY KEY (owner_id, key)
);

CREATE TABLE proposal_private.company_profiles (
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  role text NOT NULL,
  profile jsonb NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT company_profiles_profile_check CHECK ((octet_length((profile)::text) <= 524288)),
  CONSTRAINT company_profiles_role_check CHECK ((role = ANY (ARRAY['client'::text, 'bidder'::text]))),
  CONSTRAINT company_profiles_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT company_profiles_pkey PRIMARY KEY (proposal_id, role)
);

CREATE TABLE proposal_private.content_revisions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  key text NOT NULL,
  command jsonb NOT NULL,
  previous_content jsonb NOT NULL,
  previous_delivery jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT content_revisions_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT content_revisions_pkey PRIMARY KEY (id),
  CONSTRAINT content_revisions_proposal_id_key_key UNIQUE (proposal_id, key)
);

CREATE TABLE proposal_private.content_runs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  key text NOT NULL,
  state text NOT NULL,
  stage text NOT NULL,
  attempts integer NOT NULL,
  lease_token uuid,
  lease_until timestamp with time zone,
  context jsonb NOT NULL,
  checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  result jsonb,
  error text,
  trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT content_runs_attempts_check CHECK (((attempts >= 1) AND (attempts <= 3))),
  CONSTRAINT content_runs_check CHECK (((state = 'running'::text) = ((lease_token IS NOT NULL) AND (lease_until IS NOT NULL)))),
  CONSTRAINT content_runs_check1 CHECK (((state = 'content_ready'::text) = (result IS NOT NULL))),
  CONSTRAINT content_runs_check2 CHECK (((state = 'content_ready'::text) = (stage = 'content_ready'::text))),
  CONSTRAINT content_runs_key_check CHECK (((length(key) >= 8) AND (length(key) <= 120))),
  CONSTRAINT content_runs_stage_check CHECK ((stage = ANY (ARRAY['strategy'::text, 'writing'::text, 'checking'::text, 'failed'::text, 'content_ready'::text]))),
  CONSTRAINT content_runs_state_check CHECK ((state = ANY (ARRAY['running'::text, 'failed'::text, 'content_ready'::text]))),
  CONSTRAINT content_runs_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT content_runs_pkey PRIMARY KEY (id),
  CONSTRAINT content_runs_owner_id_key_key UNIQUE (owner_id, key),
  CONSTRAINT content_runs_proposal_id_key UNIQUE (proposal_id)
);

CREATE TABLE proposal_private.delivery_runs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  key text NOT NULL,
  state text NOT NULL,
  stage text NOT NULL,
  attempts integer NOT NULL,
  artifact_id uuid NOT NULL DEFAULT gen_random_uuid(),
  lease_token uuid,
  lease_until timestamp with time zone,
  error text,
  qa jsonb,
  design_input jsonb,
  trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  pdf_artifact_id uuid NOT NULL DEFAULT gen_random_uuid(),
  CONSTRAINT delivery_runs_attempts_check CHECK (((attempts >= 1) AND (attempts <= 3))),
  CONSTRAINT delivery_runs_check CHECK (((state = 'running'::text) = ((lease_token IS NOT NULL) AND (lease_until IS NOT NULL)))),
  CONSTRAINT delivery_runs_check1 CHECK (((state = 'ready'::text) = (stage = 'ready'::text))),
  CONSTRAINT delivery_runs_key_check CHECK ((key ~ '^[A-Za-z0-9_-]{8,120}$'::text)),
  CONSTRAINT delivery_runs_stage_check CHECK ((stage = ANY (ARRAY['profiles'::text, 'content'::text, 'render'::text, 'upload'::text, 'ready'::text, 'failed'::text]))),
  CONSTRAINT delivery_runs_state_check CHECK ((state = ANY (ARRAY['running'::text, 'failed'::text, 'ready'::text]))),
  CONSTRAINT delivery_runs_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT delivery_runs_pkey PRIMARY KEY (id),
  CONSTRAINT delivery_runs_owner_id_key_key UNIQUE (owner_id, key),
  CONSTRAINT delivery_runs_proposal_id_key UNIQUE (proposal_id)
);

CREATE TABLE proposal_private.events (
  id bigint NOT NULL,
  proposal_id uuid NOT NULL,
  job_id uuid,
  from_state text NOT NULL,
  to_state text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT events_job_id_proposal_id_fkey FOREIGN KEY (job_id, proposal_id) REFERENCES proposal_private.jobs(id, proposal_id),
  CONSTRAINT events_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES proposal_private.proposals(id),
  CONSTRAINT events_pkey PRIMARY KEY (id)
);

CREATE TABLE proposal_private.jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued'::text,
  stage text NOT NULL DEFAULT 'foundation_pending'::text,
  attempts integer NOT NULL DEFAULT 0,
  lease_token uuid,
  lease_until timestamp with time zone,
  checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  error jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT jobs_attempts_check CHECK (((attempts >= 0) AND (attempts <= 3))),
  CONSTRAINT jobs_check CHECK (((state = 'running'::text) = ((lease_token IS NOT NULL) AND (lease_until IS NOT NULL)))),
  CONSTRAINT jobs_check1 CHECK (((state = 'completed'::text) = (stage = 'foundation_ready'::text))),
  CONSTRAINT jobs_stage_check CHECK ((stage = ANY (ARRAY['foundation_pending'::text, 'foundation_running'::text, 'foundation_ready'::text, 'failed'::text]))),
  CONSTRAINT jobs_state_check CHECK ((state = ANY (ARRAY['queued'::text, 'running'::text, 'completed'::text, 'failed'::text]))),
  CONSTRAINT jobs_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT jobs_pkey PRIMARY KEY (id),
  CONSTRAINT jobs_id_proposal_id_key UNIQUE (id, proposal_id),
  CONSTRAINT jobs_proposal_id_key UNIQUE (proposal_id)
);

CREATE TABLE proposal_private.proposal_reviews (
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  version text NOT NULL,
  report jsonb NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT proposal_reviews_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT proposal_reviews_pkey PRIMARY KEY (proposal_id)
);

CREATE TABLE proposal_private.proposals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  create_key text NOT NULL,
  request_hash text NOT NULL,
  request jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT proposals_create_key_check CHECK (((length(create_key) >= 8) AND (length(create_key) <= 200))),
  CONSTRAINT proposals_request_check CHECK (proposal_private.valid_request(request)),
  CONSTRAINT proposals_revision_check CHECK ((revision = 1)),
  CONSTRAINT proposals_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'queued'::text, 'running'::text, 'failed'::text, 'foundation_ready'::text]))),
  CONSTRAINT proposals_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id),
  CONSTRAINT proposals_pkey PRIMARY KEY (id),
  CONSTRAINT proposals_id_owner_id_key UNIQUE (id, owner_id),
  CONSTRAINT proposals_owner_id_create_key_key UNIQUE (owner_id, create_key)
);

CREATE TABLE proposal_private.rfp_ingestions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  key text NOT NULL,
  filename text NOT NULL,
  original_text text NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 1,
  lease_token uuid,
  lease_until timestamp with time zone,
  analysis jsonb,
  error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT rfp_ingestions_attempts_check CHECK (((attempts >= 1) AND (attempts <= 3))),
  CONSTRAINT rfp_ingestions_check CHECK (((status = 'ingesting'::text) = ((lease_token IS NOT NULL) AND (lease_until IS NOT NULL)))),
  CONSTRAINT rfp_ingestions_check1 CHECK (((status = 'analyzed'::text) = (analysis IS NOT NULL))),
  CONSTRAINT rfp_ingestions_key_check CHECK (((length(key) >= 8) AND (length(key) <= 120))),
  CONSTRAINT rfp_ingestions_original_text_check CHECK (((octet_length(original_text) >= 1) AND (octet_length(original_text) <= 262144))),
  CONSTRAINT rfp_ingestions_status_check CHECK ((status = ANY (ARRAY['ingesting'::text, 'failed'::text, 'analyzed'::text]))),
  CONSTRAINT rfp_ingestions_proposal_id_owner_id_fkey FOREIGN KEY (proposal_id, owner_id) REFERENCES proposal_private.proposals(id, owner_id),
  CONSTRAINT rfp_ingestions_pkey PRIMARY KEY (id),
  CONSTRAINT rfp_ingestions_proposal_id_key UNIQUE (proposal_id)
);

CREATE OR REPLACE FUNCTION proposal_private.valid_request(r jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
BEGIN
 IF jsonb_typeof(r) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 RETURN coalesce((SELECT count(*)=9 FROM jsonb_object_keys(r)) AND
   r ?& ARRAY['schemaVersion','title','clientName','bidderName','language','desiredSlideCount','templateVersion','instructions','rfpArtifactId'] AND
   r->'schemaVersion'='1'::jsonb AND
   jsonb_typeof(r->'title')='string' AND length(r->>'title')<=120 AND length(trim(r->>'title'))>=1 AND
   jsonb_typeof(r->'clientName')='string' AND length(r->>'clientName')<=120 AND length(trim(r->>'clientName'))>=1 AND
   jsonb_typeof(r->'bidderName')='string' AND length(r->>'bidderName')<=120 AND length(trim(r->>'bidderName'))>=1 AND
   r->>'language' IN ('en','fr') AND
   r->'desiredSlideCount' IN (SELECT to_jsonb(n) FROM generate_series(1,60) n) AND
   jsonb_typeof(r->'templateVersion')='string' AND length(r->>'templateVersion')<=80 AND length(trim(r->>'templateVersion'))>=1 AND
   jsonb_typeof(r->'instructions')='string' AND length(r->>'instructions')<=4000 AND
   r->'rfpArtifactId'='null'::jsonb,false);
END $function$;

CREATE OR REPLACE FUNCTION public.queue_pipeline_proposal(p_scope text, p_key text, p_lead uuid)
 RETURNS TABLE(job_id uuid, state text, conflict boolean)
 LANGUAGE plpgsql
AS $function$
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
END $function$;
