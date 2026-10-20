-- 028: BOAMP and TED twins become one lead with both sources recorded; look-alikes do not collapse.
BEGIN;
DO $$
DECLARE boamp record; ted record; other record; again record; late record; same record;
  body text := 'Le présent marché porte sur la refonte du système d''information. Développement d''API REST sécurisées et intégration continue.';
  req jsonb := '[{"label":"Secure REST API development","quote":"Développement d''API REST sécurisées","mandatory":true,"kind":"skill"}]';
  base jsonb;
BEGIN
  -- Normalization: case, diacritics, punctuation, apostrophes, stopwords and buyer legal suffixes.
  ASSERT public.opportunity_norm('Refonte du SI d’Intégration — API Management !')='refonte si integration api management', public.opportunity_norm('Refonte du SI d’Intégration — API Management !');
  ASSERT public.opportunity_norm('Straßen-Finanzierungs AG', true)='strassen finanzierungs', 'eszett and legal suffix';
  ASSERT public.opportunity_fingerprint('Refonte du SI d''intégration','Agence publique K SA','2026-11-15')
       = public.opportunity_fingerprint('REFONTE DU SI D’INTEGRATION.','agence publique k','2026-11-15'), 'twins share a fingerprint';
  ASSERT public.opportunity_fingerprint('Refonte du SI d''intégration','Agence publique K','2026-11-15')
      <> public.opportunity_fingerprint('Refonte du SI d''intégration','Agence publique K','2026-11-16'), 'date is part of it';
  ASSERT public.opportunity_fingerprint('Refonte du SI d''intégration','Agence publique K',NULL) IS NULL, 'no deadline, no fingerprint';
  ASSERT public.opportunity_fingerprint('Lot 1','Agence publique K','2026-11-15') IS NULL, 'too-short titles never collapse';
  ASSERT public.opportunity_fingerprint('Refonte du SI d''intégration','Unknown buyer','2026-11-15') IS NULL, 'unknown buyer never collapses';

  base := jsonb_build_object('title','Refonte du SI d''intégration et API management','organization','Agence publique K',
    'summary','Refonte du système d''information et API management.','deadline',to_char(current_date+40,'YYYY-MM-DD'),
    'source_text',body,'requirements',req,'language','fr','it_relevant',true);
  SELECT * INTO boamp FROM public.record_discovered_opportunity(base || '{"source":"boamp","external_id":"26-12345","source_url":"https://www.boamp.fr/avis/detail/26-12345"}');
  ASSERT boamp.status='queued' AND boamp.lead_id IS NOT NULL AND boamp.job_id IS NOT NULL, 'first source creates the lead';
  SELECT * INTO ted FROM public.record_discovered_opportunity(jsonb_set(jsonb_set(base,'{title}','"REFONTE DU SI D’INTEGRATION ET API MANAGEMENT"'),'{organization}','"Agence Publique K SA"')
    || '{"source":"ted","external_id":"654321-2026","source_url":"https://ted.europa.eu/en/notice/-/detail/654321-2026"}');
  ASSERT ted.lead_id=boamp.lead_id AND ted.job_id IS NULL AND ted.status='queued', 'TED twin linked to the BOAMP lead: '||row_to_json(ted)::text;
  ASSERT ted.candidate_id<>boamp.candidate_id, 'source rows kept';
  ASSERT (SELECT count(*) FROM public.pipeline_jobs WHERE lead_id=boamp.lead_id AND operation='intake')=1, 'no second intake';
  ASSERT (SELECT array_agg(source||':'||external_id||':'||match ORDER BY source) FROM public.opportunity_lead_sources WHERE lead_id=boamp.lead_id)
    = ARRAY['boamp:26-12345:origin','ted:654321-2026:fingerprint'], 'both sources recorded';
  -- Per-source dedup is unchanged: a re-scan of the TED notice keeps one row and one link.
  SELECT * INTO again FROM public.record_discovered_opportunity(jsonb_set(base,'{title}','"REFONTE DU SI D’INTEGRATION ET API MANAGEMENT"')
    || '{"source":"ted","external_id":"654321-2026","source_url":"https://ted.europa.eu/en/notice/-/detail/654321-2026"}');
  ASSERT again.candidate_id=ted.candidate_id AND again.lead_id=boamp.lead_id, 're-scan keeps the link';
  ASSERT (SELECT count(*) FROM public.opportunity_candidates WHERE source='ted' AND external_id='654321-2026')=1, 'per-source dedup';
  -- Same title, other buyer: a different lead.
  SELECT * INTO other FROM public.record_discovered_opportunity(jsonb_set(base,'{organization}','"Région Test"')
    || '{"source":"ted","external_id":"777777-2026","source_url":"https://ted.europa.eu/en/notice/-/detail/777777-2026"}');
  ASSERT other.lead_id IS NOT NULL AND other.lead_id<>boamp.lead_id, 'same title, other buyer does not collapse';
  -- Same title and buyer, other deadline (a new procedure): a different lead.
  SELECT * INTO late FROM public.record_discovered_opportunity(jsonb_set(base,'{deadline}',to_jsonb(to_char(current_date+90,'YYYY-MM-DD')))
    || '{"source":"find_tender","external_id":"ft-1","source_url":"https://www.find-tender.service.gov.uk/Notice/ft-1"}');
  ASSERT late.lead_id<>boamp.lead_id, 'other deadline does not collapse';
  -- Same source, same fingerprint, other notice id: never linked by fingerprint.
  SELECT * INTO same FROM public.record_discovered_opportunity(base || '{"source":"boamp","external_id":"26-99999","source_url":"https://www.boamp.fr/avis/detail/26-99999"}');
  ASSERT same.lead_id<>boamp.lead_id, 'same-source notices keep their own dedup';
  ASSERT (SELECT fingerprint FROM public.opportunity_candidates WHERE id=same.candidate_id)=(SELECT fingerprint FROM public.opportunity_candidates WHERE id=boamp.candidate_id), 'fingerprint stored';
  RAISE NOTICE '028 cross-source dedup assertions passed';
END $$;
ROLLBACK;
