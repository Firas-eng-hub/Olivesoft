-- New lead proposals use template 2.0.1; delivery accepts 1.0.0, 2.0.0 and 2.0.1 and still refuses unknown versions.
DO $$
DECLARE r jsonb; lead uuid:=gen_random_uuid(); pid uuid; ws uuid:='00000000-0000-4000-8000-000000000001';
 req jsonb:='{"schemaVersion":1,"title":"Old","clientName":"Client","bidderName":"OliveSoft","language":"fr","desiredSlideCount":12,"templateVersion":"olivesoft-corporate@2.0.0","instructions":"","rfpArtifactId":null}';
 v2_id uuid; bad_id uuid;
BEGIN
  INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status) VALUES
   (lead,'Plateforme de données','ted','{"organization":"Ville"}','{"title":"Plateforme de données","summary":"Le présent marché porte sur une plateforme de données."}',70,'matched');
  INSERT INTO public.opportunity_acceptances(lead_id,comments,priorities) VALUES (lead,'','');
  r := public.proposal_seed_from_lead(lead);
  pid := (r->>'proposal_id')::uuid;
  ASSERT (SELECT request->>'templateVersion' FROM proposal_private.proposals WHERE id=pid)='olivesoft-corporate@2.0.1', 'new seeds use 2.0.1: '||r::text;

  v2_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-034-v2','request',req))#>>'{body,id}')::uuid;
  bad_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-034-bad','request',
   jsonb_set(req,'{templateVersion}','"olivesoft-corporate@9.9.9"')))#>>'{body,id}')::uuid;
  INSERT INTO proposal_private.rfp_ingestions(proposal_id,owner_id,key,filename,original_text,sha256,status,analysis)
   SELECT id,ws,'rfp-034-'||left(id::text,8),'o.txt','x',repeat('a',64),'analyzed','{}' FROM proposal_private.proposals WHERE id IN (pid,v2_id,bad_id);

  r := public.proposal_delivery_begin(ws,pid,'deliver-034-v201','generate');
  ASSERT (r->>'proceed')::boolean, '2.0.1 proposal can be delivered: '||r::text;
  r := public.proposal_delivery_begin(ws,v2_id,'deliver-034-v200','generate');
  ASSERT (r->>'proceed')::boolean, '2.0.0 proposal still delivers: '||r::text;
  r := public.proposal_delivery_begin(ws,bad_id,'deliver-034-bad','generate');
  ASSERT r#>>'{body,code}'='RFP_OR_TEMPLATE_NOT_READY', 'unknown template refused: '||r::text;
  RAISE NOTICE '034 template 2.0.1 assertions passed';
END $$;
