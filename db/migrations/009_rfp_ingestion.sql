-- Phase 2 only. Apply after reviewed 008 in Supabase; test on disposable PostgreSQL.
BEGIN;
-- Supabase Storage metadata. No browser object policies are installed.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('olivesoft-proposal-private','olivesoft-proposal-private',false,262144,ARRAY['text/plain'])
 ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='olivesoft-proposal-private' AND public IS FALSE) THEN
  RAISE EXCEPTION 'Proposal Storage bucket must be private'; END IF;
END $$;
CREATE TABLE proposal_private.rfp_ingestions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL UNIQUE, owner_id uuid NOT NULL,
 key text NOT NULL CHECK(length(key) BETWEEN 8 AND 120), filename text NOT NULL,
 original_text text NOT NULL CHECK(octet_length(original_text) BETWEEN 1 AND 262144),
 sha256 text NOT NULL, status text NOT NULL CHECK(status IN ('ingesting','failed','analyzed')),
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts BETWEEN 1 AND 3),
 lease_token uuid, lease_until timestamptz, analysis jsonb, error text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id),
 CHECK((status='ingesting')=(lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((status='analyzed')=(analysis IS NOT NULL))
);
ALTER TABLE proposal_private.rfp_ingestions ENABLE ROW LEVEL SECURITY;
CREATE POLICY rfp_owner_read ON proposal_private.rfp_ingestions FOR SELECT TO authenticated USING(owner_id=auth.uid());
-- Raw text and fencing tokens are backend-only; owner reads use the safe proposal snapshot.
REVOKE ALL ON proposal_private.rfp_ingestions FROM PUBLIC,anon,authenticated;

CREATE FUNCTION proposal_private.rfp_snapshot(r proposal_private.rfp_ingestions) RETURNS jsonb
LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('artifactId',r.id,'status',r.status,'filename',r.filename,'sha256',r.sha256,
   'analysis',r.analysis,'error',r.error,'attempts',r.attempts,'updatedAt',r.updated_at)
$$;

CREATE FUNCTION public.begin_rfp_ingestion(p_actor uuid,p_proposal uuid,p_key text,p_filename text,p_text text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE p proposal_private.proposals%ROWTYPE; r proposal_private.rfp_ingestions%ROWTYPE; h text;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
  RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 SELECT * INTO p FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='olivesoft-proposal-private' AND public IS FALSE) THEN
  RETURN jsonb_build_object('http_status',503,'body',jsonb_build_object('code','STORAGE_NOT_PRIVATE')); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{8,120}$' OR p_filename IS NULL OR
    p_filename !~* '^[A-Za-z0-9][A-Za-z0-9._ -]{0,115}\.txt$' OR p_text IS NULL OR
    octet_length(p_text) NOT BETWEEN 1 AND 262144 OR length(trim(p_text))=0 THEN
  RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_UPLOAD')); END IF;
 h:=encode(public.digest(convert_to(p_text,'UTF8'),'sha256'),'hex');
 SELECT * INTO r FROM proposal_private.rfp_ingestions WHERE proposal_id=p.id FOR UPDATE;
 IF FOUND THEN
  IF r.key<>p_key OR r.sha256<>h OR r.filename<>p_filename THEN
   RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','RFP_CONFLICT')); END IF;
  IF r.status='analyzed' THEN RETURN jsonb_build_object('http_status',200,'body',proposal_private.rfp_snapshot(r)); END IF;
  IF r.status='ingesting' AND r.lease_until>clock_timestamp() THEN
   RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','INGESTION_IN_PROGRESS')); END IF;
  IF r.attempts>=3 THEN
   UPDATE proposal_private.rfp_ingestions SET status='failed',error='RETRY_LIMIT',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=r.id;
   RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','RETRY_LIMIT')); END IF;
  UPDATE proposal_private.rfp_ingestions SET status='ingesting',attempts=attempts+1,error=NULL,
   lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes',updated_at=now() WHERE id=r.id RETURNING * INTO r;
 ELSE
  -- A single immutable source per revision. Replacement/regeneration is a later phase.
  INSERT INTO proposal_private.rfp_ingestions(proposal_id,owner_id,key,filename,original_text,sha256,status,lease_token,lease_until)
   VALUES(p.id,p_actor,p_key,p_filename,p_text,h,'ingesting',gen_random_uuid(),clock_timestamp()+interval '5 minutes') RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('proceed',true,'artifact_id',r.id,'lease_token',r.lease_token,
  'path',p_actor::text||'/'||p.id::text||'/1/'||r.id::text,'sha256',r.sha256);
END $$;

CREATE FUNCTION public.finish_rfp_ingestion(p_id uuid,p_token uuid,p_analysis jsonb,p_storage_ok boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE r proposal_private.rfp_ingestions%ROWTYPE; s jsonb; entry jsonb; ref text; pid uuid;
BEGIN
 -- Keep the same parent-then-ingestion lock order as reservation/replay.
 SELECT proposal_id INTO pid FROM proposal_private.rfp_ingestions WHERE id=p_id;
 PERFORM 1 FROM proposal_private.proposals WHERE id=pid FOR UPDATE;
 SELECT * INTO r FROM proposal_private.rfp_ingestions WHERE id=p_id FOR UPDATE;
 IF r.id IS NULL OR r.status<>'ingesting' OR p_token IS NULL OR r.lease_token IS DISTINCT FROM p_token OR r.lease_until<=clock_timestamp() THEN
  RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_INGESTION')); END IF;
 IF p_storage_ok IS DISTINCT FROM true OR p_analysis IS NULL THEN
  UPDATE proposal_private.rfp_ingestions SET status='failed',error='INGESTION_FAILED',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=r.id;
  RETURN jsonb_build_object('http_status',503,'body',jsonb_build_object('code','INGESTION_FAILED')); END IF;
 -- The worker is trusted, but persist only a bounded source-backed analysis.
 IF octet_length(p_analysis::text)>2097152 OR p_analysis->>'sourceArtifactId' IS DISTINCT FROM r.id::text OR
    p_analysis->>'schemaVersion' IS DISTINCT FROM '1' OR p_analysis->>'method' IS DISTINCT FROM 'conservative-sections-v1' OR
    jsonb_typeof(p_analysis->'sources') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_analysis->'requirements') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_analysis->'facts') IS DISTINCT FROM 'array' OR
    jsonb_typeof(p_analysis->'responseMapping') IS DISTINCT FROM 'array' THEN RAISE invalid_parameter_value; END IF;
 IF (SELECT count(*)<>count(DISTINCT value->>'id') FROM jsonb_array_elements(p_analysis->'sources')) THEN RAISE invalid_parameter_value; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(p_analysis->'sources') LOOP
  IF s->>'documentId' IS DISTINCT FROM r.id::text OR s->'url' IS DISTINCT FROM 'null'::jsonb OR
     length(coalesce(s->>'id',''))=0 OR length(coalesce(s->>'excerpt',''))=0 OR
     strpos(r.original_text,s->>'excerpt')=0 THEN RAISE invalid_parameter_value; END IF;
 END LOOP;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_analysis->'requirements') UNION ALL
              SELECT value FROM jsonb_array_elements(p_analysis->'facts') LOOP
  IF jsonb_typeof(entry->'sourceIds') IS DISTINCT FROM 'array' OR jsonb_array_length(entry->'sourceIds')<>1 THEN RAISE invalid_parameter_value; END IF;
  ref:=entry#>>'{sourceIds,0}';
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_analysis->'sources') source_row(value)
    WHERE source_row.value->>'id'=ref AND source_row.value->>'excerpt'=entry->>'text') THEN RAISE invalid_parameter_value; END IF;
 END LOOP;
 IF jsonb_array_length(p_analysis->'responseMapping')<>jsonb_array_length(p_analysis->'requirements') OR EXISTS(
   SELECT 1 FROM jsonb_array_elements(p_analysis->'responseMapping') m WHERE m->>'status' IS DISTINCT FROM 'Requires User Input' OR m->'response' IS DISTINCT FROM 'null'::jsonb OR m->'slideIds' IS DISTINCT FROM '[]'::jsonb OR
   NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_analysis->'requirements') req
    WHERE req->>'id'=m->>'requirementId' AND req->'sourceIds'=m->'sourceIds')
 ) THEN RAISE invalid_parameter_value; END IF;
 IF p_analysis->'budget' IS DISTINCT FROM 'null'::jsonb OR
    (SELECT count(*)<>count(DISTINCT value->>'id') FROM jsonb_array_elements(p_analysis->'requirements')) OR
    (SELECT count(*)<>count(DISTINCT value->>'requirementId') FROM jsonb_array_elements(p_analysis->'responseMapping')) THEN RAISE invalid_parameter_value; END IF;
 INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at)
  VALUES(r.id,r.proposal_id,r.owner_id,'rfp',r.owner_id::text||'/'||r.proposal_id::text||'/1/'||r.id::text,
   'text/plain',octet_length(r.original_text),r.sha256,now());
 UPDATE proposal_private.rfp_ingestions SET status='analyzed',analysis=p_analysis,error=NULL,
  lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('http_status',201,'body',proposal_private.rfp_snapshot(r));
