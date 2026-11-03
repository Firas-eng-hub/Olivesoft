-- New lead proposals use template 2.1.0; delivery accepts 2.0.x and 2.1.0, still refuses unknown versions,
-- and the lead status returns the fields a ready deck still needs.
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
  ASSERT (SELECT request->>'templateVersion' FROM proposal_private.proposals WHERE id=pid)='olivesoft-corporate@2.1.0', 'new seeds use 2.1.0: '||r::text;

  v2_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-035-v2','request',req))#>>'{body,id}')::uuid;
  bad_id := (public.proposal_foundation_api(ws,'create',jsonb_build_object('idempotencyKey','tmpl-035-bad','request',
   jsonb_set(req,'{templateVersion}','"olivesoft-corporate@9.9.9"')))#>>'{body,id}')::uuid;
  INSERT INTO proposal_private.rfp_ingestions(proposal_id,owner_id,key,filename,original_text,sha256,status,analysis)
   SELECT id,ws,'rfp-035-'||left(id::text,8),'o.txt','x',repeat('a',64),'analyzed','{}' FROM proposal_private.proposals WHERE id IN (pid,v2_id,bad_id);

  r := public.proposal_delivery_begin(ws,pid,'deliver-035-v201','generate');
  ASSERT (r->>'proceed')::boolean, '2.1.0 proposal can be delivered: '||r::text;
  r := public.proposal_delivery_begin(ws,v2_id,'deliver-035-v200','generate');
  ASSERT (r->>'proceed')::boolean, '2.0.0 proposal still delivers: '||r::text;
  r := public.proposal_delivery_begin(ws,bad_id,'deliver-035-bad','generate');
  ASSERT r#>>'{body,code}'='RFP_OR_TEMPLATE_NOT_READY', 'unknown template refused: '||r::text;
  UPDATE proposal_private.delivery_runs SET state='ready',stage='ready',lease_token=NULL,lease_until=NULL,
   qa='{"fieldsToComplete":[{"slideId":"slide-2","slide":2,"field":"[EFFECTIF]","expected":"Nombre de collaborateurs"}]}'
   WHERE proposal_id=pid;
  ASSERT (SELECT fields_to_complete->0->>'field' FROM public.lead_proposal_status(ARRAY[lead]))='[EFFECTIF]', 'lead status returns the fields to complete';
  ASSERT (SELECT count(*) FROM public.lead_draft_status(ARRAY[lead]))=0, 'draft status keeps its shape';
  RAISE NOTICE '035 template 2.1.0 assertions passed';
END $$;
