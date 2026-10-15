-- Phase 1 only. Additive; requires Supabase auth.users and auth.uid().
-- Separate private tables prevent leakage through existing team-wide APIs.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA proposal_private;
REVOKE ALL ON SCHEMA proposal_private FROM PUBLIC,anon;
CREATE TABLE proposal_private.proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id),
  revision integer NOT NULL DEFAULT 1 CHECK(revision=1),
  create_key text NOT NULL CHECK(length(create_key) BETWEEN 8 AND 200),
  request_hash text NOT NULL, request jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','queued','running','failed','foundation_ready')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(owner_id,create_key), UNIQUE(id,owner_id)
);
CREATE INDEX ON proposal_private.proposals(owner_id,created_at DESC,id);
CREATE TABLE proposal_private.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL, owner_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','completed','failed')),
  stage text NOT NULL DEFAULT 'foundation_pending' CHECK(stage IN ('foundation_pending','foundation_running','foundation_ready','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  lease_token uuid, lease_until timestamptz,
  checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb, error jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id),
  UNIQUE(proposal_id), UNIQUE(id,proposal_id),
  CHECK ((state='running') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK ((state='completed') = (stage='foundation_ready'))
);
CREATE TABLE proposal_private.command_keys (
  owner_id uuid NOT NULL REFERENCES auth.users(id), key text NOT NULL CHECK(length(key) BETWEEN 8 AND 200),
  proposal_id uuid NOT NULL, operation text NOT NULL CHECK(operation IN ('queue','retry')),
  PRIMARY KEY(owner_id,key), FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id)
);
CREATE TABLE proposal_private.events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proposal_id uuid NOT NULL REFERENCES proposal_private.proposals(id), job_id uuid,
  from_state text NOT NULL, to_state text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(job_id,proposal_id) REFERENCES proposal_private.jobs(id,proposal_id)
);
CREATE TABLE proposal_private.artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL, owner_id uuid NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK(revision=1),
  kind text NOT NULL CHECK(kind IN ('pptx','pdf','preview','validation','rfp')),
  bucket text NOT NULL DEFAULT 'olivesoft-proposal-private' CHECK(bucket='olivesoft-proposal-private'),
  path text NOT NULL UNIQUE, mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK(size_bytes BETWEEN 1 AND 26214400),
  sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'), verified_at timestamptz, template_version text,
  FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id),
  CHECK(path=owner_id::text || '/' || proposal_id::text || '/1/' || id::text),
  CHECK((kind='pptx' AND mime_type='application/vnd.openxmlformats-officedocument.presentationml.presentation') OR
    (kind='pdf' AND mime_type='application/pdf') OR (kind='preview' AND mime_type='image/png') OR
    (kind='validation' AND mime_type='application/json') OR
    (kind='rfp' AND mime_type IN ('application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document')))
);
ALTER TABLE proposal_private.proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposal_private.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposal_private.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposal_private.artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposal_private.command_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY proposal_owner_read ON proposal_private.proposals FOR SELECT TO authenticated USING(owner_id=auth.uid());
CREATE POLICY job_owner_read ON proposal_private.jobs FOR SELECT TO authenticated USING(owner_id=auth.uid());
CREATE POLICY artifact_owner_read ON proposal_private.artifacts FOR SELECT TO authenticated USING(owner_id=auth.uid());
CREATE POLICY event_owner_read ON proposal_private.events FOR SELECT TO authenticated USING(EXISTS(
  SELECT 1 FROM proposal_private.proposals p WHERE p.id=proposal_id AND p.owner_id=auth.uid()));
REVOKE ALL ON ALL TABLES IN SCHEMA proposal_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA proposal_private TO authenticated;
GRANT SELECT ON proposal_private.proposals,proposal_private.jobs,proposal_private.artifacts,proposal_private.events TO authenticated;

CREATE FUNCTION proposal_private.valid_request(r jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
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
END $$;
ALTER TABLE proposal_private.proposals ADD CHECK(proposal_private.valid_request(request));

CREATE FUNCTION proposal_private.snapshot(p proposal_private.proposals) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',p.id,'ownerId',p.owner_id,'revision',p.revision,'request',p.request,
   'status',p.status,'createdAt',p.created_at,'updatedAt',p.updated_at,
   'jobs',coalesce((SELECT jsonb_agg(jsonb_build_object('jobId',j.id,'state',j.state,'stage',j.stage,
     'attempts',j.attempts,'checkpoint',j.checkpoint,'error',j.error,'createdAt',j.created_at,'updatedAt',j.updated_at)
     ORDER BY j.created_at,j.id) FROM proposal_private.jobs j WHERE j.proposal_id=p.id),'[]'::jsonb),
   'artifacts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'proposalId',a.proposal_id,'revision',a.revision,
     'kind',a.kind,'bucket',a.bucket,'path',a.path,'mimeType',a.mime_type,'sizeBytes',a.size_bytes,
     'sha256',a.sha256,'verifiedAt',a.verified_at,'templateVersion',a.template_version))
     FROM proposal_private.artifacts a WHERE a.proposal_id=p.id),'[]'::jsonb));
