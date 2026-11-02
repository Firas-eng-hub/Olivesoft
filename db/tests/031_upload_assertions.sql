BEGIN;
SET ROLE olivesoft_n8n;
DO $$ DECLARE r jsonb; v jsonb; claim jsonb; recovered_lead uuid; recovered_job uuid; payload jsonb:=jsonb_build_object('filename','source.txt','mime','text/plain','size',10485760,'sha256',repeat('a',64),'meta',jsonb_build_object('title','Valid tender','organization','Agency','summary','','deadline',null)); BEGIN
 r:=public.tender_upload_begin('upload-test-0001',payload); v:=r->'intent';
 IF r->>'http_status'<>'200' OR v->>'path' NOT LIKE 'intents/%/source' THEN RAISE EXCEPTION 'init failed: %',r; END IF;
 r:=public.tender_upload_begin('upload-test-0001',payload);
 IF r->'intent'->>'id'<>v->>'id' THEN RAISE EXCEPTION 'Replay created another intent'; END IF;
 r:=public.tender_upload_begin('upload-test-0001',payload||'{"size":1}');
 IF r->'body'->>'code'<>'KEY_CONFLICT' THEN RAISE EXCEPTION 'Conflicting replay accepted'; END IF;
 r:=public.tender_upload_begin('upload-test-oversized',payload||'{"size":10485761}');
 IF r->>'http_status'<>'413' THEN RAISE EXCEPTION 'Oversized accepted'; END IF;
 claim:=public.tender_upload_claim((v->>'id')::uuid);
 r:=public.tender_upload_claim((v->>'id')::uuid);
 IF r->'body'->>'code'<>'UPLOAD_BUSY' THEN RAISE EXCEPTION 'Concurrent completion accepted'; END IF;
 r:=public.tender_upload_finish((v->>'id')::uuid,gen_random_uuid(),'{"lead_id":"bad"}');
 IF r->'body'->>'code'<>'UPLOAD_LEASE_LOST' THEN RAISE EXCEPTION 'Stale lease accepted'; END IF;
 -- Interrupted completion can be claimed again; an old worker remains fenced.
 UPDATE public.tender_upload_intents SET lease_until=now()-interval '1 second' WHERE id=(v->>'id')::uuid;
 r:=public.tender_upload_claim((v->>'id')::uuid);
 IF r->>'http_status'<>'200' OR r->'intent'->>'lease_token'=claim->'intent'->>'lease_token' THEN RAISE EXCEPTION 'Interrupted completion not recovered'; END IF;
 claim:=r;
 r:=public.tender_upload_finish((v->>'id')::uuid,(claim->'intent'->>'lease_token')::uuid,'{"lead_id":"lead","job_id":"job"}');
 IF r->>'http_status'<>'202' THEN RAISE EXCEPTION 'Finish failed'; END IF;
 r:=public.tender_upload_claim((v->>'id')::uuid);
 IF r->'body'->>'job_id'<>'job' THEN RAISE EXCEPTION 'Completed replay lost result'; END IF;
 r:=public.tender_upload_begin('upload-test-expired',payload);v:=r->'intent';
 UPDATE public.tender_upload_intents SET expires_at=now()-interval '1 second' WHERE id=(v->>'id')::uuid;
 r:=public.tender_upload_claim((v->>'id')::uuid);
 IF r->'body'->>'code'<>'UPLOAD_EXPIRED' THEN RAISE EXCEPTION 'Expired upload accepted'; END IF;
 -- Crash between the existing intake commit and completion acknowledgment must not re-extract.
 r:=public.tender_upload_begin('upload-test-committed',payload);v:=r->'intent';
 INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status) VALUES('Committed upload','manual','{}','{}',0,'detected') RETURNING id INTO recovered_lead;
 INSERT INTO public.pipeline_jobs(lead_id,operation,idempotency_key,request_hash,input) VALUES(recovered_lead,'intake','upload-'||(v->>'id'),'hash','{"requirements":["Recover original intake"]}') RETURNING id INTO recovered_job;
 r:=public.tender_upload_claim((v->>'id')::uuid);
 IF r->>'http_status'<>'202' OR r->'body'->>'job_id'<>recovered_job::text THEN RAISE EXCEPTION 'Committed intake lost after interruption: %',r; END IF;
END $$;
RESET ROLE;
ROLLBACK;
