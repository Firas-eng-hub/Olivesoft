-- Disposable database only. Every fixture rolls back.
BEGIN;
DO $$
DECLARE source_name text; candidate jsonb; first_run record; replay record;
BEGIN
  FOREACH source_name IN ARRAY ARRAY['boamp','find_tender','haicop'] LOOP
    candidate := jsonb_build_object('source',source_name,'external_id','country-source-fixture',
      'source_url','https://example.org/'||source_name,'title','Software integration services',
      'organization','Public Agency','summary','Software integration and application support services.',
      'deadline',(current_date+30)::text,'language','fr','it_relevant',true,
      'source_text','The supplier must develop secure APIs.',
      'requirements',jsonb_build_array(jsonb_build_object('label','Secure API development',
        'quote','must develop secure APIs','mandatory',true,'kind','technology')));
    SELECT * INTO first_run FROM public.record_discovered_opportunity(candidate);
    SELECT * INTO replay FROM public.record_discovered_opportunity(candidate);
    IF first_run.status <> 'queued' OR first_run.lead_id IS NULL OR replay.candidate_id <> first_run.candidate_id
      OR replay.lead_id <> first_run.lead_id THEN RAISE EXCEPTION 'source % failed intake/replay',source_name; END IF;
    SELECT * INTO replay FROM public.record_discovered_opportunity(candidate || jsonb_build_object(
      'external_id','country-review-fixture','source_url','https://example.org/review/'||source_name,'requirements','[]'::jsonb));
    IF replay.status <> 'needs_review' OR replay.lead_id IS NOT NULL THEN RAISE EXCEPTION 'thin source was auto-queued'; END IF;
  END LOOP;
  BEGIN
    PERFORM public.record_discovered_opportunity(candidate || '{"source":"unsupported"}'::jsonb);
    RAISE EXCEPTION 'unsupported source accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
ROLLBACK;