EXCEPTION WHEN invalid_parameter_value THEN
 UPDATE proposal_private.rfp_ingestions SET status='failed',error='INVALID_ANALYSIS',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=p_id;
 RETURN jsonb_build_object('http_status',503,'body',jsonb_build_object('code','INVALID_ANALYSIS'));
END $$;
REVOKE ALL ON FUNCTION proposal_private.rfp_snapshot(proposal_private.rfp_ingestions) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.begin_rfp_ingestion(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_rfp_ingestion(uuid,uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION proposal_private.snapshot(p proposal_private.proposals) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',p.id,'ownerId',p.owner_id,'revision',p.revision,'request',p.request,
   'status',p.status,'createdAt',p.created_at,'updatedAt',p.updated_at,
   'jobs',coalesce((SELECT jsonb_agg(jsonb_build_object('jobId',j.id,'state',j.state,'stage',j.stage,
     'attempts',j.attempts,'checkpoint',j.checkpoint,'error',j.error,'createdAt',j.created_at,'updatedAt',j.updated_at)
     ORDER BY j.created_at,j.id) FROM proposal_private.jobs j WHERE j.proposal_id=p.id),'[]'::jsonb),
   'artifacts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'proposalId',a.proposal_id,'revision',a.revision,
     'kind',a.kind,'bucket',a.bucket,'path',a.path,'mimeType',a.mime_type,'sizeBytes',a.size_bytes,
     'sha256',a.sha256,'verifiedAt',a.verified_at,'templateVersion',a.template_version))
     FROM proposal_private.artifacts a WHERE a.proposal_id=p.id),'[]'::jsonb)) || jsonb_build_object('rfpIngestion',(SELECT proposal_private.rfp_snapshot(r) FROM proposal_private.rfp_ingestions r WHERE r.proposal_id=p.id));
$$;
COMMIT;