$$;

-- Backend entrypoint. p_actor comes ONLY from a successful Supabase Auth user read.
-- Invoker rights; never grant this function to browser roles or use SECURITY DEFINER.
CREATE FUNCTION public.proposal_foundation_api(p_actor uuid,p_operation text,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE p proposal_private.proposals%ROWTYPE; j proposal_private.jobs%ROWTYPE;
  cmd proposal_private.command_keys%ROWTYPE; k text; pid uuid; h text; items jsonb; lim integer; offst integer;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS NOT TRUE) THEN
    RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED'));
  END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN RAISE invalid_parameter_value; END IF;
  IF p_operation='create' THEN
    k:=p_input->>'idempotencyKey';
    IF (SELECT count(*) FROM jsonb_object_keys(p_input))<>2 OR NOT p_input ?& ARRAY['request','idempotencyKey'] OR
       jsonb_typeof(p_input->'idempotencyKey')<>'string' OR length(coalesce(k,'')) NOT BETWEEN 8 AND 200 OR
       NOT proposal_private.valid_request(p_input->'request') THEN RAISE invalid_parameter_value; END IF;
    h:=encode(pg_catalog.sha256(convert_to((p_input->'request')::text,'UTF8')),'hex');
    PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::text || ':create:' || k,0));
    SELECT * INTO p FROM proposal_private.proposals WHERE owner_id=p_actor AND create_key=k;
    IF FOUND THEN
      IF p.request_hash<>h THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT')); END IF;
      RETURN jsonb_build_object('http_status',200,'body',proposal_private.snapshot(p));
    END IF;
    INSERT INTO proposal_private.proposals(owner_id,create_key,request_hash,request)
      VALUES(p_actor,k,h,p_input->'request') RETURNING * INTO p;
    RETURN jsonb_build_object('http_status',201,'body',proposal_private.snapshot(p));
  ELSIF p_operation='list' THEN
    IF (SELECT count(*) FROM jsonb_object_keys(p_input))<>2 OR NOT p_input ?& ARRAY['limit','offset'] OR
      jsonb_typeof(p_input->'limit')<>'number' OR jsonb_typeof(p_input->'offset')<>'number' OR
      coalesce(p_input->>'limit','') !~ '^[0-9]+$' OR coalesce(p_input->>'offset','') !~ '^[0-9]+$' THEN RAISE invalid_parameter_value; END IF;
    lim:=(p_input->>'limit')::integer; offst:=(p_input->>'offset')::integer;
    IF lim NOT BETWEEN 1 AND 100 OR offst NOT BETWEEN 0 AND 100000 THEN RAISE invalid_parameter_value; END IF;
    SELECT coalesce(jsonb_agg(proposal_private.snapshot(s) ORDER BY s.created_at DESC,s.id DESC),'[]'::jsonb) INTO items
      FROM (SELECT * FROM proposal_private.proposals WHERE owner_id=p_actor ORDER BY created_at DESC,id DESC LIMIT lim OFFSET offst) s;
    RETURN jsonb_build_object('http_status',200,'body',jsonb_build_object('items',items));
  ELSIF p_operation IN ('get','queue','retry') THEN
    IF (SELECT count(*) FROM jsonb_object_keys(p_input))<>(CASE WHEN p_operation='get' THEN 1 ELSE 2 END) OR
      NOT p_input ? 'proposalId' OR (p_operation<>'get' AND NOT p_input ? 'idempotencyKey') THEN RAISE invalid_parameter_value; END IF;
    pid:=(p_input->>'proposalId')::uuid;
    SELECT * INTO p FROM proposal_private.proposals WHERE id=pid AND owner_id=p_actor FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
    IF p_operation='get' THEN RETURN jsonb_build_object('http_status',200,'body',proposal_private.snapshot(p)); END IF;
    k:=p_input->>'idempotencyKey';
    IF jsonb_typeof(p_input->'idempotencyKey')<>'string' OR length(coalesce(k,'')) NOT BETWEEN 8 AND 200 THEN RAISE invalid_parameter_value; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::text || ':job:' || k,0));
    SELECT * INTO cmd FROM proposal_private.command_keys WHERE owner_id=p_actor AND key=k;
    IF FOUND THEN
      IF cmd.proposal_id<>pid OR cmd.operation<>p_operation THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT')); END IF;
      RETURN jsonb_build_object('http_status',200,'body',proposal_private.snapshot(p));
    END IF;
    IF (p_operation='queue' AND p.status<>'draft') OR (p_operation='retry' AND p.status<>'failed') THEN
      RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','INVALID_STATE'));
    END IF;
    IF p_operation='retry' THEN
      SELECT * INTO j FROM proposal_private.jobs WHERE proposal_id=p.id FOR UPDATE;
      IF j.id IS NULL OR j.attempts>=3 THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','RETRY_LIMIT')); END IF;
      UPDATE proposal_private.jobs SET state='queued',stage='foundation_pending',error=NULL,updated_at=now() WHERE id=j.id;
    ELSE
      INSERT INTO proposal_private.jobs(proposal_id,owner_id) VALUES(p.id,p_actor) RETURNING * INTO j;
    END IF;
    INSERT INTO proposal_private.command_keys(owner_id,key,proposal_id,operation) VALUES(p_actor,k,p.id,p_operation);
    INSERT INTO proposal_private.events(proposal_id,job_id,from_state,to_state) VALUES(p.id,j.id,p.status,'queued');
    UPDATE proposal_private.proposals SET status='queued',updated_at=now() WHERE id=p.id RETURNING * INTO p;
    RETURN jsonb_build_object('http_status',202,'body',proposal_private.snapshot(p));
  END IF;
  RAISE invalid_parameter_value;
