-- Disposable cohort for research_backfill_fill_rates.sql (run inside a transaction that is rolled back):
-- earlier fixtures leave the cohort, then five matched leads at 80% fit; four get a cited research card
-- through persist_prospect (two with a sourced budget), one has no research yet.
UPDATE public.leads SET is_test = true;
DO $$
DECLARE i integer; lead uuid; url text;
BEGIN
  FOR i IN 1..5 LOOP
    INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status,deadline)
    VALUES('Backfill '||i,'manual',jsonb_build_object('organization','Agence '||i),jsonb_build_object('requirements',(SELECT jsonb_agg('Exigence '||k) FROM generate_series(1,10) k)),0,'matched',current_date+30)
    RETURNING id INTO lead;
    INSERT INTO public.requirement_judgments(lead_id,requirement_id,label,mandatory,status,evidence_match_ids)
    SELECT lead,'R-'||lpad(k::text,2,'0'),'Exigence '||k,false,CASE WHEN k<=8 THEN 'supported' ELSE 'unsupported' END,
      CASE WHEN k<=8 THEN ARRAY[gen_random_uuid()] ELSE '{}'::uuid[] END FROM generate_series(1,10) k;
    CONTINUE WHEN i = 5;
    url := 'https://agence-'||i||'.example.fr/rapport';
    PERFORM public.persist_prospect(jsonb_build_object('lead_id',lead,'sector','Public administration',
      'revenue_estimate',CASE WHEN i<=2 THEN jsonb_build_object('min',2000000,'max',2000000,'currency','EUR','year',2025,'basis','annual_budget','source_url',url) END,
      'past_projects',jsonb_build_array(jsonb_build_object('name','Portail usagers','source_urls',jsonb_build_array(url))),
      'partners','[]'::jsonb,'domain_needs','[]'::jsonb,'partial',false,'warnings','[]'::jsonb,
      'raw',jsonb_build_object('organisation','Agence '||i,'sources',jsonb_build_array(
        jsonb_build_object('url',url,'title','Rapport','claim','Public body','excerpt','Agence '||i||' est un établissement public administratif','field','sector'),
        jsonb_build_object('url',url,'title','Rapport','claim','Budget 2025','excerpt','Le budget 2025 de l''agence s''élève à 2 millions d''euros','field','revenue_estimate'),
        jsonb_build_object('url',url,'title','Rapport','claim','User portal','excerpt','L''agence a ouvert un portail usagers en ligne en 2024','field','past_projects')),
        'research',jsonb_build_object('tool_calls',4))));
  END LOOP;
END $$;
