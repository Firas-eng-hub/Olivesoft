-- 033 Canva remote changes: baseline recorded at import/sync, kept by a refresh, exposed by the read-only check.
DO $$
DECLARE r jsonb; ws uuid:='00000000-0000-4000-8000-000000000001'; prop uuid; pptx uuid:=gen_random_uuid(); pdf uuid:=gen_random_uuid();
  claim jsonb; sha text:=repeat('b',64);
  req jsonb:='{"schemaVersion":1,"title":"Canva remote change","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"olivesoft-corporate@1.0.0","instructions":"","rfpArtifactId":null}';
BEGIN
  prop:=(public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','canva-033-create','request',req))->'body'->>'id')::uuid;
  INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version) VALUES
    (pptx,prop,ws,'pptx',ws||'/'||prop||'/1/'||pptx,'application/vnd.openxmlformats-officedocument.presentationml.presentation',100,sha,now(),'olivesoft-corporate@1.0.0'),
    (pdf,prop,ws,'pdf',ws||'/'||prop||'/1/'||pdf,'application/pdf',100,sha,now(),'olivesoft-corporate@1.0.0');
  INSERT INTO proposal_private.delivery_runs(proposal_id,owner_id,key,state,stage,attempts,artifact_id,pdf_artifact_id)
    VALUES(prop,ws,'delivery-033-key','ready','ready',1,pptx,pdf);

  ASSERT public.canva_api(ws,prop,'check')->>'check' IS NULL, 'no design: nothing to check';
  ASSERT public.canva_api('99999999-9999-4999-8999-999999999999',prop,'check')->>'http_status'='401', 'unknown actor refused';

  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-033-01"}');
  ASSERT claim->>'mode'='import', 'first open imports: '||claim::text;
  ASSERT public.canva_api(ws,prop,'check')->>'check' IS NULL, 'no check while importing';
  r:=public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',claim->>'lease_token','designId','DAF33','editUrl','https://www.canva.com/design/DAF33/edit','remoteUpdatedAt','abc'));
  ASSERT (r->>'http_status')::int=400, 'non-numeric timestamp refused: '||r::text;
  r:=public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',claim->>'lease_token','designId','DAF33','editUrl','https://www.canva.com/design/DAF33/edit','remoteUpdatedAt',1000));
  ASSERT r->'body'->>'state'='ready', 'opened with baseline: '||r::text;
  r:=public.canva_api(ws,prop,'check');
  ASSERT r->>'check'='true' AND r->>'design_id'='DAF33' AND (r->>'remote_updated_at')::bigint=1000, 'check returns design and baseline: '||r::text;
  ASSERT r->'body'->>'state'='ready' AND (r->'body'->>'designCurrent')::boolean, 'check carries the snapshot';

  -- A refresh renews the link and must not move the baseline (pending edits stay pending).
  UPDATE proposal_private.canva_designs SET edit_url_verified_at=now()-interval '26 days' WHERE proposal_id=prop;
  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-033-02"}');
  ASSERT claim->>'mode'='refresh', 'old link refreshes: '||claim::text;
  PERFORM public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',claim->>'lease_token','designId','DAF33','editUrl','https://www.canva.com/design/DAF33/edit'));
  r:=public.canva_api(ws,prop,'check');
  ASSERT (r->>'remote_updated_at')::bigint=1000, 'refresh kept the baseline: '||r::text;

  -- A sync moves the baseline to the value read before the export.
  claim:=public.canva_api(ws,prop,'sync','{"idempotencyKey":"sync-033-01"}');
  ASSERT claim->>'mode'='export', 'sync claim';
  r:=public.canva_api(ws,prop,'synced',jsonb_build_object('leaseToken',claim->>'lease_token','revision',2,'remoteUpdatedAt',2500,
    'pptx',jsonb_build_object('id',claim->>'pptx_id','sha256',sha,'sizeBytes',200),'pdf',jsonb_build_object('id',claim->>'pdf_id','sha256',sha,'sizeBytes',300)));
  ASSERT r->'body'->>'state'='ready', 'synced: '||r::text;
  r:=public.canva_api(ws,prop,'check');
  ASSERT (r->>'remote_updated_at')::bigint=2500, 'sync moved the baseline: '||r::text;

  -- A new import (design no longer matches the current files) starts without a baseline.
  pptx:=gen_random_uuid();
  INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version) VALUES
    (pptx,prop,ws,'pptx',ws||'/'||prop||'/1/'||pptx,'application/vnd.openxmlformats-officedocument.presentationml.presentation',100,sha,now(),'olivesoft-corporate@1.0.0');
  UPDATE proposal_private.delivery_runs SET artifact_id=pptx WHERE proposal_id=prop;
  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-033-03"}');
  ASSERT claim->>'mode'='import', 'outdated design is imported again: '||claim::text;
  ASSERT (SELECT remote_updated_at IS NULL FROM proposal_private.canva_designs WHERE proposal_id=prop), 'import reset the baseline';
  r:=public.canva_api(ws,prop,'fail',jsonb_build_object('leaseToken',claim->>'lease_token','code','CANVA_REQUEST_FAILED'));
  ASSERT public.canva_api(ws,prop,'check')->>'check' IS NULL, 'failed design is not checked';

  ASSERT has_function_privilege('anon','public.canva_api(uuid,uuid,text,jsonb)','EXECUTE')=false, 'anon still cannot call canva_api';
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='olivesoft_n8n') THEN
    ASSERT has_function_privilege('olivesoft_n8n','public.canva_api(uuid,uuid,text,jsonb)','EXECUTE'), 'backend role keeps access after the replace';
  END IF;
  RAISE NOTICE '033 Canva assertions passed';
END $$;
