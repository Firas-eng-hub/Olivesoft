-- Disposable database only, after 009 and integration fixtures.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM proposal_private.artifacts) THEN RAISE EXCEPTION 'Foreign artifact exposed'; END IF;
 BEGIN
  PERFORM * FROM proposal_private.rfp_ingestions;
  RAISE EXCEPTION 'Browser could read raw text and lease tokens';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.begin_rfp_ingestion('11111111-1111-4111-8111-111111111111',gen_random_uuid(),'forged-key-01','rfp.txt','Data');
  RAISE EXCEPTION 'Browser could forge service actor';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.finish_rfp_ingestion(gen_random_uuid(),gen_random_uuid(),NULL,false);
  RAISE EXCEPTION 'Browser could finalize ingestion';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
