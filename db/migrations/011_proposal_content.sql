-- Phase 4 only. Additive synchronous content jobs; production is Supabase.
BEGIN;
CREATE TABLE proposal_private.content_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL UNIQUE, owner_id uuid NOT NULL,
 key text NOT NULL CHECK(length(key) BETWEEN 8 AND 120),
 state text NOT NULL CHECK(state IN ('running','failed','content_ready')),
 stage text NOT NULL CHECK(stage IN ('strategy','writing','checking','failed','content_ready')),
 attempts integer NOT NULL CHECK(attempts BETWEEN 1 AND 3), lease_token uuid, lease_until timestamptz,
 context jsonb NOT NULL, checkpoint jsonb NOT NULL DEFAULT '{}', result jsonb, error text,
 trace jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id),
 UNIQUE(owner_id,key), CHECK((state='running')=(lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK((state='content_ready')=(result IS NOT NULL)), CHECK((state='content_ready')=(stage='content_ready'))
);
ALTER TABLE proposal_private.content_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY content_owner_read ON proposal_private.content_runs FOR SELECT TO authenticated USING(owner_id=auth.uid());
-- Frozen source context and lease tokens stay backend-only.
REVOKE ALL ON proposal_private.content_runs FROM PUBLIC,anon,authenticated;
CREATE FUNCTION proposal_private.content_snapshot(r proposal_private.content_runs) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('jobId',r.id,'proposalId',r.proposal_id,'state',r.state,'stage',r.stage,'attempts',r.attempts,
  'checkpoint',r.checkpoint,'result',r.result,'error',r.error,'trace',r.trace,'updatedAt',r.updated_at,
  'leaseExpiresAt',r.lease_until,'leaseExpired',r.state='running' AND r.lease_until<=clock_timestamp(),
  'retryAllowed',r.attempts<3 AND (r.state='failed' OR (r.state='running' AND r.lease_until<=clock_timestamp())))
$$;
CREATE FUNCTION public.proposal_content_begin(p_actor uuid,p_proposal uuid,p_key text,p_operation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE p proposal_private.proposals%ROWTYPE;r proposal_private.content_runs%ROWTYPE;ctx jsonb; a jsonb;profiles jsonb;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
  RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 SELECT * INTO p FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('run','retry','get') THEN RAISE invalid_parameter_value; END IF;
 SELECT * INTO r FROM proposal_private.content_runs WHERE proposal_id=p.id FOR UPDATE;
 IF p_operation='get' THEN RETURN jsonb_build_object('http_status',200,'body',CASE WHEN r.id IS NULL THEN jsonb_build_object('state','not_started') ELSE proposal_private.content_snapshot(r) END); END IF;
 IF p_key IS NULL OR p_key !~ '^[A-Za-z0-9_-]{8,120}$' THEN RAISE invalid_parameter_value; END IF;
 IF r.id IS NOT NULL THEN
  IF r.key<>p_key THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT')); END IF;
  IF r.state='content_ready' THEN RETURN jsonb_build_object('http_status',200,'body',proposal_private.content_snapshot(r)); END IF;
  IF r.state='running' AND r.lease_until>clock_timestamp() THEN RETURN jsonb_build_object('http_status',202,'body',proposal_private.content_snapshot(r)); END IF;
  IF p_operation<>'retry' THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','EXPLICIT_RETRY_REQUIRED')); END IF;
  IF r.attempts>=3 THEN
   UPDATE proposal_private.content_runs SET state='failed',stage='failed',lease_token=NULL,lease_until=NULL,error='RETRY_LIMIT',updated_at=now() WHERE id=r.id;
   RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','RETRY_LIMIT')); END IF;
  -- Replay uses the same frozen inputs and validated strategy checkpoint.
  UPDATE proposal_private.content_runs SET state='running',stage=CASE WHEN checkpoint ? 'strategy' THEN 'writing' ELSE 'strategy' END,
   attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '5 minutes',error=NULL,
   trace=trace||jsonb_build_array(jsonb_build_object('stage','retry','at',clock_timestamp(),'attempt',attempts+1)),updated_at=now()
   WHERE id=r.id RETURNING * INTO r;
 ELSE
  IF p_operation='retry' THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','NOT_STARTED')); END IF;
  SELECT analysis INTO a FROM proposal_private.rfp_ingestions WHERE proposal_id=p.id AND status='analyzed';
  SELECT jsonb_object_agg(role,profile) INTO profiles FROM proposal_private.company_profiles WHERE proposal_id=p.id;
  IF a IS NULL OR NOT coalesce(profiles ?& ARRAY['client','bidder'],false) THEN
   RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','DEPENDENCIES_MISSING')); END IF;
  ctx:=jsonb_build_object('request',p.request,'analysis',a,'profiles',profiles);
  INSERT INTO proposal_private.content_runs(proposal_id,owner_id,key,state,stage,attempts,lease_token,lease_until,context,trace)
   VALUES(p.id,p_actor,p_key,'running','strategy',1,gen_random_uuid(),clock_timestamp()+interval '5 minutes',ctx,
    jsonb_build_array(jsonb_build_object('stage','dependencies_ready','at',clock_timestamp()),jsonb_build_object('stage','strategy','at',clock_timestamp(),'attempt',1))) RETURNING * INTO r;
 END IF;
 RETURN jsonb_build_object('proceed',true,'job_id',r.id,'lease_token',r.lease_token,'context',r.context,'checkpoint',r.checkpoint,'stage',r.stage);
EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_REQUEST'));
 WHEN unique_violation THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT'));
END $$;
CREATE FUNCTION public.proposal_content_advance(p_job uuid,p_token uuid,p_step text,p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE r proposal_private.content_runs%ROWTYPE;target text;
BEGIN
 SELECT * INTO r FROM proposal_private.content_runs WHERE id=p_job FOR UPDATE;
 IF r.id IS NULL OR r.state<>'running' OR p_token IS NULL OR r.lease_token IS DISTINCT FROM p_token OR r.lease_until<=clock_timestamp() THEN
  RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_CONTENT_RUN')); END IF;
 IF p_step IS NULL OR p_step NOT IN ('strategy','writing','checking','failed') OR p_value IS NULL OR octet_length(p_value::text)>2097152 THEN RAISE invalid_parameter_value; END IF;
 IF p_step='failed' THEN
  -- Never persist provider messages, tokens, or arbitrary exception text.
  UPDATE proposal_private.content_runs SET state='failed',stage='failed',error='CONTENT_AGENT_OR_CHECK_FAILED',lease_token=NULL,lease_until=NULL,
   trace=trace||jsonb_build_array(jsonb_build_object('stage','failed','at',clock_timestamp(),'failedStage',r.stage)),updated_at=now() WHERE id=r.id RETURNING * INTO r;
  RETURN jsonb_build_object('http_status',503,'body',proposal_private.content_snapshot(r));
 END IF;
 IF r.stage<>p_step OR jsonb_typeof(p_value)<>'object' THEN RAISE invalid_parameter_value; END IF;
 IF p_step='strategy' AND (p_value->>'schemaVersion' IS DISTINCT FROM '1' OR jsonb_typeof(p_value->'selection') IS DISTINCT FROM 'object') THEN RAISE invalid_parameter_value; END IF;
 IF p_step='writing' AND (p_value->>'method' IS DISTINCT FROM 'bounded-evidence-writing-v1' OR jsonb_typeof(p_value->'slides') IS DISTINCT FROM 'array') THEN RAISE invalid_parameter_value; END IF;
 IF p_step='checking' THEN
  -- The fenced checking transition publishes only the previously persisted draft.
  IF p_value IS DISTINCT FROM r.checkpoint->'writing' OR p_value#>>'{checks,allRequirementsRepresented}' IS DISTINCT FROM 'true' THEN RAISE invalid_parameter_value; END IF;
  UPDATE proposal_private.content_runs SET state='content_ready',stage='content_ready',result=p_value,lease_token=NULL,lease_until=NULL,
   trace=trace||jsonb_build_array(jsonb_build_object('stage','content_ready','at',clock_timestamp())),updated_at=now() WHERE id=r.id RETURNING * INTO r;
  RETURN jsonb_build_object('http_status',200,'body',proposal_private.content_snapshot(r));
 END IF;
 target:=CASE WHEN p_step='strategy' THEN 'writing' ELSE 'checking' END;
 UPDATE proposal_private.content_runs SET stage=target,checkpoint=checkpoint||jsonb_build_object(p_step,p_value),
  trace=trace||jsonb_build_array(jsonb_build_object('stage',target,'at',clock_timestamp())),updated_at=now() WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('proceed',true,'stage',r.stage,'checkpoint',r.checkpoint);
EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','INVALID_CONTENT_TRANSITION'));
END $$;
REVOKE ALL ON FUNCTION proposal_private.content_snapshot(proposal_private.content_runs) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.proposal_content_begin(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.proposal_content_advance(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
COMMIT;
