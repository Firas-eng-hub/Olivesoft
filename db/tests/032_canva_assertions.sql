-- 032 Canva designs: claims, single live run, resume, sync repointing, history, staleness and browser denial.
DO $$
DECLARE r jsonb; ws uuid:='00000000-0000-4000-8000-000000000001'; prop uuid; prop2 uuid; pptx uuid:=gen_random_uuid(); pdf uuid:=gen_random_uuid();
  claim jsonb; lease text; new_pptx uuid; new_pdf uuid;
  req jsonb:='{"schemaVersion":1,"title":"Canva round-trip","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"olivesoft-corporate@1.0.0","instructions":"","rfpArtifactId":null}';
  sha text:=repeat('a',64);
BEGIN
  prop:=(public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','canva-create-1','request',req))->'body'->>'id')::uuid;
  prop2:=(public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','canva-create-2','request',req))->'body'->>'id')::uuid;

  r:=public.canva_api(ws,prop,'get');
  ASSERT r->'body'->>'state'='none', 'no design yet: '||r::text;
  r:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-01"}');
  ASSERT r->'body'->>'code'='PROPOSAL_NOT_READY', 'open needs a ready delivery: '||r::text;

  INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version) VALUES
    (pptx,prop,ws,'pptx',ws||'/'||prop||'/1/'||pptx,'application/vnd.openxmlformats-officedocument.presentationml.presentation',100,sha,now(),'olivesoft-corporate@1.0.0'),
    (pdf,prop,ws,'pdf',ws||'/'||prop||'/1/'||pdf,'application/pdf',100,sha,now(),'olivesoft-corporate@1.0.0');
  INSERT INTO proposal_private.delivery_runs(proposal_id,owner_id,key,state,stage,attempts,artifact_id,pdf_artifact_id)
    VALUES(prop,ws,'delivery-key-1','ready','ready',1,pptx,pdf);
  ASSERT (SELECT source FROM proposal_private.artifacts WHERE id=pptx)='generated', 'existing artifacts default to generated';

  r:=public.canva_api('99999999-9999-4999-8999-999999999999',prop,'get');
  ASSERT (r->>'http_status')::int=401, 'unknown actor refused: '||r::text;
  r:=public.canva_api(ws,prop,'open','{"idempotencyKey":"bad"}');
  ASSERT (r->>'http_status')::int=400, 'invalid key refused: '||r::text;

  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-01"}');
  ASSERT claim->>'proceed'='true' AND claim->>'mode'='import' AND claim->'artifact'->>'id'=pptx::text, 'first open imports the current PPTX: '||claim::text;
  lease:=claim->>'lease_token';
  r:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-01"}');
  ASSERT (r->>'http_status')::int=202 AND r->>'proceed' IS NULL, 'same-key replay while importing starts nothing: '||r::text;
  r:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-02"}');
  ASSERT r->'body'->>'code'='CANVA_BUSY', 'second command while importing refused: '||r::text;
  r:=public.canva_api(ws,prop2,'get');
  ASSERT r->'body'->>'state'='none', 'other proposal unaffected';

  r:=public.canva_api(ws,prop,'job',jsonb_build_object('leaseToken',gen_random_uuid(),'jobId','job-1'));
  ASSERT r->'body'->>'code'='STALE_CANVA_RUN', 'wrong lease refused: '||r::text;
  r:=public.canva_api(ws,prop,'job',jsonb_build_object('leaseToken',lease,'jobId','job-1'));
  ASSERT r->>'proceed'='true', 'job recorded: '||r::text;

  -- Interrupted import resumes polling the recorded job instead of uploading again.
  UPDATE proposal_private.canva_designs SET lease_until=clock_timestamp()-interval '1 second' WHERE proposal_id=prop;
  ASSERT public.canva_api(ws,prop,'get')->'body'->>'state'='interrupted', 'expired lease reported as interrupted';
  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-03"}');
  ASSERT claim->>'mode'='poll' AND claim->>'provider_job_id'='job-1', 'interrupted import resumes polling: '||claim::text;
  lease:=claim->>'lease_token';
  r:=public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',lease,'designId','DAF1','editUrl','https://evil.test/design'));
  ASSERT (r->>'http_status')::int=400, 'non-Canva edit URL refused: '||r::text;
  r:=public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',lease,'designId','DAF1','editUrl','https://www.canva.com/design/DAF1/edit'));
  ASSERT r->'body'->>'state'='ready' AND r->'body'->>'editUrl'='https://www.canva.com/design/DAF1/edit' AND (r->'body'->>'designCurrent')::boolean, 'opened: '||r::text;
  r:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-04"}');
  ASSERT (r->>'http_status')::int=200 AND r->>'proceed' IS NULL, 'fresh current design returned without a run: '||r::text;
  UPDATE proposal_private.canva_designs SET edit_url_verified_at=now()-interval '26 days' WHERE proposal_id=prop;
  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-05"}');
  ASSERT claim->>'mode'='refresh' AND claim->>'design_id'='DAF1', 'old link is refreshed, not re-imported: '||claim::text;
  PERFORM public.canva_api(ws,prop,'opened',jsonb_build_object('leaseToken',claim->>'lease_token','designId','DAF1','editUrl','https://www.canva.com/design/DAF1/edit'));

  -- Only one live run across proposals (shared company credential).
  claim:=public.canva_api(ws,prop,'sync','{"idempotencyKey":"sync-key-01"}');
  ASSERT claim->>'mode'='export' AND (claim->>'revision')::int=2, 'sync claim: '||claim::text;
  INSERT INTO proposal_private.delivery_runs(proposal_id,owner_id,key,state,stage,attempts) VALUES(prop2,ws,'delivery-key-2','ready','ready',1);
  r:=public.canva_api(ws,prop2,'open','{"idempotencyKey":"open-key-99"}');
  ASSERT r->'body'->>'code'='CANVA_BUSY', 'concurrent run on another proposal refused: '||r::text;

  new_pptx:=(claim->>'pptx_id')::uuid; new_pdf:=(claim->>'pdf_id')::uuid;
  r:=public.canva_api(ws,prop,'synced',jsonb_build_object('leaseToken',claim->>'lease_token','revision',1,
    'pptx',jsonb_build_object('id',new_pptx,'sha256',sha,'sizeBytes',200),'pdf',jsonb_build_object('id',new_pdf,'sha256',sha,'sizeBytes',300)));
  ASSERT (r->>'http_status')::int=400, 'revision must increase: '||r::text;
  r:=public.canva_api(ws,prop,'synced',jsonb_build_object('leaseToken',claim->>'lease_token','revision',2,
    'pptx',jsonb_build_object('id',new_pptx,'sha256',sha,'sizeBytes',200),'pdf',jsonb_build_object('id',new_pdf,'sha256',sha,'sizeBytes',300)));
  ASSERT r->'body'->>'state'='ready' AND r->'body'->'current'->>'source'='canva' AND (r->'body'->'current'->>'revision')::int=2
    AND (r->'body'->>'designCurrent')::boolean AND r->'body'->>'lastSyncedAt' IS NOT NULL, 'synced: '||r::text;
  ASSERT (SELECT artifact_id=new_pptx AND pdf_artifact_id=new_pdf AND state='ready' FROM proposal_private.delivery_runs WHERE proposal_id=prop), 'delivery repointed';
  ASSERT (SELECT path FROM proposal_private.artifacts WHERE id=new_pdf)=ws||'/'||prop||'/2/'||new_pdf, 'revision path';
  ASSERT EXISTS(SELECT 1 FROM proposal_private.artifacts WHERE id=pptx), 'previous artifacts kept as history';
  r:=public.proposal_delivery_begin(ws,prop,NULL,'download',new_pdf);
  ASSERT r->>'download'='true', 'existing download claim serves the Canva PDF: '||r::text;
  r:=public.proposal_delivery_begin(ws,prop,NULL,'download',pdf);
  ASSERT (r->>'http_status')::int=404, 'superseded PDF no longer downloadable as current: '||r::text;
  r:=public.canva_api(ws,prop,'sync','{"idempotencyKey":"sync-key-01"}');
  ASSERT r->'body'->>'replayed'='true' AND r->>'proceed' IS NULL, 'sync replay creates nothing: '||r::text;

  -- A sync whose base was regenerated meanwhile is refused and never overwrites newer files.
  claim:=public.canva_api(ws,prop,'sync','{"idempotencyKey":"sync-key-02"}');
  pptx:=gen_random_uuid();
  INSERT INTO proposal_private.artifacts(id,proposal_id,owner_id,kind,path,mime_type,size_bytes,sha256,verified_at,template_version) VALUES
    (pptx,prop,ws,'pptx',ws||'/'||prop||'/1/'||pptx,'application/vnd.openxmlformats-officedocument.presentationml.presentation',100,sha,now(),'olivesoft-corporate@1.0.0');
  UPDATE proposal_private.delivery_runs SET artifact_id=pptx WHERE proposal_id=prop;
  r:=public.canva_api(ws,prop,'synced',jsonb_build_object('leaseToken',claim->>'lease_token','revision',3,
    'pptx',jsonb_build_object('id',gen_random_uuid(),'sha256',sha,'sizeBytes',200),'pdf',jsonb_build_object('id',gen_random_uuid(),'sha256',sha,'sizeBytes',300)));
  ASSERT r->'body'->>'errorCode'='CANVA_SYNC_STALE' AND NOT (r->'body'->>'designCurrent')::boolean AND r->'body'->>'editUrl' IS NULL, 'stale sync refused: '||r::text;
  ASSERT NOT EXISTS(SELECT 1 FROM proposal_private.artifacts WHERE proposal_id=prop AND revision=3), 'no revision 3';
  r:=public.canva_api(ws,prop,'sync','{"idempotencyKey":"sync-key-03"}');
  ASSERT r->'body'->>'code'='CANVA_DESIGN_MISSING', 'outdated design cannot sync: '||r::text;
  claim:=public.canva_api(ws,prop,'open','{"idempotencyKey":"open-key-06"}');
  ASSERT claim->>'mode'='import' AND claim->>'design_id' IS NULL, 'outdated design is re-imported: '||claim::text;

  -- Failure keeps delivery untouched.
  r:=public.canva_api(ws,prop,'fail',jsonb_build_object('leaseToken',claim->>'lease_token','code','CANVA_AUTHORIZATION_REQUIRED'));
  ASSERT r->'body'->>'state'='failed' AND r->'body'->>'errorCode'='CANVA_AUTHORIZATION_REQUIRED', 'failure recorded: '||r::text;
  ASSERT (SELECT state FROM proposal_private.delivery_runs WHERE proposal_id=prop)='ready', 'delivery still ready';

  ASSERT NOT has_table_privilege('authenticated','proposal_private.canva_designs','SELECT'), 'browser role cannot read designs';
  ASSERT NOT has_function_privilege('anon','public.canva_api(uuid,uuid,text,jsonb)','EXECUTE'), 'anon cannot call canva_api';
  ASSERT NOT has_function_privilege('authenticated','public.canva_api(uuid,uuid,text,jsonb)','EXECUTE'), 'authenticated cannot call canva_api';
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='olivesoft_n8n') THEN
    ASSERT has_function_privilege('olivesoft_n8n','public.canva_api(uuid,uuid,text,jsonb)','EXECUTE'), 'backend role can call canva_api';
    ASSERT has_table_privilege('olivesoft_n8n','proposal_private.canva_designs','SELECT'), 'backend role can read designs';
  END IF;
  RAISE NOTICE '032 Canva assertions passed';
END $$;
