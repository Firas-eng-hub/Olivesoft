-- Content context carries the lead's OliveSoft evidence without contact details; writing accepts v2.
DO $$
DECLARE lead uuid:=gen_random_uuid(); m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); pid uuid; r jsonb; k jsonb;
 ws uuid:='00000000-0000-4000-8000-000000000001';
BEGIN
  INSERT INTO public.leads(id,title,source,raw_payload,extracted,relevance_score,status) VALUES
   (lead,'Plateforme de données','ted','{"organization":"Ville"}','{"title":"Plateforme de données","summary":"Le présent marché porte sur une plateforme de données."}',70,'matched');
  INSERT INTO public.matches(id,lead_id,asset_type,asset_ref,document_id,title,evidence,score) VALUES
   (m1,lead,'cv','c08-data-fr-v1','d1','C08','{"text":"CV C08 - Ingénieur data\njulien@example.com | +33 0 00 00 00 08 | Paris\nlinkedin.com/in/demo\nProfil\n10 ans d''expérience Snowflake."}',64),
   (m2,lead,'project','p13-elt-en-v1','d2','P13','{"text":"Project P13 - ETL to ELT\nData operating costs down 30%"}',65);
  INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids,evidence_quote) VALUES
   (lead,'R-01','Architecture de données cloud',true,'supported',ARRAY[m2],'Data operating costs down 30%');
  INSERT INTO public.opportunity_acceptances(lead_id,comments,priorities) VALUES (lead,'','');

  k := proposal_private.lead_knowledge(lead);
  ASSERT jsonb_array_length(k->'items')=2, 'two knowledge items: '||k::text;
  ASSERT k#>>'{items,0,id}'='kb:p13-elt-en-v1', 'ordered by score';
  ASSERT k::text NOT LIKE '%example.com%' AND k::text NOT LIKE '%+33%' AND k::text NOT LIKE '%linkedin%', 'contact lines stripped: '||k::text;
  ASSERT k::text LIKE '%10 ans d''expérience Snowflake.%', 'evidence kept';
  ASSERT k#>'{judgments,0,evidenceIds}'='["kb:p13-elt-en-v1"]'::jsonb, 'judgment evidence mapped to kb ids: '||k::text;

  pid := (public.proposal_seed_from_lead(lead)->>'proposal_id')::uuid;
  INSERT INTO proposal_private.rfp_ingestions(proposal_id,owner_id,key,filename,original_text,sha256,status,analysis)
   VALUES(pid,ws,'rfp-key-019a','o.txt','x',repeat('a',64),'analyzed','{"schemaVersion":1}');
  INSERT INTO proposal_private.company_profiles(proposal_id,owner_id,role,profile)
   SELECT pid,ws,role,jsonb_build_object('role',role) FROM unnest(ARRAY['client','bidder']) role;
  r := public.proposal_content_begin(ws,pid,'content-019-01','run');
  ASSERT (r->>'proceed')::boolean, 'content run starts: '||r::text;
  ASSERT jsonb_array_length(r#>'{context,knowledge,items}')=2, 'context carries knowledge';
  ASSERT (SELECT lease_until>clock_timestamp()+interval '6 minutes' FROM proposal_private.content_runs WHERE proposal_id=pid), '7 minute lease';
  PERFORM public.proposal_content_advance((r->>'job_id')::uuid,(r->>'lease_token')::uuid,'strategy','{"schemaVersion":1,"selection":{}}');
  r := public.proposal_content_advance((r->>'job_id')::uuid,(r->>'lease_token')::uuid,'writing','{"method":"cited-agent-writing-v2","slides":[]}');
  ASSERT (r->>'proceed')::boolean, 'v2 writing accepted: '||r::text;
  RAISE NOTICE '019 agent content assertions passed';
END $$;
