-- 025: sourced revenue ranges, one row per research run, and no uncited fact at the database boundary.
BEGIN;
DO $$
DECLARE lead uuid; r public.prospects%ROWTYPE; first_id uuid; payload jsonb;
  src jsonb := '[{"url":"https://www.cnfcpp.tn/rapport","title":"Rapport","claim":"Annual budget 2024","excerpt":"Le budget annuel 2024 du CNFCPP s''élève à 12,5 millions de dinars","field":"revenue_estimate"},
                 {"url":"https://www.cnfcpp.tn/rapport","title":"Rapport","claim":"Public training body","excerpt":"établissement public de formation professionnelle","field":"sector"},
                 {"url":"http://insecure.example.org/x","title":"x","claim":"Dropped","excerpt":"an insecure source must never be stored","field":"partners"},
                 {"url":"https://www.cnfcpp.tn/projets","title":"Projets","claim":"Moodle rollout","excerpt":"le CNFCPP a déployé une plateforme e-learning Moodle","field":"past_projects"}]';
BEGIN
  INSERT INTO public.leads(title,source,raw_payload,extracted,relevance_score,status)
  VALUES('Research fixture','manual','{"organization":"CNFCPP"}','{"requirements":["LMS"]}',0,'researched') RETURNING id INTO lead;

  -- Legacy payload (pre-025 shape) still persists.
  PERFORM public.persist_prospect(jsonb_build_object('lead_id',lead,'sector',NULL,'revenue_estimate',NULL,'past_projects','[]'::jsonb,
    'partners','[]'::jsonb,'domain_needs','[]'::jsonb,'partial',true,'warnings','["legacy"]'::jsonb,'raw',jsonb_build_object('organisation','CNFCPP','sources','[]'::jsonb)));
  SELECT * INTO r FROM public.prospects WHERE lead_id=lead;
  ASSERT r.partial AND r.revenue_range IS NULL AND r.warnings='["legacy"]'::jsonb, 'legacy payload: '||to_jsonb(r)::text;
  first_id := r.id;

  payload := jsonb_build_object('lead_id',lead,'sector','Public vocational training',
    'revenue_estimate',jsonb_build_object('min',12500000,'max',12500000,'currency','TND','year',2024,'basis','annual_budget','source_url','https://www.cnfcpp.tn/rapport'),
    'past_projects',jsonb_build_array(jsonb_build_object('name','Moodle','source_urls',jsonb_build_array('https://www.cnfcpp.tn/projets')),
                                      jsonb_build_object('name','Invented ERP','source_urls',jsonb_build_array('https://invented.example.org'))),
    'partners',jsonb_build_array(jsonb_build_object('name','Insecure partner','source_urls',jsonb_build_array('http://insecure.example.org/x'))),
    'domain_needs',jsonb_build_array(jsonb_build_object('need','LMS','source','tender'),
                                     jsonb_build_object('need','Uncited public need','source','public','source_urls','[]'::jsonb)),
    'partial',false,'warnings','[]'::jsonb,
    'raw',jsonb_build_object('organisation','CNFCPP','official_domain','cnfcpp.tn','sources',src,'research',jsonb_build_object('tool_calls',3)));
  PERFORM pg_sleep(0.01);
  PERFORM public.persist_prospect(payload);
  ASSERT (SELECT count(*) FROM public.prospects WHERE lead_id=lead)=2, 'each research run inserts a new row';
  SELECT * INTO r FROM public.latest_prospects WHERE lead_id=lead;
  ASSERT r.id<>first_id, 'latest view returns the newest run';
  ASSERT r.revenue_range='{"min":12500000,"max":12500000,"currency":"TND","year":2024,"basis":"annual_budget","source_url":"https://www.cnfcpp.tn/rapport"}'::jsonb, 'range kept: '||coalesce(r.revenue_range::text,'null');
  ASSERT r.revenue_estimate IS NULL, 'numeric column untouched by a range';
  ASSERT r.sector='Public vocational training', 'cited sector kept';
  ASSERT jsonb_array_length(r.evidence)=3, 'insecure citation dropped';
  ASSERT jsonb_array_length(r.projects)=1 AND r.projects->0->>'name'='Moodle', 'project without stored citation dropped';
  ASSERT r.partners='[]'::jsonb, 'partner backed only by a dropped citation dropped';
  ASSERT r.needs=jsonb_build_array(jsonb_build_object('need','LMS','source','tender')), 'uncited public need dropped, tender need kept';
  ASSERT NOT r.partial AND (r.research->>'filled_fields')::int=3 AND r.research->>'tool_calls'='3', 'partial from filled fields: '||r.research::text;

  -- A range whose source is not a stored citation, or incoherent, becomes null with a warning; sector needs a citation.
  PERFORM public.persist_prospect(jsonb_set(jsonb_set(payload,'{revenue_estimate,source_url}','"https://elsewhere.example.org"'),
    '{raw,sources}',jsonb_build_array(src->3)));
  SELECT * INTO r FROM public.latest_prospects WHERE lead_id=lead;
  ASSERT r.revenue_range IS NULL AND r.warnings ? 'Revenue range rejected by the database check', 'foreign revenue source rejected';
  ASSERT r.sector IS NULL, 'sector without a sector citation dropped';
  ASSERT r.partial, 'one filled field is partial';
  PERFORM public.persist_prospect(jsonb_set(payload,'{revenue_estimate}','{"min":20,"max":10,"currency":"TND","year":2024,"basis":"annual_budget","source_url":"https://www.cnfcpp.tn/rapport"}'));
  ASSERT (SELECT revenue_range FROM public.latest_prospects WHERE lead_id=lead) IS NULL, 'min > max rejected';
  PERFORM public.persist_prospect(jsonb_set(payload,'{revenue_estimate}','{"min":"x","max":10,"currency":"TND","year":2024,"basis":"annual_budget","source_url":"https://www.cnfcpp.tn/rapport"}'));
  ASSERT (SELECT revenue_range FROM public.latest_prospects WHERE lead_id=lead) IS NULL, 'non-numeric range rejected';
  BEGIN
    INSERT INTO public.prospects(lead_id,revenue_range) VALUES(lead,'{"min":5,"max":1}');
    RAISE EXCEPTION 'shape constraint missing';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  RAISE NOTICE '025 prospect research assertions passed';
END $$;
ROLLBACK;