EXCEPTION WHEN invalid_parameter_value OR invalid_text_representation OR numeric_value_out_of_range THEN
  RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_REQUEST'));
END $$;

-- Worker-only. No scheduler or AI worker is installed in Phase 1.
CREATE FUNCTION public.claim_proposal_foundation_job(p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE j proposal_private.jobs%ROWTYPE; p proposal_private.proposals%ROWTYPE;
BEGIN
  SELECT p0.* INTO p FROM proposal_private.proposals p0 JOIN proposal_private.jobs j0 ON j0.proposal_id=p0.id WHERE j0.id=p_job FOR UPDATE OF p0;
  SELECT * INTO j FROM proposal_private.jobs WHERE id=p_job FOR UPDATE;
  IF j.id IS NULL OR NOT(j.state='queued' OR (j.state='running' AND j.lease_until<clock_timestamp())) THEN RETURN NULL; END IF;
  IF j.attempts>=3 THEN
    UPDATE proposal_private.jobs SET state='failed',stage='failed',lease_token=NULL,lease_until=NULL,
      error='{"code":"RETRY_LIMIT","message":"Foundation task retry limit reached."}',updated_at=now() WHERE id=j.id;
    UPDATE proposal_private.proposals SET status='failed',updated_at=now() WHERE id=p.id;
    INSERT INTO proposal_private.events(proposal_id,job_id,from_state,to_state) VALUES(p.id,j.id,p.status,'failed');
    RETURN NULL;
  END IF;
  UPDATE proposal_private.jobs SET state='running',stage='foundation_running',attempts=attempts+1,
    lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes',updated_at=now() WHERE id=j.id RETURNING * INTO j;
  UPDATE proposal_private.proposals SET status='running',updated_at=now() WHERE id=p.id;
  INSERT INTO proposal_private.events(proposal_id,job_id,from_state,to_state) VALUES(p.id,j.id,p.status,'running');
  RETURN jsonb_build_object('schema_version',1,'job_id',j.id,'lead_id',NULL,'operation','proposal_foundation',
    'input',p.request,'result',jsonb_build_object('proposal_id',p.id,'lease_token',j.lease_token),'warnings','[]'::jsonb);
END $$;

CREATE FUNCTION public.finish_proposal_foundation_job(p_job uuid,p_token uuid,p_success boolean,p_error jsonb DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE j proposal_private.jobs%ROWTYPE; pid uuid; target text;
BEGIN
  SELECT proposal_id INTO pid FROM proposal_private.jobs WHERE id=p_job;
  PERFORM 1 FROM proposal_private.proposals WHERE id=pid FOR UPDATE;
  SELECT * INTO j FROM proposal_private.jobs WHERE id=p_job FOR UPDATE;
  IF j.state IS DISTINCT FROM 'running' OR p_token IS NULL OR j.lease_token IS DISTINCT FROM p_token OR j.lease_until<=clock_timestamp() OR p_success IS NULL THEN RETURN false; END IF;
  IF NOT p_success THEN
    IF jsonb_typeof(p_error) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF jsonb_typeof(p_error->'code') IS DISTINCT FROM 'string' OR length(p_error->>'code') NOT BETWEEN 1 AND 80 OR
       jsonb_typeof(p_error->'message') IS DISTINCT FROM 'string' OR length(p_error->>'message') NOT BETWEEN 1 AND 500 OR
       (SELECT count(*) FROM jsonb_object_keys(p_error))<>2 THEN RETURN false; END IF;
  END IF;
  target:=CASE WHEN p_success THEN 'foundation_ready' ELSE 'failed' END;
  UPDATE proposal_private.jobs SET state=CASE WHEN p_success THEN 'completed' ELSE 'failed' END,stage=target,
    lease_token=NULL,lease_until=NULL,error=CASE WHEN p_success THEN NULL ELSE p_error END,
    checkpoint=CASE WHEN p_success THEN jsonb_build_object('foundation',jsonb_build_object('schema_version',1,'initialized',true)) ELSE checkpoint END,
    updated_at=now() WHERE id=j.id;
  UPDATE proposal_private.proposals SET status=target,updated_at=now() WHERE id=pid;
  INSERT INTO proposal_private.events(proposal_id,job_id,from_state,to_state) VALUES(pid,j.id,'running',target);
  RETURN true;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA proposal_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.proposal_foundation_api(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.claim_proposal_foundation_job(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_proposal_foundation_job(uuid,uuid,boolean,jsonb) FROM PUBLIC,anon,authenticated;
COMMIT;
