-- Disposable database only, after auth fixture and migration 008.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.assert(ok boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',label; END IF; END $$;
CREATE TEMP TABLE test_ids(name text PRIMARY KEY,id uuid);
DO $$
DECLARE
 a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
 request jsonb:='{"schemaVersion":1,"title":"Synthetic foundation","clientName":"Example buyer","bidderName":"Example bidder","language":"en","desiredSlideCount":10,"templateVersion":"unapproved-v1","instructions":"","rfpArtifactId":null}';
 r jsonb; replay jsonb; other jsonb; pid uuid; jid uuid; claim jsonb; token uuid; expired uuid;
BEGIN
 PERFORM pg_temp.assert((public.proposal_foundation_api(NULL,'list','{"limit":10,"offset":0}')->>'http_status')::integer=401,'null actor denied');
 PERFORM pg_temp.assert((public.proposal_foundation_api('33333333-3333-4333-8333-333333333333','list','{"limit":10,"offset":0}')->>'http_status')::integer=401,'anonymous account denied');
 r:=public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','create-key-01','request',request));
 PERFORM pg_temp.assert(r->>'http_status'='201' AND r#>>'{body,status}'='draft' AND r#>'{body,jobs}'='[]'::jsonb,'create is persisted draft without fake jobs');
 pid:=(r#>>'{body,id}')::uuid; INSERT INTO test_ids VALUES('proposal_a',pid);
 replay:=public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','create-key-01','request',request));
 PERFORM pg_temp.assert(replay->>'http_status'='200' AND replay#>>'{body,id}'=pid::text,'create replay');
 r:=public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','create-key-01','request',request||'{"title":"Conflict"}'));
 PERFORM pg_temp.assert(r->>'http_status'='409','create conflicting replay');
 other:=public.proposal_foundation_api(b,'create',jsonb_build_object('idempotencyKey','create-key-01','request',request));
 PERFORM pg_temp.assert(other->>'http_status'='201' AND other#>>'{body,id}'<>pid::text,'keys scoped by owner');
 INSERT INTO test_ids VALUES('proposal_b',(other#>>'{body,id}')::uuid);
 FOREACH r IN ARRAY ARRAY[
   public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','invalid-01','request',request||'{"ownerId":"forged"}')),
   public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','invalid-02','request',request||'{"desiredSlideCount":0}')),
   public.proposal_foundation_api(a,'create',jsonb_build_object('idempotencyKey','invalid-03','request',request||'{"rfpArtifactId":"11111111-1111-4111-8111-111111111111"}')),
   public.proposal_foundation_api(a,'create','{"request":null,"idempotencyKey":"invalid-04"}'),
   public.proposal_foundation_api(a,'list','{"limit":101,"offset":0}'),
   public.proposal_foundation_api(a,'list','{"limit":1.5,"offset":0}'),
   public.proposal_foundation_api(a,'get','{"proposalId":"bad"}')
 ] LOOP PERFORM pg_temp.assert(r->>'http_status'='400','invalid request rejected in SQL'); END LOOP;
 FOR r IN SELECT public.proposal_foundation_api(b,op,jsonb_build_object('proposalId',pid)||CASE WHEN op='get' THEN '{}' ELSE '{"idempotencyKey":"foreign-key-01"}'::jsonb END) FROM unnest(ARRAY['get','queue','retry']) op LOOP
   PERFORM pg_temp.assert(r->>'http_status'='404','cross-owner get/mutation denied');
 END LOOP;
 r:=public.proposal_foundation_api(a,'list','{"limit":10,"offset":0}');
 PERFORM pg_temp.assert(jsonb_array_length(r#>'{body,items}')=1 AND r#>>'{body,items,0,id}'=pid::text,'list owner filtered');
 PERFORM pg_temp.assert(public.proposal_foundation_api(a,'list','{"limit":10,"offset":1}')#>'{body,items}'='[]'::jsonb,'pagination');
 r:=public.proposal_foundation_api(a,'queue',jsonb_build_object('proposalId',pid,'idempotencyKey','queue-key-01'));
 PERFORM pg_temp.assert(r->>'http_status'='202' AND r#>>'{body,status}'='queued','durable queue');
 jid:=(r#>>'{body,jobs,0,jobId}')::uuid; INSERT INTO test_ids VALUES('job_a',jid);
 PERFORM pg_temp.assert(public.proposal_foundation_api(a,'queue',jsonb_build_object('proposalId',pid,'idempotencyKey','queue-key-01'))->>'http_status'='200','queue replay');
 PERFORM pg_temp.assert(public.proposal_foundation_api(a,'queue',jsonb_build_object('proposalId',pid,'idempotencyKey','queue-key-02'))->>'http_status'='409','illegal double queue denied');
 PERFORM pg_temp.assert(NOT public.finish_proposal_foundation_job(jid,gen_random_uuid(),true),'cannot finish unclaimed job');
 claim:=public.claim_proposal_foundation_job(jid); token:=(claim#>>'{result,lease_token}')::uuid;
 PERFORM pg_temp.assert(claim->>'operation'='proposal_foundation' AND claim->>'schema_version'='1' AND claim ?& ARRAY['job_id','lead_id','input','result','warnings'],'envelope preserved');
 PERFORM pg_temp.assert(public.claim_proposal_foundation_job(jid) IS NULL,'no concurrent active claim');
 PERFORM pg_temp.assert(NOT public.finish_proposal_foundation_job(jid,gen_random_uuid(),true),'wrong token denied');
 PERFORM pg_temp.assert(NOT public.finish_proposal_foundation_job(jid,token,false,'{}'),'failure needs bounded diagnostic');
 UPDATE proposal_private.jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id=jid;
 PERFORM pg_temp.assert(NOT public.finish_proposal_foundation_job(jid,token,true),'expired lease denied');
 expired:=token; claim:=public.claim_proposal_foundation_job(jid); token:=(claim#>>'{result,lease_token}')::uuid;
 PERFORM pg_temp.assert(token<>expired AND NOT public.finish_proposal_foundation_job(jid,expired,true),'stale worker fenced after recovery');
 PERFORM pg_temp.assert(public.finish_proposal_foundation_job(jid,token,false,'{"code":"FIXTURE_FAILURE","message":"Synthetic failure"}'),'failure persisted');
 r:=public.proposal_foundation_api(a,'retry',jsonb_build_object('proposalId',pid,'idempotencyKey','retry-key-01'));
 PERFORM pg_temp.assert(r->>'http_status'='202' AND r#>>'{body,jobs,0,jobId}'=jid::text AND r#>>'{body,jobs,0,attempts}'='2','retry preserves identity and budget');
 claim:=public.claim_proposal_foundation_job(jid); token:=(claim#>>'{result,lease_token}')::uuid;
 PERFORM pg_temp.assert(public.finish_proposal_foundation_job(jid,token,true),'authorized completion');
 PERFORM pg_temp.assert(NOT public.finish_proposal_foundation_job(jid,token,true),'completed job cannot be rewritten');
 r:=public.proposal_foundation_api(a,'get',jsonb_build_object('proposalId',pid));
 PERFORM pg_temp.assert(r#>>'{body,status}'='foundation_ready' AND r#>>'{body,jobs,0,checkpoint,foundation,initialized}'='true' AND r#>'{body,artifacts}'='[]'::jsonb,'foundation checkpoint is not generated artifacts');
 PERFORM pg_temp.assert(public.proposal_foundation_api(a,'retry',jsonb_build_object('proposalId',pid,'idempotencyKey','retry-key-01'))->>'http_status'='200','retry alias replay survives completion');
 PERFORM pg_temp.assert(public.proposal_foundation_api(a,'retry',jsonb_build_object('proposalId',pid,'idempotencyKey','retry-key-02'))->>'http_status'='409','completed task cannot retry');
 PERFORM pg_temp.assert((SELECT count(*)=1 FROM proposal_private.jobs WHERE proposal_id=pid),'single logical job');
 -- Artifact ownership and namespace constraints; synthetic metadata only, no file claims.
 BEGIN
   INSERT INTO proposal_private.artifacts(proposal_id,owner_id,path,kind,mime_type,size_bytes,sha256)
   VALUES(pid,b,'wrong','pdf','application/pdf',100,repeat('a',64));
   RAISE EXCEPTION 'foreign artifact accepted';
 EXCEPTION WHEN foreign_key_violation OR check_violation THEN NULL; END;
 INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,path,kind,mime_type,size_bytes,sha256)
 VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',pid,a,a::text||'/'||pid::text||'/1/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','pdf','application/pdf',100,repeat('a',64));
END $$;
-- Real PostgreSQL role/RLS checks, not only application filtering.
GRANT SELECT ON test_ids TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM proposal_private.proposals)<>1 OR
    EXISTS(SELECT 1 FROM proposal_private.jobs) OR EXISTS(SELECT 1 FROM proposal_private.artifacts) OR
    EXISTS(SELECT 1 FROM proposal_private.events) THEN RAISE EXCEPTION 'RLS leaked owner A data'; END IF;
 BEGIN
  PERFORM public.proposal_foundation_api('11111111-1111-4111-8111-111111111111','list','{"limit":10,"offset":0}');
  RAISE EXCEPTION 'browser could forge service actor';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.claim_proposal_foundation_job((SELECT id FROM test_ids WHERE name='job_a'));
  RAISE EXCEPTION 'browser could claim task';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE proposal_private.proposals SET status='foundation_ready';
  RAISE EXCEPTION 'browser could mutate state';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.proposal_foundation_api(uuid,text,jsonb)','EXECUTE') OR
    has_function_privilege('authenticated','public.finish_proposal_foundation_job(uuid,uuid,boolean,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'public service/worker grants'; END IF;
END $$;
ROLLBACK;
\echo Phase 1 SQL assertions passed
