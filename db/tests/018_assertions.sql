-- New lead proposals use template 2.0.0; delivery accepts 1.0.0 and 2.0.0 and records the proposal's version.
DO $$
DECLARE r jsonb; lead uuid:=gen_random_uuid(); pid uuid; ws uuid:='00000000-0000-4000-8000-000000000001';
 old_req jsonb:='{"schemaVersion":1,"title":"Old","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"olivesoft-corporate@1.0.0","instructions":"","rfpArtifactId":null}';
 bad_req jsonb:='{"schemaVersion":1,"title":"Bad","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"unapproved-v1","instructions":"","rfpArtifactId":null}';
 old_id uuid; bad_id uuid;
BEGIN
  INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status) VALUES
   (lead,'Plateforme de données','ted','{"organization":"Ville"}','{"title":"Plateforme de données","summary":"Le présent marché porte sur une plateforme de données."}',70,'matched');
  INSERT INTO public.opportunity_acceptances(lead_id,comments,priorities) VALUES (lead,'','');
  r := public.proposal_seed_from_lead(lead);
  pid := (r->>'proposal_id')::uuid;
  ASSERT (SELECT request->>'templateVersion' FROM proposal_private.proposals WHERE id=pid)='olivesoft-corporate@2.0.0', 'new seeds use 2.0.0: '||r::text;

  old_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-old-0001','request',old_req))#>>'{body,id}')::uuid;
  bad_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-bad-0001','request',bad_req))#>>'{body,id}')::uuid;
  INSERT INTO proposal_private.rfp_ingestions(proposal_id,owner_id,key,filename,original_text,sha256,status,analysis)
   SELECT id,ws,'rfp-key-'||left(id::text,8),'o.txt','x',repeat('a',64),'analyzed','{}' FROM proposal_private.proposals WHERE id IN (pid,old_id,bad_id);

  r := public.proposal_delivery_begin(ws,pid,'deliver-v2-01','generate');
  ASSERT (r->>'proceed')::boolean, '2.0.0 proposal can be delivered: '||r::text;
  r := public.proposal_delivery_begin(ws,old_id,'deliver-v1-01','generate');
  ASSERT (r->>'proceed')::boolean, '1.0.0 proposal still delivers: '||r::text;
  r := public.proposal_delivery_begin(ws,bad_id,'deliver-bad-01','generate');
  ASSERT r#>>'{body,code}'='RFP_OR_TEMPLATE_NOT_READY', 'unapproved template refused: '||r::text;

  ASSERT pg_get_functiondef('public.proposal_delivery_advance(uuid,uuid,text,jsonb)'::regprocedure) LIKE '%pr.request->>''templateVersion''%', 'artifacts take the proposal template version';
  RAISE NOTICE '018 template v2 assertions passed';
END $$;
