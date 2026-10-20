-- 026: lead_knowledge emits the latest prospect only, as prospect:<n> sources without duplicates.
BEGIN;
DO $$
DECLARE lead uuid; bare uuid; k jsonb;
  cite jsonb := '{"url":"https://www.metropole.example.fr/rapport","title":"Rapport","claim":"Open data portal opened in 2024","excerpt":"En 2024, la Métropole a ouvert un portail open data public.","field":"past_projects"}';
BEGIN
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
  VALUES('Knowledge fixture','manual','{"organization":"Métropole"}','{"requirements":["Data"]}',0,'matched') RETURNING id INTO lead;
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
  VALUES('No research','manual','{}','{"requirements":["Data"]}',0,'matched') RETURNING id INTO bare;
  INSERT INTO public.prospects(lead_id,org_name,sector,evidence,created_at)
  VALUES(lead,'Old','Stale sector',jsonb_build_array('{"url":"https://old.example.org","title":"Old","claim":"Stale claim","excerpt":"this stale excerpt must never be emitted"}'::jsonb),now()-interval '1 day');
  INSERT INTO public.prospects(lead_id,org_name,sector,evidence,revenue_range)
  VALUES(lead,'Métropole','Local government',jsonb_build_array(cite,cite,
    '{"url":"https://www.metropole.example.fr/budget","title":"Budget","claim":"Budget 2025","excerpt":"Le budget primitif 2025 s''établit à 1,2 milliard d''euros.","field":"revenue_estimate"}'::jsonb,
    '{"url":"https://www.metropole.example.fr/x","title":"Short","claim":"Too short","excerpt":"short"}'::jsonb),
    '{"min":1200000000,"max":1200000000,"currency":"EUR","year":2025,"basis":"annual_budget","source_url":"https://www.metropole.example.fr/budget"}');
  INSERT INTO public.matches(lead_id,asset_type,asset_ref,document_id,title,evidence,score)
  VALUES(lead,'cv','c01-test','c01-test','CV','{"text":"Data engineer with dbt."}',80);

  k := proposal_private.lead_knowledge(lead);
  ASSERT k ? 'items' AND k ? 'judgments' AND k ? 'prospect', 'shape: '||k::text;
  ASSERT jsonb_array_length(k->'items')=1 AND k->'items'->0->>'id'='kb:c01-test', 'kb items unchanged';
  ASSERT k->'prospect'->>'sector'='Local government', 'latest prospect only';
  ASSERT (SELECT array_agg(i->>'id' ORDER BY i->>'id') FROM jsonb_array_elements(k->'prospect'->'items') i)=ARRAY['prospect:1','prospect:2'],
    'duplicates and short excerpts dropped, ids numbered: '||(k->'prospect'->'items')::text;
  ASSERT k->'prospect'->'items'->0->>'url'='https://www.metropole.example.fr/rapport' AND k->'prospect'->'items'->0->>'type'='prospect', 'stored order kept';
  ASSERT position('stale' IN k::text)=0, 'stale prospect rows never emitted';
  ASSERT (k->'prospect'->'revenueRange'->>'year')::int=2025, 'revenue range passed through';
  k := proposal_private.lead_knowledge(bare);
  ASSERT k->'prospect'='null'::jsonb AND k->'items'='[]'::jsonb, 'no research gives a null prospect: '||k::text;
  RAISE NOTICE '026 lead knowledge prospect assertions passed';
END $$;
ROLLBACK;
