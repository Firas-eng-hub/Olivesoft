-- Accepted, matched leads seed exactly one workspace proposal with a parseable RFP text.
DO $$
DECLARE r jsonb; r2 jsonb; fr uuid:=gen_random_uuid(); en uuid:=gen_random_uuid(); open_lead uuid:=gen_random_uuid(); pid uuid;
BEGIN
  INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status,deadline) VALUES
   (fr,'Plateforme de monitoring Grand Genève','ted','{"organization":"Grand Genève"}',
    '{"title":"Plateforme de monitoring Grand Genève","summary":"Le présent marché a pour objet la mise en place d''une plateforme de données pour le Grand Genève.","source_url":"https://ted.europa.eu/en/notice/-/detail/1-2026","requirements":["ignored when judgments exist"]}',70,'matched','2026-11-12'),
   (en,'Data platform for the city','ted','{"organization":"City of Test"}',
    '{"title":"Data platform for the city","summary":"The city will procure services for the data platform and this contract is for the support of the services.","requirements":["The supplier shall provide support.","An offline mode is optional."]}',70,'matched',NULL),
   (open_lead,'Not accepted','ted','{}','{"title":"Not accepted"}',10,'matched',NULL);
  INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status) VALUES
   (fr,'R-01','Le soumissionnaire doit fournir un planning de livraison.',true,'unknown'),
   (fr,'R-02','Un mode hors ligne est souhaité.',false,'unknown');
  INSERT INTO public.opportunity_acceptances(lead_id,comments,priorities) VALUES (fr,'Focus data','Delivery speed'),(en,'','');

  r := public.proposal_seed_from_lead(open_lead);
  ASSERT r->>'code'='NOT_ACCEPTED', 'no seed without acceptance: '||r::text;
  ASSERT NOT EXISTS(SELECT 1 FROM proposal_private.proposals WHERE lead_id=open_lead), 'no proposal for unaccepted lead';

  r := public.proposal_seed_from_lead(fr);
  ASSERT (r->>'ok')::boolean, 'fr seed ok: '||r::text;
  pid := (r->>'proposal_id')::uuid;
  ASSERT r->>'language'='fr', 'french offer detected';
  ASSERT (SELECT request->>'clientName' FROM proposal_private.proposals WHERE id=pid)='Grand Genève', 'client from organization';
  ASSERT (SELECT owner_id FROM proposal_private.proposals WHERE id=pid)='00000000-0000-4000-8000-000000000001', 'workspace actor owns it';
  ASSERT (SELECT request->>'instructions' FROM proposal_private.proposals WHERE id=pid) LIKE '%Priorities: Delivery speed%', 'acceptance notes carried';
  ASSERT r->>'rfp_text' LIKE E'%## Mandatory requirements\n- Le soumissionnaire doit fournir un planning de livraison.%', 'mandatory judgments listed';
  ASSERT r->>'rfp_text' LIKE E'%## Technical requirements\n- Un mode hors ligne est souhaité.%', 'optional judgments listed';
  ASSERT r->>'rfp_text' LIKE E'%## Dates\nSubmission deadline: 2026-11-12%', 'deadline as ISO date';
  ASSERT r->>'rfp_text' NOT LIKE '%ignored when judgments exist%', 'judgments preferred over raw requirements';

  r2 := public.proposal_seed_from_lead(fr);
  ASSERT r2->>'proposal_id'=r->>'proposal_id', 'seeding is idempotent';
  ASSERT (SELECT count(*) FROM proposal_private.proposals WHERE lead_id=fr)=1, 'one proposal per lead';

  r := public.proposal_seed_from_lead(en);
  ASSERT r->>'language'='en' AND r->>'rfp_text' LIKE E'%## Technical requirements\n- The supplier shall provide support.%', 'english offer and raw requirements: '||r::text;
  ASSERT (SELECT request->>'instructions' FROM proposal_private.proposals WHERE lead_id=en)='', 'empty notes give empty instructions';

  PERFORM public.lead_generation_mark(fr,'running','rfp');
  PERFORM public.lead_generation_mark(fr,'failed','failed','RFP_INGESTION_FAILED');
  ASSERT (SELECT state||'/'||stage||'/'||error FROM public.lead_proposal_status(ARRAY[fr]))='failed/failed/RFP_INGESTION_FAILED', 'status reflects last mark';
  ASSERT (SELECT count(*) FROM public.lead_proposal_status(ARRAY[fr,en,open_lead]))=2, 'status only for seeded leads';
  RAISE NOTICE '017 proposal-from-lead assertions passed';
END $$;
