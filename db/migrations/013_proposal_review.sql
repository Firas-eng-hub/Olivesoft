-- Phase 9. Backend-only review cache and immutable revision history.
BEGIN;
CREATE TABLE proposal_private.content_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), proposal_id uuid NOT NULL, owner_id uuid NOT NULL,
 key text NOT NULL, command jsonb NOT NULL, previous_content jsonb NOT NULL, previous_delivery jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(proposal_id,key),
 FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id)
);
CREATE TABLE proposal_private.proposal_reviews (
 proposal_id uuid PRIMARY KEY, owner_id uuid NOT NULL, version text NOT NULL, report jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(proposal_id,owner_id) REFERENCES proposal_private.proposals(id,owner_id)
);
ALTER TABLE proposal_private.content_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE proposal_private.proposal_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON proposal_private.content_revisions,proposal_private.proposal_reviews FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.proposal_review_load(p_actor uuid,p_proposal uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE c proposal_private.content_runs%ROWTYPE; d proposal_private.delivery_runs%ROWTYPE;
BEGIN
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
 RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 PERFORM 1 FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 SELECT * INTO c FROM proposal_private.content_runs WHERE proposal_id=p_proposal;
 IF c.state IS DISTINCT FROM 'content_ready' THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','CONTENT_NOT_READY')); END IF;
 SELECT * INTO d FROM proposal_private.delivery_runs WHERE proposal_id=p_proposal;
 RETURN jsonb_build_object('proceed',true,'context',c.context,'content',c.result,'version',md5(c.result::text),
 'artifactId',CASE WHEN d.state='ready' THEN d.artifact_id ELSE NULL END);
END $$;
CREATE FUNCTION public.proposal_review_save(p_actor uuid,p_proposal uuid,p_command jsonb,p_content jsonb,p_report jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE c proposal_private.content_runs%ROWTYPE; d proposal_private.delivery_runs%ROWTYPE; old_command jsonb;
BEGIN
 -- Same proposal-first locking order as the delivery and content APIs.
 IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND is_anonymous IS FALSE) THEN
 RETURN jsonb_build_object('http_status',401,'body',jsonb_build_object('code','UNAUTHORIZED')); END IF;
 PERFORM 1 FROM proposal_private.proposals WHERE id=p_proposal AND owner_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('http_status',404,'body',jsonb_build_object('code','NOT_FOUND')); END IF;
 SELECT * INTO c FROM proposal_private.content_runs WHERE proposal_id=p_proposal FOR UPDATE;
 SELECT * INTO d FROM proposal_private.delivery_runs WHERE proposal_id=p_proposal FOR UPDATE;
 IF c.state IS DISTINCT FROM 'content_ready' OR p_command->>'operation' NOT IN ('get','revise') THEN RAISE invalid_parameter_value; END IF;
 IF p_command->>'operation'='revise' THEN
 SELECT command INTO old_command FROM proposal_private.content_revisions WHERE proposal_id=p_proposal AND key=p_command->>'idempotencyKey';
 IF FOUND THEN
 IF old_command IS DISTINCT FROM p_command THEN RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','IDEMPOTENCY_CONFLICT')); END IF;
 RETURN jsonb_build_object('http_status',200,'body',jsonb_build_object('saved',true,'replayed',true)); END IF;
 IF md5(c.result::text) IS DISTINCT FROM p_command->>'expectedVersion' OR d.state='running' THEN
 RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_CONTENT_OR_GENERATION_RUNNING')); END IF;
 IF p_content IS NULL OR jsonb_typeof(p_content->'slides') IS DISTINCT FROM 'array' OR octet_length(p_content::text)>2097152 THEN RAISE invalid_parameter_value; END IF;
 INSERT INTO proposal_private.content_revisions(proposal_id,owner_id,key,command,previous_content,previous_delivery)
 VALUES(p_proposal,p_actor,p_command->>'idempotencyKey',p_command,c.result,to_jsonb(d));
 UPDATE proposal_private.content_runs SET result=p_content,checkpoint=jsonb_set(checkpoint,'{writing}',p_content),updated_at=clock_timestamp(),
 trace=trace||jsonb_build_array(jsonb_build_object('stage','user_revision','slideId',p_command->>'slideId','at',clock_timestamp())) WHERE id=c.id;
 -- Source extraction/research/strategy and unaffected slides remain intact. The next explicit
 -- generation reuses content_ready and only repeats deterministic design/render/upload.
 DELETE FROM proposal_private.delivery_runs WHERE proposal_id=p_proposal;
 DELETE FROM proposal_private.proposal_reviews WHERE proposal_id=p_proposal;
 RETURN jsonb_build_object('http_status',200,'body',jsonb_build_object('saved',true,'regenerationRequired',true));
 END IF;
 IF p_report IS NULL OR octet_length(p_report::text)>2097152 OR p_report->>'version' IS DISTINCT FROM md5(c.result::text) OR
 (p_report->>'artifactId') IS DISTINCT FROM (CASE WHEN d.state='ready' THEN d.artifact_id::text ELSE NULL END) THEN
 RETURN jsonb_build_object('http_status',409,'body',jsonb_build_object('code','STALE_REVIEW_REFRESH_REQUIRED')); END IF;
 INSERT INTO proposal_private.proposal_reviews(proposal_id,owner_id,version,report) VALUES(p_proposal,p_actor,p_report->>'version',p_report)
 ON CONFLICT(proposal_id) DO UPDATE SET version=excluded.version,report=excluded.report,updated_at=clock_timestamp();
 RETURN jsonb_build_object('http_status',200,'body',p_report);
EXCEPTION WHEN invalid_parameter_value THEN RETURN jsonb_build_object('http_status',400,'body',jsonb_build_object('code','INVALID_REQUEST'));
END $$;
REVOKE ALL ON FUNCTION public.proposal_review_load(uuid,uuid),public.proposal_review_save(uuid,uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION proposal_private.delivery_snapshot(r proposal_private.delivery_runs) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('artifactId',r.artifact_id,'jobId',r.id,'proposalId',r.proposal_id,'state',r.state,'stage',r.stage,
 'idempotencyKey',r.key,'attempts',r.attempts,'error',r.error,'qa',r.qa,'trace',r.trace,'updatedAt',r.updated_at,
 'leaseExpiresAt',r.lease_until,'retryAllowed',r.attempts<3 AND (r.state='failed' OR (r.state='running' AND r.lease_until<=clock_timestamp())))
$$;
COMMIT;
