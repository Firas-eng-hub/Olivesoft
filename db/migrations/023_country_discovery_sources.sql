-- Add official country feeds without replacing the live discovery/requirement rules.
BEGIN;
ALTER TABLE public.opportunity_candidates DROP CONSTRAINT opportunity_candidates_source_check;
ALTER TABLE public.opportunity_candidates ADD CONSTRAINT opportunity_candidates_source_check
  CHECK (source IN ('ted', 'tavily', 'serpapi', 'boamp', 'find_tender', 'haicop'));
DO $$
DECLARE definition text; patched text;
BEGIN
  definition := pg_get_functiondef('public.record_discovered_opportunity(jsonb)'::regprocedure);
  patched := replace(definition,
    $old$v_source NOT IN ('ted', 'tavily', 'serpapi')$old$,
    $new$v_source NOT IN ('ted', 'tavily', 'serpapi', 'boamp', 'find_tender', 'haicop')$new$);
  IF patched = definition AND position($new$v_source NOT IN ('ted', 'tavily', 'serpapi', 'boamp', 'find_tender', 'haicop')$new$ IN definition) = 0 THEN
    RAISE EXCEPTION '023: discovery source validation does not match the reviewed contract';
  END IF;
  EXECUTE patched;
  definition := pg_get_functiondef('public.queue_tender_intake(text,text,jsonb)'::regprocedure);
  patched := replace(definition,
    $old$NOT IN ('manual','ted','tavily','serpapi')$old$,
    $new$NOT IN ('manual','ted','tavily','serpapi','boamp','find_tender','haicop')$new$);
  IF patched = definition AND position($new$NOT IN ('manual','ted','tavily','serpapi','boamp','find_tender','haicop')$new$ IN definition) = 0 THEN
    RAISE EXCEPTION '023: intake source validation does not match the reviewed contract';
  END IF;
  EXECUTE patched;
END $$;
COMMIT;
