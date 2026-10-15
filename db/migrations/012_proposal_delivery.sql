-- Phase 7 application delivery only. Additive, private, invoker-rights backend API.
BEGIN;
CREATE TABLE proposal_private.delivery_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL UNIQUE, owner_id uuid NOT NULL,
 key text NOT NULL CHECK(key ~ '^[A-Za-z0-9_-]{8,120}$'),
 state text NOT NULL CHECK(state IN ('running','failed','ready')),
 stage text NOT NULL CHECK(stage IN ('profiles','content','render','upload','ready','failed')),
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 3),
 artifact_id uuid NOT NULL DEFAULT gen_random_uuid(), lease_token uuid, lease_until timestamptz, error text, qa jsonb, design_input jsonb, trace jsonb NOT NULL DEFAULT '[]',
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id), UNIQUE(owner_id,key),
 CHECK((state='running')=(lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((state='ready')=(stage='ready'))
);
ALTER TABLE proposal_private.delivery_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON proposal_private.delivery_runs FROM PUBLIC,anon,authenticated;
CREATE FUNCTION proposal_private.delivery_snapshot(r proposal_private.delivery_runs) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('jobId',r.id,'proposalId',r.proposal_id,'state',r.state,'stage',r.stage,
 'idempotencyKey',r.key,'attempts',r.attempts,'error',r.error,'qa',r.qa,'trace',r.trace,'updatedAt',r.updated_at,
 'leaseExpiresAt',r.lease_until,'retryAllowed',r.attempts<3 AND (r.state='failed' OR (r.state='running' AND r.lease_until<=clock_timestamp())))
$$;
CREATE FUNCTION public.proposal_delivery_begin(p_actor uuid,p_proposal uuid,p_key text,p_operation text,p_artifact uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE p proposal_private.proposals%ROWTYPE; r proposal_private.delivery_runs%ROWTYPE; a proposal_private.artifacts%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
 RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 SELECT * INTO p FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('generate','retry','get','download') THEN RAISE invalid_parameter_value; END IF;
 SELECT * INTO r FROM proposal_private.delivery_runs WHERE proposal_id=p.id FOR UPDATE;
 IF p_operation='download' THEN
 SELECT * INTO a FROM proposal_private.artifacts WHERE id=p_artifact AND proposal_id=p.id AND owner_id=p_actor AND kind='pptx' AND verified_at IS NOT NULL;
 IF NOT FOUND OR r.state IS DISTINCT FROM 'ready' THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 RETURN jsonb_build_object('download',true,'artifact',to_jsonb(a));
 END IF;
 IF p_operation='get' THEN RETURN jsonb_build_object('http_status',200,'body',jsonb_build_object('proposal',proposal_private.snapshot(p),
 'generation',CASE WHEN r.id IS NULL THEN NULL ELSE proposal_private.delivery_snapshot(r) END)); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{8,120}$' THEN RAISE invalid_parameter_value; END IF;
 IF r.id IS NOT NULL THEN
 IF r.key<>p_key THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT')); END IF;
 IF r.state='ready' OR (r.state='running' AND r.lease_until>clock_timestamp()) THEN
 RETURN jsonb_build_object('http_status',CASE WHEN r.state='ready' THEN 200 ELSE 202 END,'body',proposal_private.delivery_snapshot(r)); END IF;
 IF p_operation<>'retry' OR r.attempts>=3 THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','EXPLICIT_RETRY_REQUIRED_OR_EXHAUSTED')); END IF;
 UPDATE proposal_private.delivery_runs SET state='running',stage='profiles',attempts=attempts+1,error=NULL,artifact_id=gen_random_uuid(),
 lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '10 minutes',
 trace=trace||jsonb_build_array(jsonb_build_object('stage','profiles','at',clock_timestamp(),'attempt',attempts+1)),updated_at=now() WHERE id=r.id RETURNING * INTO r;
 ELSE
 IF p_operation='retry' THEN RAISE invalid_parameter_value; END IF;
 IF p.request->>'templateVersion'<>'olivesoft-corporate@1.0.0' OR NOT EXISTS(SELECT 1 FROM proposal_private.rfp_ingestions WHERE proposal_id=p.id AND status='analyzed') THEN
 RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','RFP_OR_TEMPLATE_NOT_READY')); END IF;
 INSERT INTO proposal_private.delivery_runs(proposal_id,owner_id,key,state,stage,attempts,lease_token,lease_until,trace)
 VALUES(p.id,p_actor,p_key,'running','profiles',1,gen_random_uuid(),clock_timestamp()+interval '10 minutes',jsonb_build_array(jsonb_build_object('stage','profiles','at',clock_timestamp(),'attempt',1))) RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('proceed',true,'job_id',r.id,'lease_token',r.lease_token,'owner_id',p_actor,'artifact_id',r.artifact_id,'proposal',proposal_private.snapshot(p),'key',r.key);
EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_REQUEST'));
 WHEN unique_violation THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT'));
END $$;
CREATE FUNCTION public.proposal_delivery_advance(p_job uuid,p_token uuid,p_stage text,p_metadata jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE r proposal_private.delivery_runs%ROWTYPE; expected text;
BEGIN
 SELECT * INTO r FROM proposal_private.delivery_runs WHERE id=p_job FOR UPDATE;
 IF r.id IS NULL OR r.state<>'running' OR p_token IS NULL OR r.lease_token IS DISTINCT FROM p_token OR r.lease_until<=clock_timestamp() THEN
 RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_DELIVERY_RUN')); END IF;
 IF p_stage='failed' THEN
 UPDATE proposal_private.delivery_runs SET state='failed',stage='failed',error='DELIVERY_STEP_FAILED',lease_token=NULL,lease_until=NULL,
 qa=CASE WHEN jsonb_typeof(p_metadata->'qa')='object' AND octet_length(p_metadata::text)<=2097152 THEN p_metadata->'qa' ELSE qa END,
 trace=trace||jsonb_build_array(jsonb_build_object('stage','failed','failedStage',r.stage,'at',clock_timestamp())),updated_at=now() WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('http_status',503,'body',proposal_private.delivery_snapshot(r)); END IF;
 expected:=CASE r.stage WHEN 'profiles' THEN 'content' WHEN 'content' THEN 'render' WHEN 'render' THEN 'upload' WHEN 'upload' THEN 'ready' END;
 IF p_stage IS DISTINCT FROM expected THEN RAISE invalid_parameter_value; END IF;
 IF p_stage='ready' THEN
 IF jsonb_typeof(p_metadata) IS DISTINCT FROM 'object' OR octet_length(p_metadata::text)>2097152 OR
 p_metadata#>>'{qa,status}' IS DISTINCT FROM 'structural-only' OR p_metadata->>'sha256' !~ '^[a-f0-9]{64}$' OR
 (p_metadata->>'sizeBytes')::bigint NOT BETWEEN 1 AND 26214400 OR p_metadata->>'sha256' IS NULL OR p_metadata->>'sizeBytes' IS NULL THEN RAISE invalid_parameter_value; END IF;
 INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version)
 VALUES(r.artifact_id,r.proposal_id,r.owner_id,'pptx',r.owner_id::text||'/'||r.proposal_id::text||'/1/'||r.artifact_id::text,
 'application/vnd.openxmlformats-officedocument.presentationml.presentation',(p_metadata->>'sizeBytes')::bigint,p_metadata->>'sha256',now(),'olivesoft-corporate@1.0.0');
 END IF;
 UPDATE proposal_private.delivery_runs SET stage=p_stage,state=CASE WHEN p_stage='ready' THEN 'ready' ELSE 'running' END,
 lease_token=CASE WHEN p_stage='ready' THEN NULL ELSE lease_token END,lease_until=CASE WHEN p_stage='ready' THEN NULL ELSE lease_until END,
 qa=CASE WHEN p_stage='ready' THEN p_metadata->'qa' ELSE qa END,
 design_input=CASE WHEN p_stage='ready' THEN p_metadata->'designInput' ELSE design_input END,
 trace=trace||jsonb_build_array(jsonb_build_object('stage',p_stage,'at',clock_timestamp())),updated_at=now() WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('proceed',p_stage<>'ready','http_status',200,'body',proposal_private.delivery_snapshot(r));
EXCEPTION WHEN invalid_parameter_value OR invalid_text_representation OR numeric_value_out_of_range THEN
 RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_DELIVERY_TRANSITION'));
END $$;
REVOKE ALL ON FUNCTION proposal_private.delivery_snapshot(proposal_private.delivery_runs) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.proposal_delivery_begin(uuid,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.proposal_delivery_advance(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
-- Keep the bucket private and allow renderer output up to 2 MiB. RFP ingestion still caps TXT at 256 KiB.
UPDATE storage.buckets SET file_size_limit=greatest(file_size_limit,2097152) WHERE id='olivesoft-proposal-private' AND file_size_limit IS NOT NULL;
UPDATE storage.buckets SET allowed_mime_types=array_append(allowed_mime_types,'application/vnd.openxmlformats-officedocument.presentationml.presentation') WHERE id='olivesoft-proposal-private' AND NOT ('application/vnd.openxmlformats-officedocument.presentationml.presentation'=ANY(allowed_mime_types));
COMMIT;
